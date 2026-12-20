import type { DrawStats } from '../types';

/**
 * Point-creep projection.
 *
 * Model: every year, applicants who don't draw come back next year with one more point; a fraction
 * `retention` of them (net of drop-outs and people switching in from other hunts) re-applies, and
 * `newEntrants` applicants show up at 0 points (first-timers plus last year's winners, who reset to 0).
 * `retention` is fitted from consecutive years of published applicant-per-point distributions.
 */
export interface CreepModel {
  retention: number;
  newEntrants: number;
  /** `static`: everyone else's points stay as this year's (only yours rise); used where it backtested better than the flow. */
  basis: 'fitted' | 'pooled' | 'static';
  pairs: number; // year pairs the fit used
}

/** This year's field held fixed: next year looks like this year, and only your own points change. */
export const staticModel = (): CreepModel => ({ retention: 1, newEntrants: 0, basis: 'static', pairs: 0 });

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const key = (p: number) => Math.round(p * 10) / 10;

function rowsOf(d: DrawStats) {
  return (d.byPoints ?? []).filter((r) => r.applicants > 0).sort((a, b) => b.points - a.points);
}
const usable = (d: DrawStats) => d.tags !== undefined && rowsOf(d).length > 0;

function prefFraction(above: number, atLevel: number, tags: number): number {
  if (above >= tags) return 0;
  if (above + atLevel <= tags) return 1;
  return (tags - above) / atLevel;
}

/**
 * Squared-points lottery (WA special permits): an applicant's weight is (points held + SQUARED_OFFSET)².
 * SQUARED_OFFSET = 1 assumes the current year's application counts as a point — to be confirmed against WDFW's rules.
 */
export const SQUARED_OFFSET = 1;
const sqWeight = (p: number) => (p + SQUARED_OFFSET) ** 2;
/** Montana: 1 + P², P counting the point bought with this application; held −1 = applied without buying one (weight 1). */
const onePlusSq = (p: number) => 1 + (p + 1) ** 2;
/** North Dakota: 1 chance at 0 points, 1 + 2P at 1–3 points, 1 + P³ from 4 (P = points held before applying). */
const doubledThenCubed = (p: number) => (p <= 0 ? 1 : p <= 3 ? 1 + 2 * p : 1 + p ** 3);
/** South Dakota: (points + 1)³. */
const cubed = (p: number) => (p + 1) ** 3;
const weightOf = (d: DrawStats) =>
  d.weightFormula === 'one-plus-squared'
    ? onePlusSq
    : d.weightFormula === 'doubled-then-cubed'
      ? doubledThenCubed
      : d.weightFormula === 'cubed'
        ? cubed
        : sqWeight;
/** Applicants missing from the point table (Montana: didn't buy a point) still hold one chance. */
function weightedRows(d: DrawStats, rows: { points: number; applicants: number }[]) {
  if (d.weightFormula !== 'one-plus-squared' || d.applicants === undefined) return rows;
  const rest = d.applicants - rows.reduce((s, r) => s + r.applicants, 0);
  return rest > 0 ? [...rows, { points: -1, applicants: rest }] : rows;
}
/** Bonus draw random round: one draw number for the application plus one per point, lowest counts (Utah R657-62-8(5)). */
const linWeight = (p: number) => p + 1;

/**
 * Weighted draw without replacement, via the standard approximation P(drawn | weight w) = 1 − e^(−λw),
 * with λ chosen so the expected number drawn equals the tags. Infinity = everyone draws.
 */
function solveLambda(rows: { points: number; applicants: number }[], tags: number, weight: (p: number) => number): number {
  const total = rows.reduce((s, r) => s + r.applicants, 0);
  if (tags >= total) return Infinity;
  if (tags <= 0) return 0;
  const expected = (lam: number) => rows.reduce((s, r) => s + r.applicants * (1 - Math.exp(-lam * weight(r.points))), 0);
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 200 && expected(hi) < tags; i++) hi *= 2;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (expected(mid) < tags) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
const oddsAt = (lam: number, w: number) => (lam === Infinity ? 1 : clamp01(1 - Math.exp(-lam * w)));

// λ depends only on the drawing, not on the level asked about: solve once per DrawStats object.
const lambdaCache = new WeakMap<DrawStats, number>();
function cachedLambda(d: DrawStats, solve: () => number): number {
  let lam = lambdaCache.get(d);
  if (lam === undefined) lambdaCache.set(d, (lam = solve()));
  return lam;
}

