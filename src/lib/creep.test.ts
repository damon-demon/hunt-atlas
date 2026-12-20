import { describe, expect, it } from 'vitest';
import type { DrawStats } from '../types';
import { cutoffPoints, fitCreep, fitDrift, levelOdds, projectNext, projectYears, projectYearsDrift, publishedLevelRate, rateAt } from './creep';

const stats = (year: number, rows: [number, number][], tags: number, extra: Partial<DrawStats> = {}): DrawStats => ({
  year,
  tags,
  preferenceShare: 0.9,
  order: 'points-first',
  byPoints: rows.map(([points, applicants]) => ({ points, applicants })),
  applicants: rows.reduce((s, [, a]) => s + a, 0),
  ...extra,
});

describe('levelOdds', () => {
  it('gives the top level its points-round tags and everyone a share of the random round', () => {
    // 10 tags: 9 by points, 1 random. 5 at 3 pts, 20 at 2, 75 at 0.
    const d = stats(2025, [[3, 5], [2, 20], [0, 75]], 10);
    expect(levelOdds(d, 3)).toBe(1);
    const rr = 1 / (100 - 9);
    expect(levelOdds(d, 2)).toBeCloseTo(4 / 20 + (1 - 4 / 20) * rr, 6);
    expect(levelOdds(d, 0)).toBeCloseTo(rr, 6);
  });
  it('treats an empty level above the cutoff as a sure draw (you would be the only one there)', () => {
    const d = stats(2025, [[3, 5], [0, 75]], 10);
    expect(levelOdds(d, 7)).toBe(1);
    expect(levelOdds(stats(2025, [[9, 50], [0, 75]], 10), 4)).toBeLessThan(0.05);
  });
  it('handles random-first draws', () => {
    const d = stats(2025, [[5, 10], [0, 90]], 4, { preferenceShare: 0.75, order: 'random-first' });
    const rr = 1 / 100;
    expect(levelOdds(d, 5)).toBeCloseTo(rr + (1 - rr) * (3 / (10 * (1 - rr))), 6);
  });
});

describe('cutoffPoints', () => {
  it('is the lowest level that gets any points-round tag', () => {
    expect(cutoffPoints(stats(2025, [[3, 5], [2, 20], [0, 75]], 10))).toBe(2);
    expect(cutoffPoints(stats(2025, [[3, 5], [2, 4], [1, 30]], 20))).toBe(1);
  });
});

describe('projectNext', () => {
  it('moves unsuccessful applicants up one point, scaled by retention, and adds new entrants at 0', () => {
    const d = stats(2025, [[3, 5], [2, 20], [0, 75]], 10);
    const n = projectNext(d, { retention: 1, newEntrants: 50, basis: 'fitted', pairs: 1 });
    const at = (p: number) => n.byPoints!.find((r) => r.points === p)?.applicants ?? 0;
    expect(n.year).toBe(2026);
    expect(at(4)).toBeCloseTo(0, 6); // all 3-pointers drew
    expect(at(3)).toBeCloseTo(20 * (1 - levelOdds(d, 2)!), 6);
    expect(at(1)).toBeCloseTo(75 * (1 - levelOdds(d, 0)!), 6);
    expect(at(0)).toBe(50);
  });
});

describe('fitCreep', () => {
  it('recovers the carry-over rate and new entrants from consistent history', () => {
    const truth = { retention: 0.8, newEntrants: 120, basis: 'fitted' as const, pairs: 0 };
    const y1 = stats(2022, [[4, 10], [3, 30], [2, 60], [1, 90], [0, 150]], 25);
    const y2 = projectNext(y1, truth);
    const y3 = projectNext(y2, truth);
    const m = fitCreep([y1, y2, y3])!;
    expect(m.retention).toBeCloseTo(0.8, 3);
    expect(m.newEntrants).toBeCloseTo(120, 3);
    expect(m.pairs).toBe(2);
  });
  it('returns undefined without at least two usable years', () => {
    expect(fitCreep([stats(2025, [[0, 10]], 5)])).toBeUndefined();
  });
});

