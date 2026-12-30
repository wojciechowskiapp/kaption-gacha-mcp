import { quota } from './quota.ts'
// `eligible` is the SQL condition for an account in good standing.
import { bytesToHex, eligible, sha256Hex, type Env } from './site.ts'

export async function allowedDeveloper(env: Env, userId: string, appId?: string) {
  const grant = appId === undefined ? '' : ' AND EXISTS (SELECT 1 FROM developer_apps WHERE user_id = u.id AND id = ? AND expires_at > unixepoch())'
  return !!await env.DB.prepare('SELECT 1 FROM users u WHERE u.id = ? AND ' + eligible + grant)
    .bind(userId, ...appId === undefined ? [] : [appId]).first()
}

export async function createKey(env: Env, user: string, name: string) {
  const id = crypto.randomUUID()
  const key = 'kpt_' + bytesToHex(crypto.getRandomValues(new Uint8Array(32)))
  const createdAt = new Date().toISOString()
  const [result] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO developer_keys (id, user_id, name, created_at, digest)
    SELECT ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM developer_keys WHERE user_id = ?) < 10`)
      .bind(id, user, name, createdAt, await sha256Hex(key), user),
    env.DB.prepare(`INSERT OR IGNORE INTO developer_accounts(user_id, first_seen)
      SELECT user_id, date(created_at) FROM developer_keys WHERE id = ?`).bind(id),
    env.DB.prepare(`INSERT INTO developer_daily(user_id, day, new_keys)
      SELECT user_id, date(created_at), 1 FROM developer_keys WHERE id = ?
      ON CONFLICT(user_id, day) DO UPDATE SET new_keys = new_keys + 1`).bind(id),
  ])
  return result.meta.changes ? { id, name, createdAt, key } : null
}

// Cache only a lookup hint, so a revoked key stops working at once.
const hints = new Map<string, { id: string | null; until: number }>()
export async function keyOwner(env: Env, key: string) {
  if (!/^kpt_[0-9a-f]{64}$/.test(key)) return null
  const hash = await sha256Hex(key)
  const hint = hints.get(hash)
  const known = hint && hint.until > Date.now() ? hint.id : undefined
  if (known === null) return null
  const query = known ? env.DB.prepare(`SELECT u.id FROM users u WHERE u.id = ? AND ${eligible}
    AND EXISTS (SELECT 1 FROM developer_keys WHERE user_id = u.id AND digest = ?)`).bind(known, hash)
    : env.DB.prepare(`SELECT u.id FROM developer_keys k JOIN users u ON u.id = k.user_id
      WHERE k.digest = ? AND ${eligible}`).bind(hash)
  const row = await query.first<{ id: string }>()
  if (known === undefined) {
    if (hints.size >= 512) hints.delete(hints.keys().next().value!)
    hints.set(hash, { id: row?.id ?? null, until: Date.now() + 30000 })
  }
  return row?.id ?? null
}

export async function developerExport(env: Env, owner: string) {
  const keys = await env.DB.prepare('SELECT id, name, created_at AS createdAt FROM developer_keys WHERE user_id = ? ORDER BY created_at')
    .bind(owner).all()
  const { today, thisMonth, month } = await quota(env, owner, 'peek')
  const apps = await env.DB.prepare(`SELECT id, name, redirect_host AS redirectHost, connected_day AS connectedDay
    FROM developer_apps WHERE user_id = ? AND expires_at > unixepoch() ORDER BY connected_day DESC, name`).bind(owner).all()
  return { keys: keys.results, apps: apps.results, today, thisMonth, month }
}

export async function developerGrants(env: Env, owner: string) {
  const { authorization } = await import('./oauth.ts')
  const oauth = (await authorization()).getOAuthApi(env)
  const grants = []
  let cursor: string | undefined
  do {
    const page = await oauth.listUserGrants(owner, { cursor })
    grants.push(...page.items)
    cursor = page.cursor
  } while (cursor)
  return grants
}

export async function eraseDeveloper(env: Env, owner: string) {
  if (env.DEVELOPER_QUOTA) await quota(env, owner, 'erase')
  if (env.OAUTH_KV) {
    const { authorization } = await import('./oauth.ts')
    const oauth = (await authorization()).getOAuthApi(env)
    for (const grant of await developerGrants(env, owner)) await oauth.revokeGrant(grant.id, owner)
  }
}
