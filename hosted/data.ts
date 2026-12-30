import { z } from 'zod'
import { games, playerError, publicCodes, readRows, type Env } from './site.ts'
import { distribution, type Rules } from './pulls.ts'
import { fold } from './words.ts'

export const site = 'https://kaption.one'
export { games }
export const game = z.enum(games.map(g => g.id))
export const bad = { error: 'invalid_request', message: 'Check the request parameters.' }
export const unavailable = { error: 'unavailable', message: 'Data unavailable. Try again later.' }
export const missing = { error: 'not_found', message: 'No matching record.' }

export class TooLarge extends Error {}

export async function bounded(message: Request | Response, limit: number) {
  if (Number(message.headers.get('Content-Length')) > limit) throw new TooLarge()
  const reader = message.body?.getReader()
  if (!reader) return ''
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    limit -= value.byteLength
    if (limit < 0) {
      await reader.cancel()
      throw new TooLarge()
    }
    text += decoder.decode(value, { stream: true })
  }
}

export type Item = Record<string, unknown> & { source: string }
const codeCache = new Map<string, { until: number; items: Item[] }>()

/** Safe to log: only the kind of an error, never a player's question. */
export const developerError = (operation: string, error: unknown) => playerError('Developer ' + operation + ' failed', error)

const pages = { limit: z.number().int().min(1).max(100).optional(), offset: z.number().int().min(0).optional() }
const term = z.string().trim().min(1).max(100)
const byGame = { game, ...pages }
// The role IDs from the documentation and the names the games' tier lists give those roles.
const ROLE_NAMES: Record<string, string[]> = { main: ['main dps', 'dps'], sub: ['sub dps'], support: ['support', 'support and healer'] }
const role = term.optional().describe('main, sub, support or a role name from the results')
export const operations = {
  games: ['list_games', 'Supported games, versions and available feeds', z.strictObject(pages)],
  codes: ['get_codes', 'All active redeem codes and known rewards. The official flag marks codes from publishers.', z.strictObject(byGame)],
  calendar: ['whats_on', 'Current and upcoming events, banners, versions and resets', z.strictObject(byGame)],
  characters: ['find_characters', 'Released characters by name, element, role or rarity', z.strictObject({
    ...byGame, q: term.optional(), element: term.optional(), role, rarity: term.optional(),
  })],
  character: ['get_character', 'Character facts, build and teams by slug', z.strictObject({ game, slug: term })],
  tiers: ['tier_list', 'Kaption tier ratings and reasons', z.strictObject({ ...byGame, role })],
  banners: ['banner_history', 'Past banners and days since the last appearance', z.strictObject({ ...byGame, character: term.optional() })],
  endgame: ['endgame', 'Current seasons and what they favour', z.strictObject(byGame)],
  quests: ['find_quests', 'Quest names and guide links', z.strictObject({ ...byGame, q: term.optional() })],
  'pull-odds': ['pull_odds', 'Chance of one featured character, including estimated soft pity', z.strictObject({
    game, pity: z.number().int().nonnegative().optional(), guaranteed: z.boolean().optional(), pulls: z.number().int().min(0).max(9999),
  })],
  'polish-games': ['polish_games', 'Official and fan Polish support', z.strictObject({ ...pages, q: term.optional() })],
  search: ['search_kaption', 'Search game guides and news by title', z.strictObject({ ...pages, game: game.optional(), q: term })],
  updates: [null, '', z.strictObject(byGame)],
  releases: [null, '', z.strictObject(pages)],
} as const
export type Operation = keyof typeof operations
export type Args = { game?: string; q?: string; slug?: string; role?: string; character?: string; element?: string; rarity?: string;
  limit?: number; offset?: number; pity?: number; guaranteed?: boolean; pulls?: number }

function pageOf(rows: Item[], args: Args, source: string) {
  const { limit = 50, offset = 0 } = args
  return { schema: 1, source, items: rows.slice(offset, offset + limit), total: rows.length, nextOffset: offset + limit < rows.length ? offset + limit : null }
}

export async function lookup(env: Env, op: Operation, args: Args) {
  const g = games.find(g => g.id === args.game)
  if (op === 'codes') {
    const source = site + '/codes/' + g!.hub + '/'
    let codes = codeCache.get(g!.id)
    if (!codes || codes.until <= Date.now()) {
      const data = await publicCodes(env, g!.id)
      const items = data.active.map(c => ({
        code: c.code, official: ['hoyolab_panel', 'hoyolab_post', 'official_video', 'official_post'].includes(c.source),
        rewards: c.rewards.map(({ name, count }) => ({ name, count })), expiresAt: c.expiresAt, source,
      }))
      codes = { items, until: Date.now() + 60000 }
      codeCache.set(g!.id, codes)
    }
    return pageOf(codes.items.filter(c => !c.expiresAt || Date.parse(String(c.expiresAt)) > Date.now()), args, source)
  }
  const key = op === 'character' ? 'characters' : op
  let rows = await readRows(env, op === 'search' ? 'search' : g?.id ?? 'catalog', key)
  const source = rows[0]?.source ?? site + '/developers/'
  if (op === 'character') {
    const item = rows.find(row => row.slug === args.slug)
    return item ? { schema: 1, ...item } : missing
  }
  if (op === 'pull-odds' && rows.length) {
    const rules = rows[0].rules as Rules
    const { pulls = 0, pity = 0, guaranteed = false } = args
    if (pity >= rules.hardPity || (guaranteed && !rules.guarantee)) return bad
    const chance = distribution(rules, { pity, guaranteed, fate: 0 }, 1, pulls).cumulative[pulls]
    return { schema: 1, pulls, pity, guaranteed, chance, source }
  }
  if (op === 'characters') rows = rows.map(({ build: _, ...rest }) => rest)
  const now = Date.now()
  if (op === 'calendar' || op === 'endgame') rows = rows.filter(r => !r.endsAt || Date.parse(String(r.endsAt)) > now)
  if (op === 'search' && g) rows = rows.filter(r => r.game === g.id)
  if (args.q) {
    const tokens = fold(args.q).split(' ')
    rows = rows.filter(row => {
      const text = fold(String(row.name ?? row.title) + ' ' + String(row.line ?? ''))
      return tokens.every(word => text.includes(word))
    })
  }
  if (args.role) {
    const asked = fold(args.role)
    const names = Object.hasOwn(ROLE_NAMES, asked) ? ROLE_NAMES[asked] : [asked]
    rows = rows.filter(row => names.includes(fold(String(row.role ?? ''))))
  }
  for (const k of ['element', 'rarity', 'character'] as const) {
    if (args[k]) rows = rows.filter(row => fold(String(row[k] ?? '')) === fold(args[k]!))
  }
  return pageOf(rows, args, rows[0]?.source ?? source)
}