describe('projectYears', () => {
  const hist = [stats(2024, [[6, 20], [5, 40], [4, 60], [3, 80], [2, 100], [1, 120], [0, 300]], 30)];
  const model = { retention: 0.95, newEntrants: 300, basis: 'fitted' as const, pairs: 1 };
  it('accumulates odds year over year, adding a point each year you miss', () => {
    const rows = projectYears(hist[0], model, 2, 6);
    expect(rows.map((r) => r.points)).toEqual([2, 3, 4, 5, 6, 7]);
    for (let i = 1; i < rows.length; i++) expect(rows[i].cumulative).toBeGreaterThanOrEqual(rows[i - 1].cumulative);
    expect(rows[0].year).toBe(2025);
  });
  it('flags hunts where the cutoff rises as fast as you gain points', () => {
    const tight = stats(2024, [[10, 50], [9, 50], [8, 50], [7, 50], [6, 50], [5, 50], [4, 50], [3, 50], [2, 50], [1, 50], [0, 50]], 10);
    const rows = projectYears(tight, { retention: 1, newEntrants: 50, basis: 'fitted', pairs: 1 }, 0, 8);
    expect(rows.every((r) => r.cutoff !== undefined && r.points < r.cutoff)).toBe(true);
  });
});

describe('drift projection (Oregon)', () => {
  // Points-first, official drawn per level: 4+ pts all drawn, 3 pts half, below none; 10 tags, 75% points round.
  const cur: DrawStats = {
    year: 2026,
    tags: 10,
    preferenceShare: 0.75,
    order: 'points-first',
    minPointsDrawn: 3,
    byPoints: [
      { points: 4, applicants: 5, drawn: 5 },
      { points: 3, applicants: 6, drawn: 3 },
      { points: 1, applicants: 20, drawn: 0 },
      { points: 0, applicants: 40, drawn: 0 },
    ],
  };
  const yr = (year: number, cutoff: number): DrawStats => ({ year, minPointsDrawn: cutoff });

  it('pool drift: mean yearly change over consecutive years only, and needs ≥10 pairs', () => {
    const a = [yr(2020, 1), yr(2021, 2), yr(2022, 3), yr(2024, 9)]; // 2022→2024 skipped
    const b = [yr(2021, 4), yr(2022, 4)];
    expect(fitDrift(a, [a, b], 'pool')).toBeUndefined();
    const many = Array.from({ length: 10 }, () => [yr(2024, 2), yr(2025, 3)]);
    expect(fitDrift(a, many, 'pool')).toMatchObject({ perYear: 1, poolPairs: 10, hunts: 10 });
  });

  it('own+level drift shrinks the hunt\'s own change toward the pool at similar cutoffs', () => {
    // Pool: 10 flat hunts near cutoff 1, 6 creeping hunts near cutoff 10 (+1/yr).
    const flat = Array.from({ length: 10 }, () => [yr(2024, 1), yr(2025, 1)]);
    const hot = Array.from({ length: 6 }, () => [yr(2024, 9), yr(2025, 10)]);
    const own = [yr(2023, 9), yr(2024, 9), yr(2025, 9), yr(2026, 9)]; // flat itself, at cutoff 9
    const m = fitDrift(own, [...flat, ...hot, own], 'own+level')!;
    // near cutoff 9: 6 hot steps (+1) + 3 own steps (0) = 9 pairs, mean 6/9; own: 3 pairs of 0 → (0 + 4·6/9)/(3+4)
    expect(m.perYear).toBeCloseTo((4 * 6) / 9 / 7, 6);
    expect(m.ownPairs).toBe(3);
  });

  it('uses the official points-round rate, then the random round', () => {
    // random round: 2.5 tags over 71 − 7.5 = 63.5 left
    const rr = 2.5 / 63.5;
    expect(rateAt(cur, 3)).toBeCloseTo(0.5 + 0.5 * rr, 6);
    expect(rateAt(cur, 0)).toBeCloseTo(rr, 6);
  });

  it('with zero drift repeats this year; with drift the curve moves up each year', () => {
    const flat = projectYearsDrift(cur, { perYear: 0, method: 'pool', ownPairs: 0, poolPairs: 10, hunts: 1 }, 3, 2);
    expect(flat[0]).toMatchObject({ year: 2027, points: 3, cutoff: 3 });
    expect(flat[0].odds).toBeCloseTo(rateAt(cur, 3)!, 6);
    expect(flat[1].odds).toBeCloseTo(rateAt(cur, 4)!, 6); // one more point next year

    const up = projectYearsDrift(cur, { perYear: 1, method: 'pool', ownPairs: 0, poolPairs: 10, hunts: 1 }, 3, 3);
    expect(up.map((r) => r.cutoff)).toEqual([4, 5, 6]);
    for (const r of up) expect(r.odds).toBeCloseTo(rateAt(cur, 2)!, 6); // gains a point, cutoff gains a point
    const half = projectYearsDrift(cur, { perYear: 0.5, method: 'pool', ownPairs: 0, poolPairs: 10, hunts: 1 }, 3, 1);
    expect(half[0].odds).toBeCloseTo((rateAt(cur, 2)! + rateAt(cur, 3)!) / 2, 6);
    expect(up[2].cumulative).toBeCloseTo(1 - (1 - up[0].odds) ** 3, 6);
  });

  it('averages odds over the backtest error: a sure thing gets less sure, a miss near the cutoff gets a chance', () => {
    const m = { perYear: 0, method: 'pool' as const, ownPairs: 0, poolPairs: 10, hunts: 1 };
    const sure = projectYearsDrift(cur, m, 5, 1); // 5 pts > cutoff 3: points round certain
    const fuzzy = projectYearsDrift(cur, m, 5, 1, () => 1.5);
    expect(sure[0].odds).toBe(1);
    expect(fuzzy[0].odds).toBeLessThan(1);
    expect(fuzzy[0].odds).toBeGreaterThan(0.8);
    const near = projectYearsDrift(cur, m, 2, 1, () => 1.5); // 2 pts: random round only without error
    expect(near[0].odds).toBeGreaterThan(rateAt(cur, 2)!);
    const path = projectYearsDrift(cur, m, 2, 4, () => 1.5);
    for (let i = 1; i < path.length; i++) expect(path[i].cumulative).toBeGreaterThanOrEqual(path[i - 1].cumulative);
  });
});

