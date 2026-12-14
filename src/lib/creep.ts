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
  basis: 'fitted' | 'pooled';
  pairs: number; // year pairs the fit used
}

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

/**
 * Chance of being drawn in a weighted draw without replacement, via the standard approximation
 * P(drawn | weight w) = 1 − e^(−λw), with λ chosen so the expected number drawn equals the tags.
 */
function weightedOdds(rows: { points: number; applicants: number }[], tags: number, p: number): number {
  const total = rows.reduce((s, r) => s + r.applicants, 0);
  if (tags >= total) return 1;
  if (tags <= 0) return 0;
  const expected = (lam: number) => rows.reduce((s, r) => s + r.applicants * (1 - Math.exp(-lam * sqWeight(r.points))), 0);
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 200 && expected(hi) < tags; i++) hi *= 2;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (expected(mid) < tags) lo = mid;
    else hi = mid;
  }
  return clamp01(1 - Math.exp(-((lo + hi) / 2) * sqWeight(p)));
}

/** Per-level outcome of one drawing: points-round fraction and overall odds. Same rules as estimateDrawOdds. */
function outcome(d: DrawStats, p: number): { pref: number; odds: number } | undefined {
  if (!usable(d)) return undefined;
  const rows = rowsOf(d);
  if (d.weighting === 'squared-points') return { pref: 0, odds: weightedOdds(rows, d.tags!, p) };
  if (d.weighting === 'points') return undefined; // formula unknown: no per-level model
  const total = rows.reduce((s, r) => s + r.applicants, 0);
  const pointsTags = d.tags! * (d.preferenceShare ?? 1);
  const randomTags = d.tags! - pointsTags;
  const above = rows.filter((r) => r.points > p).reduce((s, r) => s + r.applicants, 0);
  const atLevel = rows.find((r) => key(r.points) === key(p))?.applicants ?? 0;
  if (d.order === 'random-first') {
    const rr = Math.min(1, randomTags / total);
    const pref = prefFraction(above * (1 - rr), atLevel * (1 - rr), pointsTags);
    return { pref, odds: clamp01(rr + (1 - rr) * pref) };
  }
  const pref = prefFraction(above, atLevel, pointsTags);
  const remaining = total - Math.min(pointsTags, total);
  const rr = remaining > 0 ? Math.min(1, randomTags / remaining) : 0;
  return { pref, odds: clamp01(pref + (1 - pref) * rr) };
}

/** Chance that a first-choice applicant at `p` points draws, from the applicant distribution alone. */
export function levelOdds(d: DrawStats, p: number): number | undefined {
  return outcome(d, p)?.odds;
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
  const rows = [...carried(d)].map(([points, n]) => ({ points, applicants: n * m.retention }));
  rows.push({ points: 0, applicants: m.newEntrants });
  const byPoints = rows.filter((r) => r.applicants > 0).sort((a, b) => b.points - a.points);
  return {
    year: d.year + 1,
    tags: d.tags,
    preferenceShare: d.preferenceShare,
    order: d.order,
    pool: d.pool,
    weighting: d.weighting,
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
