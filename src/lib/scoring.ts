import type { DrawStats, Hunt } from '../types';
import { levelOdds, noPointsOdds, rateAt } from './creep';

export type Residency = 'resident' | 'nonresident';

/** The drawing numbers that apply to an applicant of this residency (undefined: none published for them). */
/** How someone of this residency gets the tag (residents: `access`; nonresidents: `accessNonresident` when set). */
export function accessFor(hunt: Pick<Hunt, 'access' | 'accessNonresident'>, residency: Residency): Hunt['access'] {
  return residency === 'nonresident' ? (hunt.accessNonresident ?? hunt.access) : hunt.access;
}

export function drawFor(hunt: Pick<Hunt, 'draw' | 'drawNonresident'>, residency: Residency): DrawStats | undefined {
  if (residency === 'nonresident') return hunt.drawNonresident ?? (hunt.draw?.pool === 'resident' ? undefined : hunt.draw);
  return hunt.draw?.pool === 'nonresident' ? undefined : hunt.draw;
}

export interface Weights {
  odds: number;
  success: number;
  quality: number;
}
export type MetricKey = keyof Weights;
export const METRICS: MetricKey[] = ['odds', 'success', 'quality'];
export const DEFAULT_WEIGHTS: Weights = { odds: 40, success: 35, quality: 25 };

