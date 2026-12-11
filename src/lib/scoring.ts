import type { Hunt } from '../types';

export interface Weights {
  odds: number;
  success: number;
  quality: number;
}
export type MetricKey = keyof Weights;
export const METRICS: MetricKey[] = ['odds', 'success', 'quality'];
export const DEFAULT_WEIGHTS: Weights = { odds: 40, success: 35, quality: 25 };

/** Points are shared per state + species group (CA deer points cover all deer hunts). */
export function pointKey(hunt: Pick<Hunt, 'state' | 'zoneLayer' | 'speciesIds'>): string {
  return `${hunt.state}:${hunt.zoneLayer ?? hunt.speciesIds[0]}`;
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/** Fraction of the level's applicants reached by `tags` points-round tags, given `above` applicants ahead. */
function prefFraction(above: number, atLevel: number, tags: number): number {
  if (above >= tags) return 0;
  if (above + atLevel <= tags) return 1;
  return (tags - above) / atLevel;
}

/**
 * Estimated chance of drawing this hunt with `points`, based on the last drawing's stats.
 * Assumes applicant pool and quota stay similar to the stats year (points creep is ignored).
 *
 * With a per-level applicant distribution + tags + preference share it replays the drawing:
 * - points-first (e.g. CA deer): points round to the highest levels, then the random round over everyone left.
 * - random-first (e.g. CA elk/pronghorn/sheep): random round over all applicants, then points round.
 */
export function estimateDrawOdds(hunt: Hunt, points: number | undefined): number | undefined {
  if (hunt.access === 'otc' || hunt.access === 'otc-quota') return 1;
  if (hunt.access !== 'draw') return undefined; // auction/raffle, landowner: not something odds describe
  const d = hunt.draw;
  if (!d) return undefined;
  const p = points ?? 0;
  const rows = (d.byPoints ?? []).filter((r) => r.applicants > 0).sort((a, b) => a.points - b.points);
  const total = d.applicants ?? rows.reduce((s, r) => s + r.applicants, 0);

  if (rows.length > 0 && d.tags !== undefined && total > 0) {
    const pointsTags = d.tags * (d.preferenceShare ?? 1);
    const randomTags = d.tags - pointsTags;
    const above = rows.filter((r) => r.points > p).reduce((s, r) => s + r.applicants, 0);
    const level = rows.find((r) => r.points === p);
    const atLevel = level?.applicants ?? 0;

    if (d.order === 'random-first') {
      const rr = Math.min(1, randomTags / total);
      return clamp01(rr + (1 - rr) * prefFraction(above * (1 - rr), atLevel * (1 - rr), pointsTags));
    }
    const pref = level?.drawn !== undefined ? level.drawn / level.applicants : prefFraction(above, atLevel, pointsTags);
    const remaining = total - Math.min(pointsTags, total);
    const rr = remaining > 0 ? Math.min(1, randomTags / remaining) : 0;
    return clamp01(pref + (1 - pref) * rr);
  }

  // Legacy: official drawn-per-level table without tag counts.
  if (rows.length > 0 && rows.every((r) => r.drawn !== undefined)) {
    if (p > rows[rows.length - 1].points) return 1;
    let row = rows[0];
    for (const r of rows) if (r.points <= p) row = r;
    return clamp01(row.drawn! / row.applicants);
  }

  if (d.minPointsDrawn !== undefined && p > d.minPointsDrawn) return 1;
  if (d.tags !== undefined && d.applicants) {
    const randomTags = d.preferenceShare !== undefined ? d.tags * (1 - d.preferenceShare) : d.tags;
    return clamp01(randomTags / d.applicants);
  }
  return undefined;
}

export interface ScoredHunt {
  hunt: Hunt;
  raw: { odds?: number; success?: number; quality?: number };
  metrics: { odds?: number; success?: number; quality?: number }; // normalized 0..1
  score?: number; // 0..100
  missing: MetricKey[];
}

export function scoreHunts(hunts: Hunt[], pointsFor: (h: Hunt) => number | undefined, weights: Weights): ScoredHunt[] {
  const maxSuccess = Math.max(0, ...hunts.map((h) => h.harvest?.successRate ?? 0));
  return hunts.map((hunt) => {
    const raw = {
      odds: estimateDrawOdds(hunt, pointsFor(hunt)),
      success: hunt.harvest?.successRate,
      quality: hunt.quality?.score,
    };
    const metrics = {
      odds: raw.odds,
      success: raw.success !== undefined && maxSuccess > 0 ? raw.success / maxSuccess : undefined,
      quality: raw.quality !== undefined ? raw.quality / 5 : undefined,
    };
    const missing = METRICS.filter((k) => metrics[k] === undefined);
    let sum = 0;
    let wsum = 0;
    for (const k of METRICS) {
      const m = metrics[k];
      if (m === undefined || weights[k] <= 0) continue;
      sum += weights[k] * m;
      wsum += weights[k];
    }
    return { hunt, raw, metrics, missing, score: wsum > 0 ? (100 * sum) / wsum : undefined };
  });
}
