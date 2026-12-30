// Where the answers come from: Kaption's public JSON API, with your own key from https://kaption.one/developers/keys/
import { operations, type Args, type Operation } from './tools.ts'

export type Env = { KAPTION_KEY?: string; KAPTION_API?: string }
export type Reply = Record<string, unknown> & { items?: unknown[] }
export const bad: Reply = { error: 'invalid_request', message: 'Check the request parameters.' }
export const missing: Reply = { error: 'not_found', message: 'No matching record.' }

/** What the player can do about it goes to the assistant, nothing else does. */
export class Told extends Error {}

export function address(op: Operation, { game, slug, ...query }: Args, api = 'https://api.kaption.one') {
  const perGame = op !== 'search' && 'game' in operations[op][3].shape
  const path = perGame ? `${game}/${op === 'character' ? 'characters' : op}${op === 'character' ? '/' + encodeURIComponent(slug!) : ''}` : op
  const url = new URL(`/v1/${path}`, api)
  for (const [name, value] of Object.entries(op === 'search' ? { game, ...query } : query)) {
    if (value !== undefined) url.searchParams.set(name, String(value))
  }
  return url
}

export async function lookup(env: Env, op: Operation, args: Args): Promise<Reply> {
  if (!env.KAPTION_KEY) throw new Told('Set KAPTION_KEY to a key from https://kaption.one/developers/keys/')
  const response = await fetch(address(op, args, env.KAPTION_API), {
    headers: { Authorization: 'Bearer ' + env.KAPTION_KEY, 'User-Agent': 'kaption-gacha-mcp' }, signal: AbortSignal.timeout(10_000),
  })
  if (response.status === 400) return bad
  if (response.status === 404) return missing
  if (response.status === 401) throw new Told('Kaption did not accept this key. Make a new one at https://kaption.one/developers/keys/')
  if (response.status === 429) throw new Told(`Limit reached. Try again in ${response.headers.get('Retry-After') ?? 60} seconds.`)
  if (!response.ok) throw new Error('HTTP ' + response.status)
  return await response.json() as Reply
}
