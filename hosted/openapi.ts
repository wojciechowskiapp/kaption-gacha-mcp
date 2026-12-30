const str = { type: 'string' };
const opt = { type: ['string', 'null'] };
const int = { type: 'integer', minimum: 0 };
const bool = { type: 'boolean' };
const day = { ...str, format: 'date' };
const instant = { ...str, format: 'date-time' };
const source = { ...str, format: 'uri', pattern: '^https://kaption[.]one/', description: 'Visible credit link. Prefer the item source where present.' };
const game = { ...str, description: 'Game ID from GET /v1/games' };
const object = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties) });
const array = (items: unknown) => ({ type: 'array', items });
const common = { schema: { type: 'integer', const: 1 }, source };
const share = { type: 'number', minimum: 0, maximum: 1 };
const pictures = {
  icon: { ...opt, format: 'uri', description: 'Square portrait, 192 pixels, transparent.' },
  art: { ...opt, format: 'uri', description: 'Full art, transparent.' },
  face: { ...object({ x: share, y: share, width: share }), type: ['object', 'null'],
    description: 'Where the face is on the art: its centre and width as shares of the art, for a crop.' },
};
const character = { name: str, slug: str, element: opt, type: opt, rarity: opt, releaseDay: { ...opt, format: 'date' }, role: opt, tier: opt, source, ...pictures };
const build = object({
  weapons: array(str), sets: array(object({ pieces: { type: ['integer', 'null'] }, combine: bool, options: array(str) })),
  mainStats: array(object({ slot: str, stats: array(str) })), statGoals: array(object({ stat: str, value: str })),
  levelOrder: array(str), teams: array(array(str)),
});
const ayaka = {
  "name": "Kamisato Ayaka",
  "slug": "kamisato-ayaka",
  "element": "Cryo",
  "type": "Sword",
  "rarity": "5",
  "releaseDay": "2021-07-21",
  "role": "Main DPS",
  "tier": "B",
  "source": "https://kaption.one/characters/genshin-impact/kamisato-ayaka/",
  "icon": "https://kaption.one/img/characters/genshin/portrait/UI_AvatarIcon_Ayaka.webp",
  "art": "https://kaption.one/img/characters/genshin/splash/UI_Gacha_AvatarImg_Ayaka.webp",
  "face": {"x": 0.432, "y": 0.269, "width": 0.051},
  "build": {
    "weapons": [
      "Mistsplitter Reforged",
      "Azurelight",
      "Primordial Jade Cutter"
    ],
    "sets": [
      {
        "pieces": 4,
        "combine": false,
        "options": [
          "Blizzard Strayer"
        ]
      },
      {
        "pieces": 2,
        "combine": true,
        "options": [
          "Blizzard Strayer",
          "Noblesse Oblige"
        ]
      },
      {
        "pieces": 4,
        "combine": false,
        "options": [
          "A Day Carved From Rising Winds"
        ]
      },
      {
        "pieces": null,
        "combine": false,
        "options": [
          "Marechaussee Hunter"
        ]
      }
    ],
    "mainStats": [
      {
        "slot": "Sands",
        "stats": [
          "ATK%",
          "Energy Recharge"
        ]
      },
      {
        "slot": "Goblet",
        "stats": [
          "Cryo DMG Bonus",
          "ATK%"
        ]
      },
      {
        "slot": "Circlet",
        "stats": [
          "CRIT DMG",
          "CRIT Rate"
        ]
      }
    ],
    "statGoals": [],
    "levelOrder": [
      "Kamisato Art: Soumetsu",
      "Kamisato Art: Kabuki",
      "Kamisato Art: Hyouka"
    ],
    "teams": [
      [
        "Kamisato Ayaka",
        "Furina",
        "Vodyanitsa",
        "Escoffier"
      ],
      [
        "Kamisato Ayaka",
        "Kaeya",
        "Barbara",
        "Traveler (Anemo)"
      ],
      [
        "Kamisato Ayaka",
        "Shenhe",
        "Sangonomiya Kokomi",
        "Kaedehara Kazuha"
      ],
      [
        "Kamisato Ayaka",
        "Durin",
        "Xiangling",
        "Diona"
      ],
      [
        "Kamisato Ayaka",
        "Shenhe",
        "Mona",
        "Kaedehara Kazuha"
      ],
      [
        "Kamisato Ayaka",
        "Diona",
        "Barbara",
        "Sucrose"
      ],
      [
        "Kamisato Ayaka",
        "Layla",
        "Shenhe",
        "Kaedehara Kazuha"
      ],
      [
        "Kamisato Ayaka",
        "Durin",
        "Bennett",
        "Diona"
      ]
    ]
  }
};
const { build: _build, ...profile } = ayaka;

