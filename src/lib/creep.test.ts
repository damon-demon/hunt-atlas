import { describe, expect, it } from 'vitest';
import type { DrawStats } from '../types';
import { cutoffPoints, fitCreep, levelOdds, projectNext, projectYears } from './creep';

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
