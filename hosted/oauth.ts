import type { OAuthAuthorizationServer, AuthRequest } from '@cloudflare/workers-oauth-provider'
import { Hono, type Context } from 'hono'
import { routePath } from 'hono/route'
import { html } from 'hono/html'
import { bodyLimit } from 'hono/body-limit'
import { getSessionToken, playerError, rateLimit, sha256Hex, verifySessionJwt, type Env } from './site.ts'
import { allowedDeveloper, developerGrants } from './accounts.ts'

const issuer = 'https://api.kaption.one'
export const resource = issuer + '/mcp'
const scope = 'mcp:read'
const metadata = '/.well-known/oauth-protected-resource/mcp'
export const challenge = `Bearer resource_metadata="${issuer}${metadata}", scope="${scope}"`

const grantLifetime = 30 * 86400
let instance: OAuthAuthorizationServer<Env> | undefined

export async function authorization() {
  if (instance) return instance
  const { OAuthAuthorizationServer, OAuthError } = await import('@cloudflare/workers-oauth-provider')
  return instance ??= new OAuthAuthorizationServer<Env>({
    issuer, resources: [resource], scopesSupported: [scope],
    authorizeEndpoint: '/authorize', tokenEndpoint: '/oauth/token',
    clientRegistrationEndpoint: '/oauth/register', clientRegistrationTTL: 30 * 86400,
    clientIdMetadataDocumentEnabled: false, accessTokenTTL: 600, refreshTokenTTL: grantLifetime,
    onError({ status, code, internal }) {
      // The provider also reports expected client refusals. Its descriptions may contain request parameters.
      if (status >= 500 || code === 'server_error' || code === 'temporarily_unavailable') {
        console.error(playerError('Developer OAuth ' + internal.category + ' ' + internal.reason, internal.detail))
      }
    },
    async tokenExchangeCallback({ env, grantType, userId, grantId, clientId, props, requestedScope, resource: target }) {
      const reject = () => new OAuthError('invalid_grant', { description: 'Access denied.' })
      if (target !== resource || requestedScope.length !== 1 || requestedScope[0] !== scope || !await allowedDeveloper(env, userId, grantType === 'refresh_token' ? grantId : undefined)) throw reject()
      if (grantType === 'authorization_code') {
        const row = await env.DB.prepare('INSERT OR IGNORE INTO developer_exchanges (grant_id, user_id, created_at) VALUES (?, ?, unixepoch())')
          .bind(grantId, userId).run()
        if (!row.meta.changes || !props?.redirectHash || !props?.host || !props?.name) throw reject()
        if (props.previousId) {
          // A pending code based on remembered consent must not restore a connection the player has since revoked.
          const replaced = await env.DB.prepare(`UPDATE developer_apps SET id=?, expires_at=unixepoch()+?
            WHERE id=? AND user_id=? AND client_id=? AND redirect_hash=? AND expires_at>unixepoch()`)
            .bind(grantId, grantLifetime, props.previousId, userId, clientId, props.redirectHash).run()
          if (!replaced.meta.changes) throw reject()
          await (await authorization()).getOAuthApi(env).revokeGrant(props.previousId, userId)
            .catch(error => console.error(playerError('Previous developer grant cleanup failed', error)))
        } else {
          await env.DB.batch([
            env.DB.prepare("INSERT OR IGNORE INTO developer_accounts(user_id,first_seen) VALUES (?, date('now'))").bind(userId),
            env.DB.prepare(`INSERT INTO developer_apps(id,user_id,client_id,name,redirect_host,redirect_hash,connected_day,expires_at)
              VALUES (?,?,?,?,?,?,date('now'),unixepoch()+?)
              ON CONFLICT(user_id, client_id) DO UPDATE SET id=excluded.id, name=excluded.name,
                redirect_host=excluded.redirect_host, redirect_hash=excluded.redirect_hash,
                connected_day=excluded.connected_day, expires_at=excluded.expires_at`)
              .bind(grantId, userId, clientId, props.name, props.host, props.redirectHash, grantLifetime),
          ])
        }
      }
      return { accessTokenProps: { grantId } }
    },
  })
}

export async function oauthOwner(env: Env, token: string) {
  const grant = await (await authorization()).validateToken(resource, token, env)
  if (!grant || grant.audience !== resource || !grant.scope.includes(scope)) return null
  const id = grant.props?.grantId
  return typeof id === 'string' && await allowedDeveloper(env, grant.userId, id) ? grant.userId : null
}

