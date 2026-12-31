// The tools: name, title, what it is for, what it takes. The JSON API at https://api.kaption.one/v1 answers the same questions.
import { z } from 'zod'

export const game = z.enum(['genshin', 'starrail', 'zzz', 'wuwa', 'endfield', 'silverpalace', 'nte']).describe(
  'Game ID: genshin (Genshin Impact), starrail (Honkai: Star Rail), zzz (Zenless Zone Zero), wuwa (Wuthering Waves), endfield (Arknights: Endfield), silverpalace (Silver Palace), nte (Neverness to Everness)')
const pages = {
  limit: z.number().int().min(1).max(100).optional().describe('How many rows to return, 50 when left out. The answer has items, their total and, when there are more, nextOffset'),
  offset: z.number().int().min(0).optional().describe('Rows to skip. Send nextOffset from the last answer to read on'),
}
const term = z.string().trim().min(1).max(100)
const byGame = { game, ...pages }
const role = term.optional().describe('Only this role: main, sub, support, or a role name from an earlier answer')
export const operations = {
  games: ['list_games', 'List games',
    'List the games Kaption covers: the game ID the other tools take, the current version and which feeds the game has (codes, characters, tiers, calendar, endgame, pull-odds and more). ' +
    'Use it to check a game\'s version or whether Kaption has a kind of data for it before you call another tool.',
    z.strictObject(pages)],
  codes: ['get_codes', 'Get redeem codes',
    'Get the redeem codes that work now in one game. Each has the code, its rewards with counts, expiresAt in UTC (null when nobody knows) and official, which is true when the publisher posted the code itself. Any other code was confirmed by at least two independent sources. ' +
    'Expired codes are left out. It cannot redeem a code or see which ones the player has used.',
    z.strictObject(byGame)],
  calendar: ['get_schedule', 'Get the schedule',
    'Get what is on now and what comes next in one game: character banners, events, version updates and endgame resets, told apart by kind (banner, event, version, reset). ' +
    'Use it for "who is on the banner now" and "when does this end". Times are UTC. When something opens with a version update, startsAt is null and startsDay has the day. ' +
    'It lists only dates the publisher has given and leaves out what is over. For earlier banners use get_banner_history, for what an endgame season favours use get_endgame.',
    z.strictObject(byGame)],
  characters: ['find_characters', 'Find characters',
    'Find released characters in one game by part of the name, element, role or rarity. Filters combine, and without any you get everyone. ' +
    'Each row has the name, slug, element, weapon type or Path, rarity, release day, role and tier. ' +
    'Use it to answer "which 4-star Hydro supports are there" and to get the slug that get_character needs. For the reasons behind a rating use get_tier_list.',
    z.strictObject({
      ...byGame, q: term.optional().describe('Part of the English name, for example "ayaka"'),
      element: term.optional().describe('Element as the game names it, for example Pyro, Ice or Electric'), role,
      rarity: term.optional().describe('Stars (5 or 4), or the rank letter in Zenless Zone Zero (S or A)'),
    })],
  character: ['get_character', 'Get a character build',
    'Get one character\'s profile and build: weapons, gear sets, main stats, stat goals, what to level first and teams. ' +
    'Use it for any question about how to build or play with a character. Take the slug from find_characters, because an unknown slug returns not_found. ' +
    'The build is Kaption\'s advice for the current version. Kaption cannot see the player\'s own account or gear.',
    z.strictObject({ game, slug: term.describe('The character\'s slug from find_characters, for example "kamisato-ayaka"') })],
  tiers: ['get_tier_list', 'Get the tier list',
    'Get Kaption\'s ratings of one game\'s characters for the current version. Each row has the name, slug, role, tier letter, version and the reason in one sentence. ' +
    'Use it to compare characters or name the best in a role. A tier is an opinion, so say it is Kaption\'s and for which version. For how to build someone use get_character.',
    z.strictObject({ ...byGame, role })],
  banners: ['get_banner_history', 'Get past banners',
    'Get when characters were on past banners in one game: the first and last day and daysSinceLast, the days since the last one ended. ' +
    'Use it for "how long since Hu Tao\'s last banner". It does not predict reruns. For banners that run now or are announced use get_schedule.',
    z.strictObject({ ...byGame, character: term.optional().describe('One character by English name or slug, for example "hu-tao". Leave out for everyone') })],
  endgame: ['get_endgame', 'Get endgame seasons',
    'Get the current season of each endgame mode in one game, such as Spiral Abyss, Memory of Chaos or Shiyu Defense: the season\'s name, its start and end in UTC (null when not announced) and favours, the damage types and mechanics it rewards. ' +
    'Use it before you suggest a team for a mode. Seasons that are over are left out.',
    z.strictObject(byGame)],
  quests: ['find_quests', 'Find quest guides',
    'Find quests in one game by part of the name and get the link to Kaption\'s guide. Each row has the name, the kind (null when not known) and the link in source. ' +
    'It returns links, not the steps or the story, so give the player the link. For maps, puzzles and articles use search_guides.',
    z.strictObject({ ...byGame, q: term.optional().describe('Part of the quest\'s English name, for example "woven". Leave out for all quests') })],
  'pull-odds': ['calculate_pull_odds', 'Calculate pull odds',
    'Calculate the chance, from 0 to 1, to get the featured character with the pulls the player has. It counts hard pity, the 50/50 and soft pity, which is an estimate because the games do not publish it. ' +
    'If the player has not said, ask for their pity and whether they still have a guarantee after losing the last 50/50. ' +
    'It is the chance of one copy of the character, not of a weapon or more copies. A pity at or above the hard pity returns invalid_request.',
    z.strictObject({
      game, pity: z.number().int().nonnegative().optional().describe('Pulls since the last top-rarity character, 0 when left out'),
      guaranteed: z.boolean().optional().describe('true when the next top-rarity character is sure to be the featured one because the player lost the last 50/50 and has not used that guarantee yet.'),
      pulls: z.number().int().min(0).max(9999).describe('How many pulls the player can make'),
    })],
  'polish-games': ['find_polish_games', 'Find games in Polish',
    'Check whether a game can be played in Polish: official Polish menus, subtitles and voices, and the fan translations Kaption knows. ' +
    'Search by title with q before saying Kaption has not checked a game. No match does not mean the game lacks Polish support.',
    z.strictObject({ ...pages, q: term.optional().describe('Part of the game\'s name, for example "silksong". Leave out for every checked game') })],
  search: ['search_guides', 'Search guides and news',
    'Search Kaption\'s guides, news, tools, quests and character pages by the words in their titles. Each hit has the title, game, one line and the link in source. ' +
    'Use it when no other tool fits, for example for a map, a puzzle or a beginner\'s question. It does not read the full text, so send one to three key words. ' +
    'For codes, builds, ratings and dates use the tools above, which return the facts themselves.',
    z.strictObject({ ...pages, game: game.optional(), q: term.describe('One to three key words from the title, for example "safe code"') })],
} as const

export type Operation = keyof typeof operations
export type Args = { game?: string; q?: string; slug?: string; role?: string; character?: string; element?: string; rarity?: string;
  limit?: number; offset?: number; pity?: number; guaranteed?: boolean; pulls?: number }
