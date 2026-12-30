// The pull calculator's model: one banner is a small state machine and the chance is computed exactly, never by
// random draws (the tests hold a simulation beside it). Pure: no game is named here, no clock, no DOM. A game is
// data (data/pulls/<game>.json, read by `rulesOf`); a rule no primitive covers is a new primitive with tests.

/** What the model needs of one banner, as plain numbers. */
export type Rules = {
  /** Chance of the top rarity on a pull before the soft pity. */
  baseRate: number;
  /** The pull number that is always the top rarity. */
  hardPity: number;
  /** The chance rises by `step` on every pull from pull number `start` (players measured it, the game does not print it). */
  soft: { start: number; step: number } | null;
  /** Chance the top-rarity item is a featured one when no guarantee is held. */
  featuredShare: number;
  /** True when the next top-rarity item after a miss is certain to be a featured one. */
  guarantee: boolean;
  /** How many featured items share the banner; the target is one of them. */
  featuredCount: number;
  /** Fate points after which the chosen item is certain (Genshin's Epitomized Path); 0 when there is no path. */
  choicePoints: number;
};

/** Where a player stands: pulls since the last top-rarity item, the guarantee, the fate points. */
export type State = { pity: number; guaranteed: boolean; fate: number };

export type Options = { soft?: boolean };

export type Distribution = {
  /** cumulative[n] = chance the target copies are all in after n pulls (n = 0..maxPulls). */
  cumulative: Float64Array;
  /** Expected pulls to get them; exact when maxPulls reaches the worst case, else a lower bound. */
  expected: number;
};

/** A rules file's banner (every number is { value, kind, source, checked, version }) as plain numbers for the model. */
export function rulesOf(banner: {
  baseRate: { value: number }; hardPity: { value: number }; featuredShare: { value: number }; guarantee: { value: boolean };
  featuredCount: { value: number }; choicePoints: { value: number }; softPity?: { start: { value: number }; step: { value: number } } | null;
}): Rules {
  return {
    baseRate: banner.baseRate.value,
    hardPity: banner.hardPity.value,
    soft: banner.softPity ? { start: banner.softPity.start.value, step: banner.softPity.step.value } : null,
    featuredShare: banner.featuredShare.value,
    guarantee: banner.guarantee.value,
    featuredCount: banner.featuredCount.value,
    choicePoints: banner.choicePoints.value,
  };
}

function check(rules: Rules): void {
  const ok = Number.isInteger(rules.hardPity) && rules.hardPity >= 1 && rules.baseRate > 0 && rules.baseRate <= 1
    && rules.featuredShare > 0 && rules.featuredShare <= 1 && Number.isInteger(rules.featuredCount) && rules.featuredCount >= 1
    && Number.isInteger(rules.choicePoints) && rules.choicePoints >= 0
    && (!rules.soft || (rules.soft.start >= 1 && rules.soft.start < rules.hardPity && rules.soft.step > 0));
  if (!ok) throw new Error('[pulls] rules out of range');
  // Without a guarantee and with a share under 1 the worst case has no end: no banner in the data is like that.
  if (!rules.guarantee && rules.featuredShare < 1 && rules.choicePoints === 0) throw new Error('[pulls] a banner with misses and no guarantee has no worst case');
}

/** Chance that the next pull is the top rarity when `pity` pulls have passed since the last one. */
export function pullChance(rules: Rules, pity: number, soft = true): number {
  const n = pity + 1;
  if (n >= rules.hardPity) return 1;
  if (soft && rules.soft && n >= rules.soft.start) return Math.min(1, rules.baseRate + rules.soft.step * (n - rules.soft.start + 1));
  return rules.baseRate;
}

/**
 * The most pulls `copies` target copies can take from this state, or Infinity when no rule ends the wait. With a path,
 * or one featured item, every miss is followed by a certain hit, so the bound is exact. With two or more featured
 * items and no path the target can keep missing for ever: there is no worst case, only `horizonPulls`.
 */
export function worstCasePulls(rules: Rules, state: State, copies: number): number {
  check(rules);
  if (rules.choicePoints === 0 && rules.featuredCount > 1) return Number.POSITIVE_INFINITY;
  const first = Math.max(1, rules.hardPity - state.pity);
  const misses = rules.choicePoints > 0 ? rules.choicePoints : rules.featuredShare < 1 ? 1 : 0;
  const missesFirst = rules.choicePoints > 0 ? Math.max(0, rules.choicePoints - state.fate) : state.guaranteed ? 0 : misses;
  return first + missesFirst * rules.hardPity + (copies - 1) * rules.hardPity * (1 + misses);
}

