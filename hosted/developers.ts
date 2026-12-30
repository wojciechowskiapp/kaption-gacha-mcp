import { Hono } from 'hono'
import { routePath } from 'hono/route'
import { createMcpHandler, isLegacyRequest, McpServer, type ServerContext, WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/server'
import { z } from 'zod'
import {
  bad, bounded, developerError, game, games, lookup, missing, operations, site, TooLarge, unavailable, type Args, type Operation,
} from './data.ts'

import { bodyLimit } from 'hono/body-limit'
import { noStore, rateLimit, webPlayer, type Env } from './site.ts'
import { allowedDeveloper, createKey, keyOwner, developerExport, developerGrants } from './accounts.ts'
import oauthRoutes, { authorization, challenge, oauthOwner } from './oauth.ts'
import { DAILY, MINUTE, quota, countUnauthorized, type CallLabel, type Usage } from './quota.ts'
import { developerOpenApi } from './openapi.ts'

const routes = new Hono<{ Bindings: Env; Variables: { usage: Usage; rpc: unknown } }>()
const MAX_REPLY = 64 * 1024
// The larger SDK envelope adds 108 bytes of MCP metadata plus JSON-RPC framing. Count the variable ID separately.
const SDK_OVERHEAD_BYTES = 256
const policy = `"minute";q=${MINUTE};w=60, "day";q=${DAILY};w=86400`

routes.onError((error, c) => {
  const operation = c.req.path.startsWith('/v1/') ? callLabel(c.req.path, undefined).path : routePath(c, -1)
  console.error(developerError(operation, error))
  return c.json(unavailable, 503)
})
routes.route('/', oauthRoutes)
routes.use('/api/developer/*', noStore, rateLimit('developers', 'keys:'), bodyLimit({ maxSize: 2048 }))
routes.on(['GET', 'POST'], ['/api/developer/keys', '/api/developer/keys/:id/revoke', '/api/developer/keys/:id/rename', '/api/developer/export'], async c => {
  const player = await webPlayer(c)
  if (player instanceof Response) return player
  const user = player.user.id
  const id = c.req.param('id')
  if (c.req.method === 'GET') {
    if (id) return c.json(missing, 404)
    const result = await developerExport(c.env, user)
    if (c.req.path.endsWith('/export')) {
      const grants = (await developerGrants(c.env, user)).map(({ clientId, scope, createdAt, expiresAt, resource }) =>
        ({ clientId, scope, createdAt, expiresAt, resource }))
      const activity = await c.env.DB.prepare(`SELECT day, new_keys AS newKeys, calls, mcp,
          minute_refused AS minuteRefused, day_refused AS dayRefused, paths, games
        FROM developer_daily WHERE user_id = ? AND day >= date('now', '-13 months') ORDER BY day DESC`)
        .bind(user).all<{ paths: string; games: string }>()
      const account = await c.env.DB.prepare('SELECT first_seen AS firstSeen, blocked FROM developer_accounts WHERE user_id = ?')
        .bind(user).first<{ firstSeen: string; blocked: number }>()
      return c.json({ ...result, account: account && { ...account, blocked: !!account.blocked }, grants, activity: activity.results.map(row => ({
        ...row, paths: JSON.parse(row.paths), games: JSON.parse(row.games),
      })) })
    }
    return c.json({ ...result, limit: DAILY })
  }
  const body = await c.req.json().catch(() => null)
  if (id && c.req.path.endsWith('/revoke')) {
    if (!z.strictObject({}).safeParse(body).success) return c.json(bad, 400)
    const deleted = await c.env.DB.prepare('DELETE FROM developer_keys WHERE user_id = ? AND id = ?').bind(user, id).run()
    return deleted.meta.changes ? c.json({ ok: true }) : c.json(missing, 404)
  }
  if (!await allowedDeveloper(c.env, user)) return c.json({ error: 'invalid_key', message: 'Account unavailable.' }, 403)
  const parsed = z.strictObject({ name: z.string().trim().min(1).max(60).regex(/^[^\p{Cc}]+$/u) }).safeParse(body)
  if (!parsed.success || c.req.path.endsWith('/export')) return c.json(bad, 400)
  const { name } = parsed.data
  if (id) {
    const changed = await c.env.DB.prepare('UPDATE developer_keys SET name = ? WHERE user_id = ? AND id = ?').bind(name, user, id).run()
    return changed.meta.changes ? c.json({ ok: true }) : c.json(missing, 404)
  }
  const created = await createKey(c.env, user, name)
  return created ? c.json(created, 201) : c.json({ error: 'key_limit', message: 'Revoke a key before creating another.' }, 409)
})

routes.post('/api/developer/apps/:id/revoke', async c => {
  const player = await webPlayer(c)
  if (player instanceof Response) return player
  if (!z.strictObject({}).safeParse(await c.req.json().catch(() => null)).success) return c.json(bad, 400)
  const id = c.req.param('id')
  const owner = player.user.id
  // The D1 check fails closed even while the provider's KV deletions propagate.
  const deleted = await c.env.DB.prepare('DELETE FROM developer_apps WHERE user_id = ? AND id = ?').bind(owner, id).run()
  if (!deleted.meta.changes) return c.json(missing, 404)
  await (await authorization()).getOAuthApi(c.env).revokeGrant(id, owner)
  return c.json({ ok: true })
})

for (const path of ['/v1/*', '/mcp']) routes.use(path, noStore, rateLimit('developer-auth'), async (c, next) => {
  c.header('RateLimit-Policy', policy)
  if (c.req.path === '/v1/openapi.json') return next()
  const token = /^Bearer ([^\s]{1,2048})$/i.exec(c.req.header('Authorization') ?? '')?.[1]
  const mcp = c.req.path === '/mcp'
  const user = token?.startsWith('kpt_') ? await keyOwner(c.env, token)
    : token && mcp ? await oauthOwner(c.env, token) : null
  if (!user) {
    c.executionCtx.waitUntil(countUnauthorized(c.env).catch(() => console.warn('Developer refusal count unavailable')))
    c.header('WWW-Authenticate', mcp ? challenge : 'Bearer realm="Kaption"')
    return c.json({ error: c.req.header('Authorization') ? 'invalid_key' : 'missing_key', message: 'Send a valid bearer token.' }, 401)
  }
  if (mcp && c.req.method === 'POST') {
    const request = c.req.raw
    if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
      return rpcError(415, -32600, 'Expected application/json')
    let body: unknown
    try {
      body = JSON.parse(await bounded(request, 16 * 1024))
    } catch (e) {
      return e instanceof TooLarge ? rpcError(413, -32600, 'Request too large') : rpcError(400, -32700, 'Parse error')
    }
    if (!body || typeof body !== 'object' || Array.isArray(body) || !('method' in body) || typeof body.method !== 'string')
      return rpcError(400, -32600, 'Invalid request')
    c.set('rpc', body)
  }
  const label = callLabel(c.req.path, mcp ? c.var.rpc : c.req.query('game'))
  const usage = await quota(c.env, user, 'take', label)
  const s = Math.floor(Date.now() / 1000)
  const remaining = `"minute";r=${MINUTE - usage.calls};t=${60 - s % 60}, "day";r=${DAILY - usage.today};t=${86400 - s % 86400}`
  if (usage.denied) {
    c.header('RateLimit', remaining)
    c.header('Retry-After', String(usage.retryAfter))
    return c.json({ error: usage.denied, message: 'Wait before trying again.' }, 429)
  }
  c.set('usage', usage)
  await next()
  // SDK responses bypass c.json() and may supply their own headers.
  c.res.headers.set('Cache-Control', 'private, no-store')
  c.res.headers.set('RateLimit-Policy', policy)
  c.res.headers.set('RateLimit', remaining)
})

// Labels only ever come from these fixed operations and game IDs. No URL, search text or character slug enters storage.
function callLabel(path: string, input: unknown): CallLabel {
  if (path === '/mcp') {
    const body = input as { method?: string; params?: { name?: unknown; arguments?: { game?: unknown } } } | undefined
    const tool = body?.method === 'tools/call' && Object.values(operations).find(([name]) => name && name === body.params?.name)
    const gameId = tool && games.find(g => g.id === body?.params?.arguments?.game)?.id
    const method = ['initialize', 'server/discover', 'tools/list', 'notifications/initialized', 'ping'].find(m => m === body?.method)
    return { mcp: true, path: tool ? 'tools/' + tool[0] : method ?? 'other', game: gameId || undefined }
  }
  const [, , first, second, slug] = path.split('/')
  const id = games.find(g => g.id === (second ? first : first === 'search' ? input : undefined))?.id
  const op = second === 'characters' && slug ? 'character' : second ?? first
  const label = op === 'me' || Object.hasOwn(operations, op)
    ? '/v1/' + (second ? '{game}/' : '') + (op === 'character' ? 'characters/{slug}' : op) : '/v1/other'
  return { mcp: false, path: label, game: id }
}

routes.get('/v1/openapi.json', c => c.json(developerOpenApi()))
routes.get('/v1/me', c => c.json({ schema: 1, source: site + '/developers/keys/', plan: 'free', minuteLimit: MINUTE, dailyLimit: DAILY, today: c.var.usage.today }))
routes.get('/v1/*', async c => {
  const [, , first, second, slug, ...rest] = c.req.path.split('/')
  const op = second === 'characters' && slug ? 'character' : second ?? first
  if (rest.length || (slug !== undefined && op !== 'character') || !Object.hasOwn(operations, op)) return c.json(missing, 404)
  const definition = operations[op as Operation][2]
  const perGame = op !== 'search' && 'game' in definition.shape
  if (perGame !== !!second || op === 'character' && !slug) return c.json(missing, 404)
  const input: Record<string, unknown> = {}
  for (const [k, values] of Object.entries(c.req.queries())) {
    if (!values || values.length !== 1 || !Object.hasOwn(definition.shape, k) || (k === 'game' && perGame) || k === 'slug') return c.json(bad, 400)
    const v = values[0]
    input[k] = ['pity', 'pulls', 'limit', 'offset'].includes(k) && /^\d+$/.test(v) ? Number(v)
      : k === 'guaranteed' && ['true', 'false'].includes(v) ? v === 'true' : v
  }
  if (perGame) input.game = first
  if (slug) input.slug = slug
  if (input.game !== undefined && !game.safeParse(input.game).success) return c.json({ error: 'unknown_game', message: 'Unknown game.' }, 404)
  const args = definition.safeParse(input)
  if (!args.success) return c.json(bad, 400)
  const result = await lookup(c.env, op as Operation, args.data)
  return c.json(result, result === missing ? 404 : result === bad ? 400 : 200)
})

function toolError(text: string) {
  return { isError: true, content: [{ type: 'text' as const, text }] }
}

function toolReply(data: Awaited<ReturnType<typeof lookup>>, id: ServerContext['mcpReq']['id']) {
  const text = JSON.stringify(data, (field, value) => field === 'art' || field === 'face' ? undefined : value)
  const result = { isError: data === missing || data === bad, content: [{ type: 'text' as const, text }] }
  // The text is JSON inside JSON, so the wire size includes another round of escaping.
  if (text.length <= MAX_REPLY && new TextEncoder().encode(JSON.stringify({ id, result })).byteLength <= MAX_REPLY - SDK_OVERHEAD_BYTES) {
    return result
  }
  if ('items' in data && data.items.length > 1) {
    const limit = Math.floor(data.items.length / 2)
    return toolError(`Reply too large. Retry with limit ${limit}, then use nextOffset as offset to continue.`)
  }
  return toolError('This entry is too large. Use search_kaption with limit 1 and follow the source link.')
}

function server(env: Env) {
  const mcp = new McpServer({ name: 'kaption', version: '1.0.0' }, {
    instructions: 'Show a visible link to source with every result. Prefer the item source. Use nextOffset to continue a list.',
  })
  for (const [key, [name, description, inputSchema]] of Object.entries(operations)) {
    if (!name) continue
    const annotations = { readOnlyHint: true, destructiveHint: false }
    mcp.registerTool(name, { description, inputSchema, annotations }, async (input: Args, ctx: ServerContext) => {
      try {
        const data = await lookup(env, key as Operation, input)
        return toolReply(data, ctx.mcpReq.id)
      } catch (error) {
        console.error(developerError(name, error))
        return toolError('Kaption data unavailable. Try again later.')
      }
    })
  }
  return mcp
}

function rpcError(status: number, code: number, message: string) {
  return Response.json({ jsonrpc: '2.0', error: { code, message } }, { status })
}

async function exchange(env: Env, request: Request, parsedBody: unknown) {
  // The SDK's default legacy fallback uses SSE even in JSON mode. Keep both versions single-response.
  if (await isLegacyRequest(request, parsedBody)) {
    const legacy = server(env)
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
    await legacy.connect(transport)
    try {
      return await transport.handleRequest(request, { parsedBody })
    } finally {
      await legacy.close()
    }
  }
  const handler = createMcpHandler(() => server(env), { legacy: 'reject', responseMode: 'json', maxSubscriptions: 0 })
  try {
    return await handler.fetch(request, { parsedBody })
  } finally {
    await handler.close()
  }
}

routes.all('/mcp', async c => {
  const request = c.req.raw
  if (request.method !== 'POST') return c.body(null, 405, { Allow: 'POST, OPTIONS' })
  const body = c.var.rpc
  const response = await exchange(c.env, request, body)
  try {
    const text = await bounded(response, MAX_REPLY)
    return new Response(text || null, { status: response.status, headers: response.headers })
  } catch (error) {
    console.error(developerError('MCP response', error))
    return rpcError(500, -32603, 'Response unavailable')
  }
})

export default routes