describe('drift on a published cutoff only (Georgia: Random Draw Point row, no tag counts)', () => {
  const ga: DrawStats = { year: 2026, applicants: 177, minPointsDrawn: 1, preferenceShare: 1, byPoints: [{ points: 1, applicants: 54, drawn: 28 }] };
  const m = { perYear: 0, method: 'own+level' as const, ownPairs: 9, poolPairs: 100, hunts: 40 };

  it('reads odds below, at and above the cutoff from the published row', () => {
    expect(publishedLevelRate(ga, 0)).toBe(0);
    expect(publishedLevelRate(ga, 1)).toBeCloseTo(28 / 54, 6);
    expect(publishedLevelRate(ga, 2)).toBe(1);
  });

  it('projects your rising points past a flat cutoff', () => {
    const p = projectYearsDrift(ga, m, 0, 3);
    expect(p.map((r) => r.odds)).toEqual([0, 28 / 54, 1]);
    expect(p[2].cumulative).toBe(1);
  });
});

describe('bonus draw (Utah: half to the highest points, then a lottery weighted by points + 1)', () => {
  const d: DrawStats = {
    year: 2026,
    tags: 10,
    preferenceShare: 0.5,
    order: 'points-first',
    randomWeight: 'points+1',
    byPoints: [
      { points: 20, applicants: 3 },
      { points: 15, applicants: 4 },
      { points: 10, applicants: 10 },
      { points: 0, applicants: 100 },
    ],
  };

  it('fills the points round from the top, then weights the random round', () => {
    expect(levelOdds(d, 20)).toBe(1);
    const at15 = levelOdds(d, 15)!;
    const at10 = levelOdds(d, 10)!;
    const at0 = levelOdds(d, 0)!;
    expect(at15).toBeGreaterThan(0.5); // 2 of 4 in the points round, plus a weighted random chance
    expect(at10).toBeGreaterThan(at0 * 5);
    expect(cutoffPoints(d)).toBe(15);
    // Expected permits across all levels add up to the tags.
    const expected = d.byPoints!.reduce((s, r) => s + r.applicants * levelOdds(d, r.points)!, 0);
    expect(expected).toBeCloseTo(10, 1);
  });

  it('estimates from the rules, not a level realized count', () => {
    const official: DrawStats = { ...d, byPoints: d.byPoints!.map((r) => ({ ...r, drawn: r.points === 0 ? 0 : r.applicants })) };
    expect(rateAt(official, 0)).toBeCloseTo(levelOdds(d, 0)!);
    expect(rateAt(official, 0)).toBeGreaterThan(0);
  });

  it('a one-permit pool (no points round) is a pure weighted lottery', () => {
    const one: DrawStats = { ...d, tags: 1, preferenceShare: 0 };
    expect(cutoffPoints(one)).toBeUndefined();
    const ratio = levelOdds(one, 20)! / levelOdds(one, 0)!; // 21 draw numbers vs 1, a bit under 21 without replacement
    expect(ratio).toBeGreaterThan(19);
    expect(ratio).toBeLessThan(21);
  });

  it('projects forward without losing the rules', () => {
    const m = { retention: 0.9, newEntrants: 100, basis: 'fitted' as const, pairs: 3 };
    const next = projectNext(d, m);
    expect(next.randomWeight).toBe('points+1');
    const ys = projectYears(d, m, 0, 5);
    expect(ys[4].cumulative).toBeGreaterThan(ys[0].odds);
  });
});