/**
 * Ordered preference pools (DrawStats.tiers): each tier's λ, solved over the applicants still eligible after earlier tiers.
 * A level's odds = 1 − Π over the tiers it enters of (1 − tier odds).
 */
type Tier = { minPoints: number; maxPoints: number; lam: number };
const tierCache = new WeakMap<DrawStats, Tier[]>();
function tierLambdas(d: DrawStats, rows: { points: number; applicants: number }[], w: (p: number) => number): Tier[] {
  let out = tierCache.get(d);
  if (out) return out;
  out = [];
  const tags = d.tags!;
  const carry = d.tierCarry !== false;
  const left = new Map(rows.map((r) => [r.points, r.applicants]));
  let issued = 0;
  let pending = 0; // offered to earlier tiers but not taken
  let prevMin = Infinity;
  for (const t of d.tiers!) {
    const budget = Math.max(0, Math.min(tags - issued, t.share === undefined ? tags - issued : t.share * tags + pending));
    const maxPoints = carry ? Infinity : prevMin;
    const elig = rows
      .filter((r) => r.points >= t.minPoints && r.points < maxPoints)
      .map((r) => ({ points: r.points, applicants: left.get(r.points) ?? 0 }))
      .filter((r) => r.applicants > 0);
    const lam = solveLambda(elig, budget, w);
    let got = 0;
    for (const r of elig) {
      const q = oddsAt(lam, w(r.points));
      got += r.applicants * q;
      left.set(r.points, r.applicants * (1 - q));
    }
    issued += got;
    pending = budget - got;
    out.push({ minPoints: t.minPoints, maxPoints, lam });
    prevMin = Math.min(prevMin, t.minPoints);
  }
  tierCache.set(d, out);
  return out;
}

/** Per-level outcome of one drawing: points-round fraction and overall odds. Same rules as estimateDrawOdds. */
function outcome(d: DrawStats, p: number): { pref: number; odds: number } | undefined {
  if (!usable(d)) return undefined;
  const rows = rowsOf(d);
  if (d.weighting === 'squared-points') {
    const w = weightOf(d);
    if (d.tiers?.length) {
      let miss = 1;
      for (const t of tierLambdas(d, rows, w)) if (p >= t.minPoints && p < t.maxPoints) miss *= 1 - oddsAt(t.lam, w(p));
      return { pref: 0, odds: clamp01(1 - miss) };
    }
    return { pref: 0, odds: oddsAt(cachedLambda(d, () => solveLambda(weightedRows(d, rows), d.tags!, w)), w(p)) };
  }
  if (d.weighting === 'points') return undefined; // formula unknown: no per-level model
  const total = rows.reduce((s, r) => s + r.applicants, 0);
  const pointsTags = d.tags! * (d.preferenceShare ?? 1);
  const randomTags = d.tags! - pointsTags;
  const above = rows.filter((r) => r.points > p).reduce((s, r) => s + r.applicants, 0);
  const atLevel = rows.find((r) => key(r.points) === key(p))?.applicants ?? 0;
  if (d.randomWeight === 'points+1') {
    // Bonus draw (Utah): the points round to the highest levels, then everyone left in a lottery weighted by points + 1.
    const pref = prefFraction(above, atLevel, pointsTags);
    const lam = cachedLambda(d, () => {
      let higher = 0;
      const left = rows.map((r) => {
        const f = prefFraction(higher, r.applicants, pointsTags);
        higher += r.applicants;
        return { points: r.points, applicants: r.applicants * (1 - f) };
      });
      return solveLambda(left, d.tags! - Math.min(pointsTags, total), linWeight);
    });
    return { pref, odds: clamp01(pref + (1 - pref) * oddsAt(lam, linWeight(p))) };
  }
  if (d.order === 'random-first') {
    const rr = Math.min(1, randomTags / total);
    const pref = prefFraction(above * (1 - rr), atLevel * (1 - rr), pointsTags);
    return { pref, odds: clamp01(rr + (1 - rr) * pref) };
  }
  const pref = prefFraction(above, atLevel, pointsTags);
  if (d.randomPool === 'no-points') return { pref, odds: pref }; // point holders never enter the random share
  const remaining = total - Math.min(pointsTags, total);
  const rr = remaining > 0 ? Math.min(1, randomTags / remaining) : 0;
  return { pref, odds: clamp01(pref + (1 - pref) * rr) };
}

