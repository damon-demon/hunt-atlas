import { describe, expect, it } from 'vitest';
import type { Hunt } from '../types';
import { estimateDrawOdds, scoreHunts, pointKey } from './scoring';

const base: Hunt = {
  id: 'h',
  state: 'CA',
  speciesIds: ['mule-deer'],
  zoneLayer: 'deer',
  zoneIds: ['X9a'],
  name: 'X9a',
  weapon: 'general',
  access: 'draw',
  sources: [],
  verifiedAt: '2026-12-10',
};

const withRows: Hunt = {
  ...base,
  draw: {
    year: 2026,
    byPoints: [
      { points: 0, applicants: 1000, drawn: 10 },
      { points: 5, applicants: 200, drawn: 20 },
      { points: 10, applicants: 50, drawn: 50 },
    ],
  },
};

describe('estimateDrawOdds', () => {
  it('returns 1 for over-the-counter hunts', () => {
    expect(estimateDrawOdds({ ...base, access: 'otc' }, 0)).toBe(1);
    expect(estimateDrawOdds({ ...base, access: 'otc-quota' }, 0)).toBe(1);
  });
  it('returns undefined for auction/raffle and landowner tags', () => {
    expect(estimateDrawOdds({ ...base, access: 'auction-raffle' }, 0)).toBeUndefined();
    expect(estimateDrawOdds({ ...base, access: 'landowner' }, 0)).toBeUndefined();
  });
  it('returns undefined when there are no draw stats', () => {
    expect(estimateDrawOdds(base, 3)).toBeUndefined();
  });
  it('uses the exact point row', () => {
    expect(estimateDrawOdds(withRows, 5)).toBeCloseTo(0.1);
  });
  it('uses the nearest lower row for missing levels', () => {
    expect(estimateDrawOdds(withRows, 7)).toBeCloseTo(0.1);
  });
  it('returns 1 above the highest row', () => {
    expect(estimateDrawOdds(withRows, 12)).toBe(1);
  });
  it('treats undefined points as 0', () => {
    expect(estimateDrawOdds(withRows, undefined)).toBeCloseTo(0.01);
  });
  it('falls back to tags/applicants with random share when no rows', () => {
    const h: Hunt = { ...base, draw: { year: 2026, tags: 100, applicants: 1000, minPointsDrawn: 8, preferenceShare: 0.9 } };
    expect(estimateDrawOdds(h, 9)).toBe(1);
    expect(estimateDrawOdds(h, 2)).toBeCloseTo(0.01);
  });
  it('clamps ratio to 1', () => {
    const h: Hunt = { ...base, draw: { year: 2026, tags: 500, applicants: 100 } };
    expect(estimateDrawOdds(h, 0)).toBe(1);
  });
});

describe('scoreHunts', () => {
  const a: Hunt = { ...withRows, id: 'a', harvest: { year: 2025, successRate: 0.5 }, quality: { score: 5, basisZh: '' } };
  const b: Hunt = { ...withRows, id: 'b', harvest: { year: 2025, successRate: 0.25 }, quality: { score: 1, basisZh: '' } };
  const c: Hunt = { ...base, id: 'c' };

  it('normalizes success to the best hunt and weights metrics', () => {
    const [sa, sb] = scoreHunts([a, b], () => 12, { odds: 1, success: 1, quality: 1 });
    expect(sa.metrics.success).toBe(1);
    expect(sb.metrics.success).toBe(0.5);
    expect(sa.score).toBeCloseTo(100);
    expect(sb.score).toBeCloseTo(((1 + 0.5 + 0.2) / 3) * 100);
  });
  it('skips missing metrics and reports them', () => {
    const [, , sc] = scoreHunts([a, b, c], () => 0, { odds: 40, success: 35, quality: 25 });
    expect(sc.score).toBeUndefined();
    expect(sc.missing).toEqual(['odds', 'success', 'quality']);
  });
  it('ignores zero-weight metrics', () => {
    const [sa] = scoreHunts([a], () => 0, { odds: 0, success: 1, quality: 0 });
    expect(sa.score).toBeCloseTo(100);
  });
});

describe('pointKey', () => {
  it('groups by state and zone layer', () => {
    expect(pointKey(base)).toBe('CA:deer');
    expect(pointKey({ ...base, zoneLayer: undefined, speciesIds: ['elk'] })).toBe('CA:elk');
  });
});

describe('estimateDrawOdds from applicant distribution', () => {
  // 10 tags, 80% by points (8), 2 random. Applicants: 0 pts x 100, 3 pts x 10, 5 pts x 4.
  const dist = [
    { points: 0, applicants: 100 },
    { points: 3, applicants: 10 },
    { points: 5, applicants: 4 },
  ];
  const mk = (order: 'points-first' | 'random-first'): Hunt => ({
    ...base,
    draw: { year: 2026, tags: 10, applicants: 114, preferenceShare: 0.8, order, byPoints: dist },
  });

  it('points-first: top levels drawn by points, rest get random odds over the remaining pool', () => {
    const h = mk('points-first');
    // 5 pts: 4 applicants <= 8 points tags -> drawn by points
    expect(estimateDrawOdds(h, 5)).toBe(1);
    // 3 pts: 4 above, 10 at level, 4 tags left -> 0.4 by points, then 2 random over 106 remaining
    expect(estimateDrawOdds(h, 3)).toBeCloseTo(0.4 + 0.6 * (2 / 106));
    // 0 pts: only the random round
    expect(estimateDrawOdds(h, 0)).toBeCloseTo(2 / 106);
  });

  it('points-first uses simulated drawn counts when present', () => {
    const h: Hunt = { ...mk('points-first') };
    h.draw = { ...h.draw!, byPoints: [{ points: 0, applicants: 100, drawn: 0 }, { points: 3, applicants: 10, drawn: 5 }, { points: 5, applicants: 4, drawn: 4 }] };
    expect(estimateDrawOdds(h, 3)).toBeCloseTo(0.5 + 0.5 * (2 / 106));
  });

  it('random-first: everyone gets random odds, then points among the remaining', () => {
    const h = mk('random-first');
    const rr = 2 / 114;
    // 3 pts: remaining above = 4*(1-rr), at level = 10*(1-rr); 8 points tags
    const remAbove = 4 * (1 - rr);
    const remEq = 10 * (1 - rr);
    expect(estimateDrawOdds(h, 3)).toBeCloseTo(rr + (1 - rr) * ((8 - remAbove) / remEq));
    expect(estimateDrawOdds(h, 0)).toBeCloseTo(rr);
    expect(estimateDrawOdds(h, 9)).toBe(1);
  });
});
