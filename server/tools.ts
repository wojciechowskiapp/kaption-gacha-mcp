// The tools: name, title, what it is for, what it takes. The JSON API at https://api.kaption.one/v1 answers the same questions.
import { z } from 'zod'

export const game = z.enum(['genshin', 'starrail', 'zzz', 'wuwa', 'endfield'])
const pages = { limit: z.number().int().min(1).max(100).optional(), offset: z.number().int().min(0).optional() }
const term = z.string().trim().min(1).max(100)
const byGame = { game, ...pages }
const role = term.optional().describe('main, sub, support or a role name from the results')
export const operations = {
  games: ['list_games', 'List games', 'Supported games, versions and available feeds', z.strictObject(pages)],
  codes: ['get_codes', 'Get active codes', 'All active redeem codes and known rewards. The official flag marks codes from publishers.', z.strictObject(byGame)],
  calendar: ['whats_on', 'See what is on', 'Current and upcoming events, banners, versions and resets', z.strictObject(byGame)],
  characters: ['find_characters', 'Find characters', 'Released characters by name, element, role or rarity', z.strictObject({
    ...byGame, q: term.optional(), element: term.optional(), role, rarity: term.optional(),
  })],
  character: ['get_character', 'Get a character build', 'Character facts, build and teams by slug', z.strictObject({ game, slug: term })],
  tiers: ['tier_list', 'Read a tier list', 'Kaption tier ratings and reasons', z.strictObject({ ...byGame, role })],
  banners: ['banner_history', 'See past banners', 'Past banners and days since the last appearance', z.strictObject({ ...byGame, character: term.optional() })],
  endgame: ['endgame', 'See endgame seasons', 'Current seasons and what they favour', z.strictObject(byGame)],
  quests: ['find_quests', 'Find quests', 'Quest names and guide links', z.strictObject({ ...byGame, q: term.optional() })],
  'pull-odds': ['pull_odds', 'Work out pull odds', 'Chance of one featured character, including estimated soft pity', z.strictObject({
    game, pity: z.number().int().nonnegative().optional(), guaranteed: z.boolean().optional(), pulls: z.number().int().min(0).max(9999),
  })],
  'polish-games': ['polish_games', 'Find games in Polish', 'Official and fan Polish support', z.strictObject({ ...pages, q: term.optional() })],
  search: ['search_kaption', 'Search Kaption', 'Search game guides and news by title', z.strictObject({ ...pages, game: game.optional(), q: term })],
} as const

export type Operation = keyof typeof operations
export type Args = { game?: string; q?: string; slug?: string; role?: string; character?: string; element?: string; rarity?: string;
  limit?: number; offset?: number; pity?: number; guaranteed?: boolean; pulls?: number }