/**
 * Montana-style random share among applicants who hold and buy no points (randomPool 'no-points'): their realized rate,
 * or the share's tags over their number. Undefined for other draws.
 */
export function noPointsOdds(d: DrawStats): number | undefined {
  if (d.randomPool !== 'no-points' || d.tags === undefined || d.applicants === undefined) return undefined;
  const rows = rowsOf(d);
  const n = d.applicants - rows.reduce((s, r) => s + r.applicants, 0);
  if (n <= 0) return undefined;
  if (d.drawn !== undefined && rows.every((r) => r.drawn !== undefined)) return clamp01((d.drawn - rows.reduce((s, r) => s + r.drawn!, 0)) / n);
  return clamp01((d.tags * (1 - (d.preferenceShare ?? 1))) / n);
}

/** Chance that a first-choice applicant at `p` points draws, from the applicant distribution alone. */
export function levelOdds(d: DrawStats, p: number): number | undefined {
  return outcome(d, p)?.odds;
}

/**
 * Odds at point level `p` in one drawing: the official points-round rate at that level when published
 * (points-first draws), then the random round over everyone left; otherwise modeled from the applicant distribution.
 */
export function rateAt(d: DrawStats, p: number): number | undefined {
  const rows = rowsOf(d);
  const total = d.applicants ?? rows.reduce((s, r) => s + r.applicants, 0);
  if (!usable(d) || total <= 0) return undefined;
  const level = rows.find((r) => r.points === p);
  // Bonus draw: replay both rounds from the applicant counts. A level's realized count (e.g. 0 of 30 drawn at 0 points
  // with 8 random permits) is one roll of the dice, not the chance; the model matches DWR's 2026 results within ~1.4 points.
  if (d.randomWeight) return levelOdds(d, p);
  if (d.order !== 'random-first' && !d.weighting && level?.drawn !== undefined) {
    const pointsTags = d.tags! * (d.preferenceShare ?? 1);
    const remaining = total - Math.min(pointsTags, total);
    const rr = d.randomPool === 'no-points' ? 0 : remaining > 0 ? Math.min(1, (d.tags! - pointsTags) / remaining) : 0;
    const pref = level.drawn / level.applicants;
    return clamp01(pref + (1 - pref) * rr);
  }
  return levelOdds(d, p);
}

/**
 * Odds from an official drawn-per-level table without tag counts (Georgia publishes only its cutoff level, the
 * "Random Draw Point"): nobody below the published cutoff drew, everyone above the top published level did.
 */
export function publishedLevelRate(d: DrawStats, p: number): number | undefined {
  const rows = rowsOf(d).reverse();
  if (rows.length === 0 || !rows.every((r) => r.drawn !== undefined)) return undefined;
  if (d.minPointsDrawn !== undefined && p < d.minPointsDrawn) return 0;
  if (p > rows[rows.length - 1].points) return 1;
  let row = rows[0];
  for (const r of rows) if (r.points <= p) row = r;
  return clamp01(row.drawn! / row.applicants);
}

/** Lowest point level that receives any points-round tag (CDFW-style "minimum points drawn"). */
export function cutoffPoints(d: DrawStats): number | undefined {
  if (!usable(d)) return undefined;
  let low: number | undefined;
  for (const r of rowsOf(d)) if ((outcome(d, r.points)?.pref ?? 0) > 0) low = r.points;
  return low;
}

/** Unsuccessful applicants of `d`, shifted up one point (before applying retention). */
function carried(d: DrawStats): Map<number, number> {
  const m = new Map<number, number>();
  for (const r of rowsOf(d)) {
    const left = r.applicants * (1 - (levelOdds(d, r.points) ?? 0));
    if (left > 0) m.set(key(r.points + 1), (m.get(key(r.points + 1)) ?? 0) + left);
  }
  return m;
}