/** Points are shared per state + point pool (CA deer points cover all deer hunts). Pool = explicit pointPool, else the zone layer, else the species. */
export function pointKey(hunt: Pick<Hunt, 'state' | 'zoneLayer' | 'speciesIds' | 'pointPool'>): string {
  return `${hunt.state}:${hunt.pointPool ?? hunt.zoneLayer ?? hunt.speciesIds[0]}`;
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/** Draws where the points you enter change the estimate (not pure lotteries, not points-weighted draws with no published formula). */
export function pointsMatter(hunt: Hunt): boolean {
  return (
    (hunt.access === 'draw' || hunt.accessNonresident === 'draw') &&
    [hunt.draw, hunt.drawNonresident].some((d) => d && ((d.byPoints?.length ?? 0) > 0 || d.minPointsDrawn !== undefined))
  );
}

/**
 * Estimated chance of drawing this hunt with `points`, based on the last drawing's stats.
 * Assumes applicant pool and quota stay similar to the stats year (points creep is ignored).
 *
 * With a per-level applicant distribution + tags + preference share it replays the drawing:
 * - points-first (e.g. CA deer): points round to the highest levels, then the random round over everyone left.
 * - random-first (e.g. CA elk/pronghorn/sheep): random round over all applicants, then points round.
 */
export function estimateDrawOdds(hunt: Hunt, points: number | undefined, residency: Residency = 'resident'): number | undefined {
  if (hunt.residentOnly && residency === 'nonresident') return 0; // closed to nonresidents
  if (hunt.nonresidentOnly && residency === 'resident') return 0; // closed to residents
  const access = accessFor(hunt, residency);
  if (access === 'otc' || access === 'otc-quota') return 1;
  if (access !== 'draw') return undefined; // auction/raffle, landowner: not something odds describe
  const d = drawFor(hunt, residency);
  if (!d) return undefined;
  const p = points ?? 0;
  const rows = (d.byPoints ?? []).filter((r) => r.applicants > 0).sort((a, b) => a.points - b.points);
  const total = d.applicants ?? rows.reduce((s, r) => s + r.applicants, 0);

  if (d.weighting === 'points') {
    // Weighted by points, formula unknown: last year's official rate at your level when published, else the average.
    const level = rows.find((r) => r.points === p);
    if (level?.drawn !== undefined) return clamp01(level.drawn / level.applicants);
    if (d.drawn !== undefined && total > 0) return clamp01(d.drawn / total);
    return d.tags !== undefined && total > 0 ? clamp01(d.tags / total) : undefined;
  }
  if (d.weighting === 'squared-points') {
    // Weighted lottery: last year's official rate at your level when published, else the model; without levels, the average.
    // A known formula (Montana) uses the model: one level's realized count in a small drawing is one roll of the dice.
    if (d.weightFormula && rows.length > 0 && d.tags !== undefined) return levelOdds(d, p);
    const level = rows.find((r) => r.points === p);
    if (level?.drawn !== undefined) return clamp01(level.drawn / level.applicants);
    if (rows.length > 0 && d.tags !== undefined) return levelOdds(d, p);
    // No levels: the pool's realized first-choice rate (where lower choices also use up tags, e.g. Nevada, tags ÷ applicants overstates it).
    if (d.drawn !== undefined && total > 0) return clamp01(d.drawn / total);
    if (d.tags !== undefined && total > 0) return clamp01(d.tags / total);
    return undefined;
  }

  if (rows.length > 0 && d.tags !== undefined && total > 0) {
    const r = rateAt(d, p);
    // Montana combination licenses: with no points, applying without buying one enters the 25% random share instead.
    const free = p <= 0 ? noPointsOdds(d) : undefined;
    return free !== undefined ? Math.max(free, r ?? 0) : r;
  }

  // Legacy: official drawn-per-level table without tag counts.
  if (rows.length > 0 && rows.every((r) => r.drawn !== undefined)) {
    if (p > rows[rows.length - 1].points) return 1;
    let row = rows[0];
    for (const r of rows) if (r.points <= p) row = r;
    return clamp01(row.drawn! / row.applicants);
  }

  if (d.minPointsDrawn !== undefined && p > d.minPointsDrawn) return 1;
  // Pure preference queue with only the cutoff published (e.g. Wisconsin bobcat, Michigan bear): nobody below it drew,
  // an unpublished share of the cutoff level did.
  if (d.minPointsDrawn !== undefined && d.preferenceShare === 1) return p < d.minPointsDrawn ? 0 : undefined;
  // Pure lottery with an official drawn count: that pool's realized rate. Where residents and nonresidents share one
  // drawing (only a cap on nonresidents, e.g. Idaho), `tags` is the hunt's total and would overstate a pool's odds.
  if (d.preferenceShare === undefined && d.drawn !== undefined && d.applicants) return clamp01(d.drawn / d.applicants);
  // Pure lottery where the agency prints only "1 in N" for the pool (Kentucky elk).
  if (d.preferenceShare === undefined && d.oneIn !== undefined && !d.applicants) return clamp01(1 / d.oneIn);
  if (d.tags !== undefined && d.applicants) {
    const randomTags = d.preferenceShare !== undefined ? d.tags * (1 - d.preferenceShare) : d.tags;
    return clamp01(randomTags / d.applicants);
  }
  return undefined;
}

export interface ScoredHunt {
  hunt: Hunt;
  residency: Residency;
  draw?: DrawStats; // the drawing numbers for this residency (see drawFor)
  raw: { odds?: number; success?: number; perHunter?: number; quality?: number };
  metrics: { odds?: number; success?: number; quality?: number }; // normalized 0..1
  score?: number; // 0..100
  missing: MetricKey[];
}

/** Pseudo-hunters at the list's pooled success rate added to each hunt's sample when ranking success. */
export const SHRINK_K = 10;

export function scoreHunts(
  hunts: Hunt[],
  pointsFor: (h: Hunt) => number | undefined,
  weights: Weights,
  residencyFor: (h: Hunt) => Residency = () => 'resident',
): ScoredHunt[] {
  // Success is relative to the best hunt on the same list; bird areas report birds per hunter instead of a rate.
  // Small samples (a 1-tag hunt at 100%) are shrunk toward the list's pooled rate before ranking: SHRINK_K pseudo-hunters.
  const pooledN = hunts.reduce((s, h) => s + (h.harvest?.successRate !== undefined && h.harvest.hunters ? h.harvest.hunters : 0), 0);
  const pooledRate =
    pooledN > 0 ? hunts.reduce((s, h) => s + (h.harvest?.successRate !== undefined && h.harvest.hunters ? h.harvest.successRate * h.harvest.hunters : 0), 0) / pooledN : undefined;
  const credible = (h: Hunt) => {
    const r = h.harvest?.successRate;
    const n = h.harvest?.hunters;
    if (r === undefined || !n || pooledRate === undefined) return r;
    return (r * n + pooledRate * SHRINK_K) / (n + SHRINK_K);
  };
  const maxSuccess = Math.max(0, ...hunts.map((h) => credible(h) ?? 0));
  const maxPerHunter = Math.max(0, ...hunts.map((h) => h.harvest?.perHunter ?? 0));
  const rows = hunts.map((hunt) => {
    const residency = residencyFor(hunt);
    const draw = drawFor(hunt, residency);
    const raw = {
      odds: estimateDrawOdds(hunt, pointsFor(hunt), residency),
      success: hunt.harvest?.successRate,
      perHunter: hunt.harvest?.successRate === undefined ? hunt.harvest?.perHunter : undefined,
      quality: hunt.quality?.score,
    };
    const metrics = {
      odds: raw.odds,
      success:
        raw.success !== undefined
          ? maxSuccess > 0 ? credible(hunt)! / maxSuccess : undefined
          : raw.perHunter !== undefined && maxPerHunter > 0 ? raw.perHunter / maxPerHunter : undefined,
      quality: raw.quality !== undefined ? raw.quality / 5 : undefined,
    };
    const missing = METRICS.filter((k) => metrics[k] === undefined);
    return { hunt, residency, draw, raw, metrics, missing };
  });
  // A metric a hunt lacks counts as this list's median for ranking, so hunts with less data can't outrank complete ones.
  const fill = Object.fromEntries(METRICS.map((k) => [k, median(rows.map((r) => r.metrics[k]).filter((v): v is number => v !== undefined))])) as Record<
    MetricKey,
    number | undefined
  >;
  return rows.map((r) => {
    // Odds alone say nothing about how good a hunt is (OTC odds are always 1; a 100% draw can be an empty unit): no score.
    if (r.metrics.success === undefined && r.metrics.quality === undefined) return { ...r, score: undefined };
    let sum = 0;
    let wsum = 0;
    for (const k of METRICS) {
      const m = r.metrics[k] ?? fill[k];
      if (m === undefined || weights[k] <= 0) continue;
      sum += weights[k] * m;
      wsum += weights[k];
    }
    return { ...r, score: wsum > 0 ? (100 * sum) / wsum : undefined };
  });
}

function median(xs: number[]): number | undefined {
  if (xs.length === 0) return undefined;
  const v = [...xs].sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