const params = {
  game, slug: str, q: { ...str, minLength: 1, maxLength: 100 }, role: str, element: str, character: str, rarity: str,
  offset: { ...int, default: 0 }, limit: { ...int, minimum: 1, maximum: 100, default: 50 },
  pulls: { ...int, maximum: 9999 }, pity: { ...int, default: 0 }, guaranteed: { ...bool, default: false },
};
type Param = keyof typeof params;
const headers = {
  'RateLimit-Policy': { schema: str, description: 'Account limits per minute and UTC day.' },
  RateLimit: { schema: str, description: 'Remaining calls and seconds until reset.' },
};
const json = (schema: unknown, example: unknown) => ({ 'application/json': { schema, example } });
function error(code: string, message: string, others: string[] = []) {
  return { description: message, content: json(object({ error: { ...str, enum: [code, ...others] }, message: str }), { error: code, message }) };
}

/** The documentation and the Worker use the same plain object. No build-time data or network reads. */
export function developerOpenApi() {
  const paths: Record<string, { get: Record<string, unknown> }> = {};
  function endpoint(path: string, summary: string, fields: Record<string, unknown>, item: Record<string, unknown>,
    filters: Param[] = [], total: number | null = 1) {
    const list = total !== null;
    const names: Param[] = [];
    if (path.includes('{game}')) names.push('game');
    if (path.includes('{slug}')) names.push('slug');
    names.push(...filters);
    if (list) names.push('limit', 'offset');
    const parameters = names.map(name => {
      const inPath = path.includes('{' + name + '}');
      return { name, in: inPath ? 'path' : 'query', schema: params[name], required: inPath || name === 'pulls' || (path === 'search' && name === 'q') };
    });
    const envelope = object({ ...common, items: array(object(fields)), total: int, nextOffset: { type: ['integer', 'null'], minimum: 0 } });
    const singular = object({ ...common, ...fields });
    const schema = list ? envelope : path.endsWith('pull-odds') ? { oneOf: [singular, object({
      ...common, items: { type: 'array', maxItems: 0 }, total: { const: 0 }, nextOffset: { type: 'null' },
    })] } : singular;
    const example = list ? { schema: 1, source: item.source, items: total ? [item] : [], total, nextOffset: total > 1 ? 1 : null }
      : { schema: 1, ...item };
    paths['/v1/' + path] = { get: {
      operationId: path.replace('{game}/', '').replace('characters/{slug}', 'character').replaceAll('-', '_'),
      summary, parameters,
      responses: {
        200: { description: summary, headers, content: json(schema, example) },
        400: error('invalid_request', 'Check the request parameters.'),
        401: error('missing_key', 'Send a valid bearer token.', ['invalid_key']),
        404: error('not_found', 'No matching record.', ['unknown_game']),
        429: { ...error('rate_limited', 'Wait before trying again.', ['daily_limit']),
          headers: { ...headers, 'Retry-After': { schema: int, description: 'Seconds until the next available call.' } } },
        503: error('unavailable', 'Data unavailable. Try again later.'),
      },
    } };
  }
  endpoint('games', 'Games and available feeds', { game, name: str, version: opt, feeds: array(str), source },
    {"game":"zzz","name":"Zenless Zone Zero","version":"3.4","source":"https://kaption.one/characters/zenless-zone-zero/","feeds":["codes","characters","tiers","calendar","endgame","pull-odds"]}, [], 5);
  endpoint('{game}/codes', 'Active redeem codes and known rewards', {
    code: { ...str, description: 'EXAMPLECODE is a fictional example.' },
    official: { ...bool, description: 'True for a publisher announcement, video, post or HoYoLAB panel.' },
    rewards: array(object({ name: str, count: int })), expiresAt: { ...opt, format: 'date-time' }, source,
  }, { code: 'EXAMPLECODE', official: false, rewards: [{ name: 'Primogem', count: 60 }],
    expiresAt: '2027-01-05T16:59:00Z', source: 'https://kaption.one/codes/genshin-impact/' });
  endpoint('{game}/calendar', 'Current and upcoming dates', {
    kind: { enum: ['banner', 'event', 'version', 'reset'] }, name: opt, day: { ...opt, format: 'date' },
    startsAt: { ...opt, format: 'date-time' },
    startsDay: { ...opt, format: 'date', description: 'The day of the version update a banner or event opens with. startsAt is null then.' },
    endsAt: { ...opt, format: 'date-time' }, source,
    characters: { ...array(object({ name: str, source: { ...opt, format: 'uri' }, ...pictures })), description: 'Who a banner features. Empty for other kinds.' },
  }, { kind: 'banner', name: 'Anastasya, Danica', startsAt: null, startsDay: '2026-12-16', endsAt: '2027-01-05T16:59:00Z', day: null, source: 'https://kaption.one/banners/genshin-impact/',
    characters: [{"name": "Anastasya", "source": "https://kaption.one/characters/genshin-impact/anastasya/", "icon": "https://kaption.one/img/characters/genshin/portrait/UI_AvatarIcon_Anastasya.webp", "art": "https://kaption.one/img/characters/genshin/splash/UI_Gacha_AvatarImg_Anastasya.webp", "face": {"x": 0.462, "y": 0.281, "width": 0.036}}, {"name": "Danica", "source": "https://kaption.one/characters/genshin-impact/danica/", "icon": "https://kaption.one/img/characters/genshin/portrait/UI_AvatarIcon_Danica.webp", "art": "https://kaption.one/img/characters/genshin/splash/UI_Gacha_AvatarImg_Danica.webp", "face": {"x": 0.61, "y": 0.195, "width": 0.046}}] }, [], 4);
  endpoint('{game}/characters', 'Released characters', character, profile, ['q', 'element', 'role', 'rarity']);
  endpoint('{game}/characters/{slug}', 'Character and build', { ...character, build }, ayaka, [], null);
  endpoint('{game}/tiers', 'Kaption ratings by role', { name: str, slug: str, role: str, tier: str, reason: str, version: str, source },
    {"name":"Mavuika","slug":"mavuika","role":"Main DPS","tier":"S","reason":"Mavuika is an S as a main: she can use her Elemental Burst without Energy and gets an ATK buff when teammates trigger a Nightsoul Burst.","version":"7.3","source":"https://kaption.one/tier-list/genshin-impact/#c-mavuika"}, ['role'], 129);
  endpoint('{game}/banners', 'Past banners and days since the last one', { character: str, start: day, end: day, daysSinceLast: int, source },
    {"character":"Chasca","start":"2026-11-24","end":"2026-12-15","daysSinceLast":14,"source":"https://kaption.one/numbers/hu-tao-rerun/"}, ['character'], 4);
  endpoint('{game}/endgame', 'Current endgame seasons', { name: str, season: str, startsAt: instant, endsAt: { ...opt, format: 'date-time' }, favours: array(str), source },
    {"name":"Stygian Onslaught","season":"Frostblade Clash","startsAt":"2026-12-23T02:00:00Z","endsAt":null,"favours":["High-Frequency DMG","Stellar Glimmer"],"source":"https://kaption.one/endgame/genshin-impact/stygian-onslaught/"}, [], 3);
  endpoint('{game}/quests', 'Quest guides', { name: str, kind: opt, source },
    {"name":"Woven Wishes","kind":null,"source":"https://kaption.one/quests/genshin-impact/woven-wishes/"}, ['q']);
  endpoint('{game}/updates', 'News and patch notes', { title: str, day, source },
    {"title":"How to play Danica in Genshin: shield, rotation and teams","day":"2026-12-16","source":"https://kaption.one/news/genshin-impact-danica-anastasya-teams/"});
  endpoint('{game}/pull-odds', 'Chance of one featured character, from 0 to 1', {
    pulls: int, pity: int, guaranteed: bool, chance: { type: 'number', minimum: 0, maximum: 1 },
  }, { pulls: 1, pity: 89, guaranteed: true, chance: 1, source: 'https://kaption.one/tools/pull-calculator/genshin-impact/' },
  ['pulls', 'pity', 'guaranteed'], null);
  endpoint('polish-games', 'Official Polish support and available fan translations', {
    name: str, official: object({ interface: bool, subtitles: bool, audio: bool }), fan: { type: ['array', 'null'], items: str }, source,
  }, {"name":"Genshin Impact","official":{"interface":false,"audio":false,"subtitles":false},"fan":[],"source":"https://kaption.one/polish-in-games/genshin-impact/"}, ['q']);
  endpoint('releases', 'Game version release days', { game, version: str, day, source },
    { game: 'genshin', version: '7.3', day: '2026-12-16', source: 'https://kaption.one/updates/genshin-impact/' });
  endpoint('search', 'Search Kaption pages', { title: str, game, line: str, source },
    { title: profile.name, game: 'genshin', line: 'Genshin Impact · characters', source: profile.source }, ['q', 'game']);
  endpoint('me', 'Your API plan and usage', { plan: str, minuteLimit: int, dailyLimit: int, today: int },
    { plan: 'free', minuteLimit: 60, dailyLimit: 5000, today: 1, source: 'https://kaption.one/developers/keys/' }, [], null);
  return {
    openapi: '3.1.0',
    info: { title: 'Kaption API', version: '1.0.0', description: 'Free with a visible source link. Lists show one example item or an empty result. Data and counts change. Ignore new fields. No v1 fields are removed or renamed. Removals require v2 and six months of notice in the changelog.' },
    servers: [{ url: 'https://api.kaption.one' }],
    externalDocs: { url: 'https://kaption.one/developers/api/' },
    components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'Kaption API key' } } },
    security: [{ bearerAuth: [] }], paths,
  };
}