/** Fit retention from one or more hunts' year series (each oldest → newest). */
export function fitCreepPooled(seriesList: DrawStats[][]): { retention: number; pairs: number } | undefined {
  let actual = 0;
  let pred = 0;
  let pairs = 0;
  for (const series of seriesList) {
    const ys = [...series].sort((a, b) => a.year - b.year);
    for (let i = 1; i < ys.length; i++) {
      const a = ys[i - 1];
      const b = ys[i];
      if (b.year !== a.year + 1 || !usable(a) || !usable(b)) continue;
      const c = [...carried(a).values()].reduce((s, v) => s + v, 0);
      if (c <= 0) continue;
      pred += c;
      actual += rowsOf(b)
        .filter((r) => r.points > 0)
        .reduce((s, r) => s + r.applicants, 0);
      pairs++;
    }
  }
  if (pairs === 0 || pred <= 0) return undefined;
  return { retention: Math.max(0.2, Math.min(2, actual / pred)), pairs };
}

const levelZero = (d: DrawStats) => rowsOf(d).find((r) => r.points === 0)?.applicants ?? 0;

/** Fit a hunt's own model from its history + current year (oldest → newest). */
export function fitCreep(series: DrawStats[]): CreepModel | undefined {
  const fit = fitCreepPooled([series]);
  if (!fit) return undefined;
  const ys = [...series].sort((a, b) => a.year - b.year).filter(usable).slice(1).slice(-3);
  const newEntrants = ys.reduce((s, d) => s + levelZero(d), 0) / Math.max(1, ys.length);
  return { ...fit, newEntrants, basis: 'fitted' };
}

/** Model borrowed from similar hunts (same species/point pool) when a hunt has no history of its own. */
export function pooledModel(current: DrawStats, others: DrawStats[][]): CreepModel | undefined {
  const fit = fitCreepPooled(others);
  if (!fit) return undefined;
  return { ...fit, newEntrants: levelZero(current), basis: 'pooled' };
}

/** Next year's projected applicant distribution (same tags and rules). */
export function projectNext(d: DrawStats, m: CreepModel): DrawStats {
  if (m.basis === 'static') return { ...d, year: d.year + 1 };
  const rows = [...carried(d)].map(([points, n]) => ({ points, applicants: n * m.retention }));
  rows.push({ points: 0, applicants: m.newEntrants });
  const byPoints = rows.filter((r) => r.applicants > 0).sort((a, b) => b.points - a.points);
  return {
    year: d.year + 1,
    tags: d.tags,
    preferenceShare: d.preferenceShare,
    order: d.order,
    randomWeight: d.randomWeight,
    pool: d.pool,
    weighting: d.weighting,
    weightFormula: d.weightFormula,
    tiers: d.tiers,
    tierCarry: d.tierCarry,
    randomPool: d.randomPool,
    byPoints,
    applicants: byPoints.reduce((s, r) => s + r.applicants, 0),
  };
}

export interface YearProjection {
  year: number;
  points: number; // your points that year if you haven't drawn yet
  odds: number; // chance of drawing that year
  cumulative: number; // chance of having drawn by the end of that year
  cutoff?: number; // projected minimum points drawn in the points round
}

/** Years ahead for someone holding `points` now, assuming they apply every year until drawn. */
export function projectYears(current: DrawStats, m: CreepModel, points: number, years = 10): YearProjection[] {
  const out: YearProjection[] = [];
  let d = current;
  let miss = 1;
  for (let k = 0; k < years; k++) {
    d = projectNext(d, m);
    const p = points + k;
    const odds = levelOdds(d, p) ?? 0;
    miss *= 1 - odds;
    out.push({ year: d.year, points: p, odds, cumulative: 1 - miss, cutoff: cutoffPoints(d) });
  }
  return out;
}

/** Cutoff as drawn in the history line: the agency's minimum points drawn, else computed from the distribution. */
export const observedCutoff = (d: DrawStats) => d.minPointsDrawn ?? cutoffPoints(d);

/**
 * Drift projection (used where the applicant-flow model backtests badly, e.g. Oregon): the whole
 * points → odds curve moves up each year by a projected yearly change of the points cutoff.
 * - `pool`: the point pool's mean yearly cutoff change (every hunt, same residency).
 * - `own+level`: the hunt's own mean change, shrunk toward the pool's change at similar cutoffs
 *   (previous-year cutoff within ±LEVEL_BAND; whole pool if too few). Competitive hunts creep, most don't.
 */
export interface DriftModel {
  perYear: number;
  method: 'pool' | 'own+level';
  ownPairs: number; // the hunt's own consecutive-year pairs used
  poolPairs: number; // pool pairs behind the prior
  hunts: number; // pool hunts with at least one pair
}