type Ctx = Context<{ Bindings: Env }>
const routes = new Hono<{ Bindings: Env }>()
routes.onError(async (error, c) => {
  if (error instanceof (await import('@cloudflare/workers-oauth-provider')).AuthorizationError) {
    return c.json({ error: 'invalid_request', message: 'Restart authorization from your client.' }, 400)
  }
  console.error(playerError('Developer OAuth ' + routePath(c, -1) + ' failed', error))
  return c.json({ error: 'unavailable', message: 'Authorization unavailable.' }, 503)
})

routes.get(metadata, c => c.json({
  resource, authorization_servers: [issuer], scopes_supported: [scope], bearer_methods_supported: ['header'],
}))
routes.post('/oauth/register', rateLimit('developer-register'))
routes.post('/oauth/token', rateLimit('developers', 'token:'))
routes.on(['GET', 'POST'], ['/.well-known/oauth-authorization-server', '/oauth/token', '/oauth/register'],
  bodyLimit({ maxSize: 16384 }), async c => {
    const res = await (await authorization()).fetch(c.req.raw, c.env, c.executionCtx as ExecutionContext)
    return new Response(res.body, res)
  })

async function account(c: Ctx) {
  const session = getSessionToken(c)
  const claims = session && await verifySessionJwt(c.env, session)
  return claims && await allowedDeveloper(c.env, claims.sub) ? claims.sub : null
}

function redirect(headers: Headers, destination: string) {
  headers.set('Location', destination)
  headers.set('Cache-Control', 'no-store')
  return new Response(null, { status: 303, headers })
}

async function finish(c: Ctx, request: AuthRequest, headers: Headers, userId: string, previousId?: string) {
  const oauth = (await authorization()).getOAuthApi(c.env)
  const details = await oauth.describeConsent(request)
  const props = { name: details.clientName.slice(0, 100), host: details.redirectHost, redirectHash: await sha256Hex(request.redirectUri), previousId }
  const result = await oauth.completeAuthorization({ request, userId, scope: [scope], metadata: {}, props, revokeExistingGrants: !previousId })
  return redirect(headers, result.redirectTo)
}

// The provider validates the URL first. Ignore only the listener port on the HTTP loopback hosts (RFC 8252, 7.3).
// Claude Code signs in through http://localhost and a random port.
function registeredRedirect(uri: string) {
  return uri.replace(/^(http:\/\/(?:127\.0\.0\.1|\[::1\]|localhost)):\d+(?=[/?]|$)/, '$1')
}