/**
 * How many pulls a chart or a quantile needs to look at: the worst case when there is one. Without one, the wait is
 * bounded by a count of top-rarity drops D, each at most one hard pity long and each the target with a chance of at
 * least featuredShare / featuredCount (the unguaranteed case; a guaranteed drop is better). D is the smallest count
 * for which the chance of fewer than `copies` hits in D drops is under a ten-billionth.
 */
export function horizonPulls(rules: Rules, state: State, copies: number): number {
  const worst = worstCasePulls(rules, state, copies);
  if (Number.isFinite(worst)) return worst;
  const q = rules.featuredShare / rules.featuredCount;
  let drops = copies;
  for (;;) {
    // P(Binomial(drops, q) < copies)
    let term = (1 - q) ** drops;
    let below = copies > 0 ? term : 0;
    for (let k = 1; k < copies; k += 1) { term *= ((drops - k + 1) / k) * (q / (1 - q)); below += term; }
    if (below < 1e-10) break;
    drops += 1;
  }
  return Math.max(1, rules.hardPity - state.pity) + drops * rules.hardPity;
}

const stride = (rules: Rules) => ({ g: rules.choicePoints + 1, pity: 2 * (rules.choicePoints + 1) });

/**
 * The exact distribution of pulls to `copies` target copies from `state`, for 0..maxPulls pulls: a dynamic program over
 * (copies in, pity counter, guarantee, fate points). `soft: false` keeps the base rate until the hard pity.
 */
export function distribution(rules: Rules, state: State, copies: number, maxPulls: number, opts: Options = {}): Distribution {
  check(rules);
  if (!Number.isInteger(copies) || copies < 1 || !Number.isInteger(maxPulls) || maxPulls < 0) throw new Error('[pulls] bad request');
  const soft = opts.soft !== false;
  const H = rules.hardPity;
  const P = rules.choicePoints;
  const { g: sg, pity: sp } = stride(rules);
  const size = copies * H * sp;
  const idx = (k: number, pity: number, g: number, f: number) => (k * H + pity) * sp + g * sg + f;
  let cur = new Float64Array(size);
  let next = new Float64Array(size);
  const rate = new Float64Array(H);
  for (let p = 0; p < H; p += 1) rate[p] = pullChance(rules, p, soft);
  const startF = Math.min(Math.max(state.fate, 0), P);
  cur[idx(0, Math.min(Math.max(state.pity, 0), H - 1), state.guaranteed ? 1 : 0, startF)] = 1;

  const cumulative = new Float64Array(maxPulls + 1);
  let done = 0;
  let expected = 0;
  const share = rules.featuredShare;
  const targetOf = 1 / rules.featuredCount;
  for (let n = 1; n <= maxPulls; n += 1) {
    expected += 1 - done;
    next.fill(0);
    for (let k = 0; k < copies; k += 1) {
      for (let pity = 0; pity < H; pity += 1) {
        for (let g = 0; g < 2; g += 1) {
          for (let f = 0; f <= P; f += 1) {
            const m = cur[idx(k, pity, g, f)];
            if (m === 0) continue;
            const p = rate[pity];
            if (p < 1) next[idx(k, pity + 1, g, f)] += m * (1 - p);
            const hit = m * p;
            if (hit === 0) continue;
            if (P > 0 && f >= P) {
              // the fate points are full: the chosen item is certain
              if (k + 1 === copies) done += hit; else next[idx(k + 1, 0, 0, 0)] += hit;
              continue;
            }
            const feat = g ? 1 : share;
            const bump = P > 0 ? Math.min(f + 1, P) : 0;
            const win = hit * feat * targetOf;
            if (k + 1 === copies) done += win; else next[idx(k + 1, 0, 0, 0)] += win;
            // featured, but another of the featured items
            const other = hit * feat * (1 - targetOf);
            if (other > 0) next[idx(k, 0, 0, bump)] += other;
            // not featured: the guarantee (when the game has one) and a fate point
            const miss = g ? 0 : hit * (1 - feat);
            if (miss > 0) next[idx(k, 0, rules.guarantee ? 1 : 0, bump)] += miss;
          }
        }
      }
    }
    [cur, next] = [next, cur];
    cumulative[n] = Math.min(1, done);
  }
  return { cumulative, expected };
}