const SHRINK_PAIRS = 4;
const LEVEL_BAND = 2;
const MIN_LEVEL_PAIRS = 5;
const MIN_POOL_PAIRS = 10;

/** (previous cutoff, change) for consecutive years of one series. */
function cutoffSteps(series: DrawStats[]): [number, number][] {
  const ys = [...series].sort((a, b) => a.year - b.year);
  const out: [number, number][] = [];
  for (let i = 1; i < ys.length; i++) {
    if (ys[i].year !== ys[i - 1].year + 1) continue;
    const a = observedCutoff(ys[i - 1]);
    const b = observedCutoff(ys[i]);
    if (a !== undefined && b !== undefined) out.push([a, b - a]);
  }
  return out;
}
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

/** Fit drift for `own` (oldest → newest, ending with the current drawing) from its pool's series (which may include it). */
export function fitDrift(own: DrawStats[], pool: DrawStats[][], method: DriftModel['method']): DriftModel | undefined {
  const steps = pool.map(cutoffSteps);
  const all = steps.flat();
  if (all.length < MIN_POOL_PAIRS) return undefined;
  const hunts = steps.filter((x) => x.length > 0).length;
  const poolMean = mean(all.map(([, d]) => d));
  if (method === 'pool') return { perYear: poolMean, method, ownPairs: 0, poolPairs: all.length, hunts };
  const last = [...own].sort((a, b) => a.year - b.year).at(-1);
  const c = last && observedCutoff(last);
  if (c === undefined) return undefined;
  const near = all.filter(([p]) => Math.abs(p - c) <= LEVEL_BAND).map(([, d]) => d);
  const prior = near.length >= MIN_LEVEL_PAIRS ? mean(near) : poolMean;
  const mine = cutoffSteps(own).map(([, d]) => d);
  const perYear = (mine.reduce((s, d) => s + d, 0) + SHRINK_PAIRS * prior) / (mine.length + SHRINK_PAIRS);
  return { perYear, method, ownPairs: mine.length, poolPairs: near.length >= MIN_LEVEL_PAIRS ? near.length : all.length, hunts };
}

/** Odds at a fractional level: linear between the neighbouring whole levels (below 0 = the 0-point odds). */
function rateBetween(d: DrawStats, q: number): number {
  const x = Math.max(0, q);
  const lo = Math.floor(x);
  const t = x - lo;
  const at = (q: number) => rateAt(d, q) ?? (d.tags === undefined ? publishedLevelRate(d, q) : undefined);
  const a = at(lo) ?? 0;
  return t === 0 ? a : a * (1 - t) + (at(lo + 1) ?? a) * t;
}

// 5-point Gauss–Hermite rule for a standard normal (nodes, weights).
const GH5: [number, number][] = [
  [-2.856970013872806, 0.011257411327720691],
  [-1.355626179974266, 0.2220759220056126],
  [0, 0.5333333333333333],
  [1.355626179974266, 0.2220759220056126],
  [2.856970013872806, 0.011257411327720691],
];

/**
 * Years ahead under drift for someone holding `points` now who applies every year until drawn.
 * With `err(k)` (backtest mean absolute error of the cutoff k years ahead), odds are averaged over that uncertainty:
 * the projection error is one normal shift per scenario (σ = MAE·√(π/2)), so a scenario where the cutoff runs
 * high stays high in every year and cumulative odds stay consistent.
 */
export function projectYearsDrift(current: DrawStats, m: DriftModel, points: number, years = 10, err?: (k: number) => number): YearProjection[] {
  const c0 = observedCutoff(current);
  const scenarios = err ? GH5 : ([[0, 1]] as [number, number][]);
  const out: YearProjection[] = [];
  const miss = scenarios.map(() => 1);
  for (let k = 1; k <= years; k++) {
    const p = points + k - 1;
    const shift = k * m.perYear;
    const sigma = err ? err(k) * Math.sqrt(Math.PI / 2) : 0;
    let odds = 0;
    let cumulative = 0;
    scenarios.forEach(([z, w], i) => {
      const o = rateBetween(current, p - shift - z * sigma);
      miss[i] *= 1 - o;
      odds += w * o;
      cumulative += w * (1 - miss[i]);
    });
    out.push({ year: current.year + k, points: p, odds, cumulative, cutoff: c0 === undefined ? undefined : Math.max(0, c0 + shift) });
  }
  return out;
}