routes.get('/authorize', rateLimit('developers', 'authorize:'), async c => {
  const oauth = (await authorization()).getOAuthApi(c.env)
  const request = await oauth.parseAuthRequest(c.req.raw)
  const client = await oauth.lookupClient(request.clientId)
  const callback = registeredRedirect(request.redirectUri)
  if (!client?.redirectUris.some(uri => registeredRedirect(uri) === callback) || request.resource !== resource ||
      request.codeChallengeMethod !== 'S256' || !/^[\w-]{43}$/.test(request.codeChallenge ?? '') ||
      request.scope.some(s => s !== scope)) {
    return c.json({ error: 'invalid_request', message: 'Invalid redirect, resource, scope or PKCE.' }, 400)
  }
  const loggedIn = await account(c)
  if (loggedIn) {
    // Match the exact callback, including loopback port. A newly registered client never inherits consent by name.
    const app = await c.env.DB.prepare(`SELECT id FROM developer_apps WHERE user_id=? AND client_id=?
      AND redirect_hash=? AND expires_at>unixepoch()`).bind(loggedIn, request.clientId, await sha256Hex(request.redirectUri)).first<{ id: string }>()
    if (app && (await developerGrants(c.env, loggedIn)).some(g => g.id === app.id && g.scope.includes(scope))) {
      return finish(c, request, new Headers(), loggedIn, app.id)
    }
  }
  const details = await oauth.describeConsent(request)
  const { headers, handle } = await oauth.beginConsent(request)
  headers.set('Content-Type', 'text/html; charset=utf-8')
  headers.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
  // Under the API's no-referrer a browser posts this form with Origin: null, which POST /authorize refuses.
  headers.set('Referrer-Policy', 'same-origin')
  const pl = /^pl\b/i.test(c.req.header('Accept-Language') ?? '')
  const page = html`<!doctype html><html lang="${pl ? 'pl' : 'en'}"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1"><title>Kaption MCP</title>
  <style>body{color-scheme:light dark;margin:0 auto;padding:clamp(16px,5vw,56px);max-width:34rem;font:1rem/1.6 system-ui;overflow-wrap:anywhere;color:#f3f4f6;background:#0b0d17}
  h1{line-height:1.15;letter-spacing:-.03em}strong{color:#bfdbfe}form{display:grid;gap:12px}
  button{font:inherit;font-weight:650;min-height:44px;background:#232838;color:inherit;border:1px solid #838da3;padding:.6em 1em;border-radius:12px;cursor:pointer}
  button:not([value=deny]){background:#1d4ed8;color:white}button:focus-visible{outline:3px solid #93c5fd;outline-offset:3px}
  @media(prefers-color-scheme:light){body{background:white;color:#141821}button{background:#f4f7ff}button:focus-visible{outline-color:#1d4ed8}strong{color:#0b4f94}}</style>
  <main><h1>${pl ? 'Połączyć aplikację z Kaption?' : 'Connect an app to Kaption?'}</h1>
  <p><strong><bdi>${details.clientName}</bdi></strong> ${pl ? 'podaje tę nazwę samodzielnie. Nie potwierdziliśmy jej.' : 'supplied this name. We have not verified it.'}</p>
  <p>${pl ? 'Dostęp otrzyma' : 'Access goes to'} <strong><bdi>${details.redirectHost}</bdi></strong>.</p>
  ${details.redirectIsLoopback ? html`<p>${pl ? 'To aplikacja na tym urządzeniu. Kontynuuj tylko po rozpoczęciu logowania w tej aplikacji.' : 'This is a local app. Continue only if you started signing in from that app.'}</p>` : ''}
  <p>${pl ? 'Aplikacja może tylko czytać dane o grach. Każde zapytanie zużywa Twój limit. Aplikacja nie zobaczy Twoich danych ani kluczy.' : 'The app can only read game data. Each request counts against your limit. It cannot read your profile or keys.'} (mcp:read)</p>
  <form method="post" action="/authorize"><input type="hidden" name="handle" value="${handle}">
  ${loggedIn ? html`<button name="decision" value="allow">${pl ? 'Zezwól' : 'Allow'}</button>`
    : ['Google', 'Discord'].map(p => html`<button name="decision" value="${p.toLowerCase()}">${pl ? 'Zezwól i zaloguj się przez' : 'Allow and sign in with'} ${p}</button>`)}
  <button name="decision" value="deny">${pl ? 'Odmów' : 'Deny'}</button></form></main></html>`
  return new Response(String(await page), { headers })
})

routes.post('/authorize', bodyLimit({ maxSize: 4096 }), async c => {
  if (c.req.header('Origin') !== issuer) return c.body(null, 403)
  const oauth = (await authorization()).getOAuthApi(c.env)
  const form = await c.req.raw.formData()
  const handle = String(form.get('handle'))
  const decision = form.get('decision')
  if (decision === 'deny') {
    const denied = await oauth.denyConsent(c.req.raw, handle)
    return redirect(denied.headers, denied.redirectTo)
  }
  const approved = await oauth.approveConsent(c.req.raw, handle, { scope: [scope] })
  if (decision === 'allow') {
    const owner = await account(c)
    return owner ? finish(c, approved.request, approved.headers, owner) : c.body(null, 401)
  }
  if (decision !== 'google' && decision !== 'discord') return c.body(null, 400)
  const upstream = await oauth.beginUpstream(approved.request, { headers: approved.headers })
  const resume = '/oauth/mcp/continue?state=' + encodeURIComponent(upstream.state)
  return redirect(upstream.headers, '/oauth/start?provider=' + decision + '&return_to=' + encodeURIComponent(resume))
})

routes.get('/oauth/mcp/continue', async c => {
  const owner = await account(c)
  if (!owner) return c.body(null, 401)
  const resumed = await (await authorization()).getOAuthApi(c.env).finishUpstream(c.req.raw)
  return finish(c, resumed.request, resumed.headers, owner)
})

export default routes