/** The states a player can be in after `pulls` pulls with the target not yet in, and the chance it is in already. */
export function evolve(rules: Rules, state: State, pulls: number, opts: Options = {}): { done: number; states: { state: State; weight: number }[] } {
  check(rules);
  const soft = opts.soft !== false;
  const H = rules.hardPity;
  const P = rules.choicePoints;
  const key = (pity: number, g: number, f: number) => (pity * 2 + g) * (P + 1) + f;
  let cur = new Map<number, number>([[key(Math.min(state.pity, H - 1), state.guaranteed ? 1 : 0, Math.min(state.fate, P)), 1]]);
  let done = 0;
  const targetOf = 1 / rules.featuredCount;
  for (let n = 0; n < pulls; n += 1) {
    const next = new Map<number, number>();
    const add = (pity: number, g: number, f: number, m: number) => { const k = key(pity, g, f); next.set(k, (next.get(k) ?? 0) + m); };
    for (const [k, m] of cur) {
      const f = k % (P + 1);
      const g = Math.floor(k / (P + 1)) % 2;
      const pity = Math.floor(k / (P + 1) / 2);
      const p = pullChance(rules, pity, soft);
      if (p < 1) add(pity + 1, g, f, m * (1 - p));
      const hit = m * p;
      if (hit === 0) continue;
      if (P > 0 && f >= P) { done += hit; continue; }
      const feat = g ? 1 : rules.featuredShare;
      const bump = P > 0 ? Math.min(f + 1, P) : 0;
      done += hit * feat * targetOf;
      if (feat * (1 - targetOf) > 0) add(0, 0, bump, hit * feat * (1 - targetOf));
      if (!g && 1 - feat > 0) add(0, rules.guarantee ? 1 : 0, bump, hit * (1 - feat));
    }
    cur = next;
  }
  const states = [...cur].map(([k, weight]) => {
    const f = k % (P + 1);
    const g = Math.floor(k / (P + 1)) % 2;
    return { state: { pity: Math.floor(k / (P + 1) / 2), guaranteed: g === 1, fate: f }, weight };
  });
  return { done, states };
}

/** The first pull count at which the cumulative chance reaches `q` (0 < q <= 1). */
export function quantile(cumulative: ArrayLike<number>, q: number): number {
  for (let n = 0; n < cumulative.length; n += 1) if (cumulative[n] >= q - 1e-12) return n;
  return cumulative.length - 1;
}

/** Expected pulls to one top-rarity item from a fresh counter: the rate the game prints as "including the guarantee" is its inverse. */
function pullsPerTopItem(rules: Rules, soft: boolean): number {
  let survive = 1;
  let e = 0;
  for (let n = 1; n <= rules.hardPity; n += 1) {
    e += survive;
    survive *= 1 - pullChance(rules, n - 1, soft);
  }
  return e;
}

/** The average chance of a top-rarity item per pull, guarantee of the hard pity included (the games' "consolidated" rate). */
export function averageRate(rules: Rules, opts: Options = {}): number {
  check(rules);
  return 1 / pullsPerTopItem(rules, opts.soft !== false);
}

/** The average chance per pull of the target item: top-rarity items needed per target, from the start of a cycle. */
export function featuredRate(rules: Rules, opts: Options = {}): number {
  check(rules);
  const P = rules.choicePoints;
  const targetOf = 1 / rules.featuredCount;
  // events: top-rarity items won, state (g, f) after each; expected events until the target
  let cur = new Map<string, number>([['0:0', 1]]);
  let expectedEvents = 0;
  for (let step = 0; step < 4000 && cur.size > 0; step += 1) {
    let alive = 0;
    for (const m of cur.values()) alive += m;
    if (alive < 1e-16) break;
    expectedEvents += alive;
    const next = new Map<string, number>();
    const add = (g: number, f: number, m: number) => { const k = `${g}:${f}`; next.set(k, (next.get(k) ?? 0) + m); };
    for (const [k, m] of cur) {
      const [g, f] = k.split(':').map(Number);
      if (P > 0 && f >= P) continue;
      const feat = g ? 1 : rules.featuredShare;
      const bump = P > 0 ? Math.min(f + 1, P) : 0;
      if (feat * (1 - targetOf) > 0) add(0, bump, m * feat * (1 - targetOf));
      if (!g && 1 - feat > 0) add(rules.guarantee ? 1 : 0, bump, m * (1 - feat));
    }
    cur = next;
  }
  return 1 / (expectedEvents * pullsPerTopItem(rules, opts.soft !== false));
}
