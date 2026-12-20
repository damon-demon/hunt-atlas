import { describe, expect, it } from 'vitest';
import type { Hunt } from '../types';
import { DEFAULT_WEIGHTS, drawFor, estimateDrawOdds, scoreHunts, pointKey } from './scoring';
import { levelOdds, projectYears, staticModel } from './creep';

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
  it('leaves the cutoff level unknown in a pure preference queue', () => {
    const h: Hunt = { ...base, draw: { year: 2026, tags: 100, applicants: 300, minPointsDrawn: 2, preferenceShare: 1 } };
    expect(estimateDrawOdds(h, 3)).toBe(1);
    expect(estimateDrawOdds(h, 2)).toBeUndefined();
    expect(estimateDrawOdds(h, 1)).toBe(0);
  });
  it('reads a published cutoff without applicant counts', () => {
    const h: Hunt = { ...base, draw: { year: 2026, tags: 8, minPointsDrawn: 6, preferenceShare: 1 } };
    expect(estimateDrawOdds(h, 7)).toBe(1);
    expect(estimateDrawOdds(h, 6)).toBeUndefined();
    expect(estimateDrawOdds(h, 5)).toBe(0);
  });
  it('reads a published cutoff level with its own drawn share', () => {
    // Georgia: Random Draw Point 2 (54 first-choice applicants wagered 2, 28 drawn); 3+ assured.
    const h: Hunt = { ...base, draw: { year: 2026, applicants: 177, minPointsDrawn: 2, preferenceShare: 1, byPoints: [{ points: 2, applicants: 54, drawn: 28 }] } };
    expect(estimateDrawOdds(h, 3)).toBe(1);
    expect(estimateDrawOdds(h, 2)).toBeCloseTo(28 / 54);
    expect(estimateDrawOdds(h, 1)).toBe(0);
  });
  it('uses published 1-in-N odds per pool when no counts are published', () => {
    const h: Hunt = {
      ...base,
      draw: { year: 2025, tags: 140, oneIn: 159, pool: 'resident' },
      drawNonresident: { year: 2025, oneIn: 1487, pool: 'nonresident' },
    };
    expect(estimateDrawOdds(h, 0, 'resident')).toBeCloseTo(1 / 159);
    expect(estimateDrawOdds(h, 0, 'nonresident')).toBeCloseTo(1 / 1487);
    // Real counts win over the ratio.
    expect(estimateDrawOdds({ ...h, draw: { year: 2025, applicants: 200, drawn: 2, oneIn: 159 } }, 0)).toBeCloseTo(0.01);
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

describe('residency', () => {
  const split: Hunt = {
    ...base,
    state: 'OR',
    pointPool: 'deer',
    draw: { year: 2026, pool: 'resident', tags: 95, applicants: 950 },
    drawNonresident: { year: 2026, pool: 'nonresident', tags: 5, applicants: 500 },
  };
  it('picks the numbers for the applicant’s residency', () => {
    expect(drawFor(split, 'resident')?.tags).toBe(95);
    expect(drawFor(split, 'nonresident')?.tags).toBe(5);
    expect(estimateDrawOdds(split, 0, 'resident')).toBeCloseTo(0.1);
    expect(estimateDrawOdds(split, 0, 'nonresident')).toBeCloseTo(0.01);
  });
  it('shared pool applies to both; resident-only numbers don’t apply to nonresidents', () => {
    const shared: Hunt = { ...base, draw: { year: 2026, tags: 10, applicants: 100 } };
    expect(drawFor(shared, 'nonresident')).toBe(shared.draw);
    const residentOnly: Hunt = { ...base, draw: { year: 2026, pool: 'resident', tags: 10, applicants: 100 } };
    expect(drawFor(residentOnly, 'nonresident')).toBeUndefined();
    expect(estimateDrawOdds(residentOnly, 0, 'nonresident')).toBeUndefined();
  });
  it('point pools separate species that share a zone layer', () => {
    expect(pointKey({ ...split, zoneLayer: 'units' })).toBe('OR:deer');
    expect(pointKey({ ...split, zoneLayer: 'units', pointPool: 'elk' })).toBe('OR:elk');
  });
});

describe('squared-points lottery', () => {
  const rows = [
    { points: 0, applicants: 1000 },
    { points: 3, applicants: 100 },
    { points: 9, applicants: 10 },
  ];
  const h: Hunt = { ...base, state: 'WA', pointPool: 'deer-quality', draw: { year: 2026, tags: 50, weighting: 'squared-points', byPoints: rows } };
  it('more points → better odds, and the expected winners match the tags', () => {
    const o = (p: number) => estimateDrawOdds(h, p)!;
    expect(o(0)).toBeLessThan(o(3));
    expect(o(3)).toBeLessThan(o(9));
    const expected = rows.reduce((s, r) => s + r.applicants * levelOdds(h.draw!, r.points)!, 0);
    expect(expected).toBeCloseTo(50, 3);
  });
  it('weights are (points + 1)²: a 3-point applicant has ~16× the small-odds chance of a 0-point one', () => {
    const thin: Hunt = { ...h, draw: { ...h.draw!, tags: 1, byPoints: [{ points: 0, applicants: 100000 }, { points: 3, applicants: 1 }] } };
    expect(estimateDrawOdds(thin, 3)! / estimateDrawOdds(thin, 0)!).toBeCloseTo(16, 1);
  });
  it('uses the official per-level rate when published, else the average without levels', () => {
    const official: Hunt = { ...h, draw: { ...h.draw!, byPoints: [{ points: 0, applicants: 1000, drawn: 20 }] } };
    expect(estimateDrawOdds(official, 0)).toBeCloseTo(0.02);
    const avg: Hunt = { ...h, draw: { year: 2026, tags: 5, applicants: 100, weighting: 'squared-points' } };
    expect(estimateDrawOdds(avg, 4)).toBeCloseTo(0.05);
  });
  it('everyone draws when tags cover the applicants', () => {
    expect(estimateDrawOdds({ ...h, draw: { ...h.draw!, tags: 5000 } }, 0)).toBe(1);
  });
  it("Montana's 1 + P² (P counts this year's point): 3 held points vs 0 is 17:2, non-buyers weigh 1 and share the tags", () => {
    const mt = (byPoints: { points: number; applicants: number; drawn?: number }[], applicants: number, tags: number): Hunt => ({
      ...h,
      state: 'MT',
      draw: { year: 2026, tags, applicants, weighting: 'squared-points', weightFormula: 'one-plus-squared', byPoints },
    });
    const thin = mt([{ points: 0, applicants: 100000 }, { points: 3, applicants: 1 }], 100001, 1);
    expect(estimateDrawOdds(thin, 3)! / estimateDrawOdds(thin, 0)!).toBeCloseTo(17 / 2, 1);
    // 1,000 listed buyers + 500 who didn't buy a point (weight 1): the buyers' expected winners fall short of the tags.
    const d = mt([{ points: 0, applicants: 900 }, { points: 4, applicants: 100 }], 1500, 60).draw!;
    const buyers = d.byPoints!.reduce((s, r) => s + r.applicants * levelOdds(d, r.points)!, 0);
    expect(buyers).toBeLessThan(60);
    expect(buyers + 500 * levelOdds(d, -1)!).toBeCloseTo(60, 3);
    // A known formula uses the model, not one level's realized count.
    const official = mt([{ points: 0, applicants: 463, drawn: 0 }], 463, 2);
    expect(estimateDrawOdds(official, 0)).toBeGreaterThan(0);
  });
  it("North Dakota's doubled-then-cubed chances (1, 3, 5, 7, 65, 126…): the jump at 4 points, expected winners = tags", () => {
    // 2026 deer gun unit 2B Any Antlered (NDGF): applicants per level 0–7, 159 issued; actual 1.6% at 3 points, 24.4% at 4.
    const apps = [447, 677, 577, 450, 340, 141, 22, 1];
    const draw = {
      year: 2026,
      tags: 159,
      applicants: apps.reduce((s, a) => s + a, 0),
      weighting: 'squared-points' as const,
      weightFormula: 'doubled-then-cubed' as const,
      byPoints: apps.map((applicants, points) => ({ points, applicants })),
    };
    const nd: Hunt = { ...h, state: 'ND', draw };
    const thin: Hunt = { ...nd, draw: { ...draw, tags: 1, byPoints: [{ points: 0, applicants: 100000 }, { points: 2, applicants: 1 }, { points: 4, applicants: 1 }] } };
    expect(estimateDrawOdds(thin, 2)! / estimateDrawOdds(thin, 0)!).toBeCloseTo(5, 1);
    expect(estimateDrawOdds(thin, 4)! / estimateDrawOdds(thin, 0)!).toBeCloseTo(65, 0);
    expect(estimateDrawOdds(nd, 4)! / estimateDrawOdds(nd, 3)!).toBeGreaterThan(5);
    expect(apps.reduce((s, a, p) => s + a * levelOdds(draw, p)!, 0)).toBeCloseTo(159, 3);
  });
  it("South Dakota's tiered pools: 2+ first, then 1+, then 0+; (P + 1)³ inside a tier; fixed shares can strand high points", () => {
    const sd = (byPoints: { points: number; applicants: number }[], tags: number, tiers: { minPoints: number; share?: number }[], tierCarry?: boolean) => ({
      year: 2026,
      tags,
      applicants: byPoints.reduce((s, r) => s + r.applicants, 0),
      weighting: 'squared-points' as const,
      weightFormula: 'cubed' as const,
      tiers,
      tierCarry,
      byPoints,
    });
    const deer = sd([{ points: 0, applicants: 100 }, { points: 1, applicants: 20 }, { points: 2, applicants: 5 }], 10, [{ minPoints: 2 }, { minPoints: 1 }, { minPoints: 0 }]);
    expect(levelOdds(deer, 2)).toBe(1);
    expect(levelOdds(deer, 1)).toBeCloseTo(0.25, 6);
    expect(levelOdds(deer, 0)).toBe(0);
    // Oversubscribed 2+ tier: weight 4³ vs 3³ among the 2+ holders only.
    const hot = sd([{ points: 0, applicants: 1000 }, { points: 2, applicants: 100000 }, { points: 3, applicants: 1 }], 1, [{ minPoints: 2 }, { minPoints: 1 }, { minPoints: 0 }]);
    expect(levelOdds(hot, 3)! / levelOdds(hot, 2)!).toBeCloseTo(64 / 27, 2);
    expect(levelOdds(hot, 0)).toBe(0);
    // Elk-style shares without carry-down: the 0+ tier's share goes to 0-point holders even while 10-point holders miss.
    const elk = sd([{ points: 0, applicants: 50 }, { points: 10, applicants: 50 }], 20, [{ minPoints: 10, share: 0.5 }, { minPoints: 0 }], false);
    expect(levelOdds(elk, 10)).toBeCloseTo(0.2, 6);
    expect(levelOdds(elk, 0)).toBeCloseTo(0.2, 6);
    expect(levelOdds({ ...elk, tierCarry: undefined }, 10)!).toBeGreaterThan(0.3);
  });

  it('static-field forecast: the field stays as this year, only your points rise', () => {
    const d = { year: 2026, tags: 10, applicants: 125, weighting: 'squared-points' as const, weightFormula: 'cubed' as const, tiers: [{ minPoints: 2 }, { minPoints: 1 }, { minPoints: 0 }], byPoints: [{ points: 0, applicants: 100 }, { points: 1, applicants: 20 }, { points: 2, applicants: 5 }] };
    const proj = projectYears(d, staticModel(), 0, 3);
    expect(proj.map((r) => r.year)).toEqual([2027, 2028, 2029]);
    expect(proj.map((r) => r.odds)).toEqual([0, 0.25, 1].map((x, k) => levelOdds(d, k) ?? x));
    expect(proj[2].cumulative).toBe(1);
  });
});

describe('Montana combination licenses: the 25% random share only goes to applicants without points', () => {
  // 2026 Deer Combination (FWP): held 0.2–2 points all drew; held 0 and bought a point: 760 of 3,637; no point and no purchase: ~51%.
  const draw = {
    year: 2026,
    pool: 'nonresident' as const,
    applicants: 13213,
    tags: 8226,
    drawn: 8226,
    preferenceShare: 0.75,
    order: 'points-first' as const,
    randomPool: 'no-points' as const,
    byPoints: [
      { points: 0.2, applicants: 5410, drawn: 5410 },
      { points: 0, applicants: 3637, drawn: 760 },
    ],
  };
  const h: Hunt = { ...base, state: 'MT', pointPool: 'nr-combo', access: 'otc', accessNonresident: 'draw', drawNonresident: draw };
  it('with no points, applying without buying one (the random share) beats the 0-point level', () => {
    expect(estimateDrawOdds(h, 0, 'nonresident')).toBeCloseTo(2056 / 4166, 3);
  });
  it('point holders get the points round only — no random second chance', () => {
    const noFree: Hunt = { ...h, drawNonresident: { ...draw, byPoints: [{ points: 1, applicants: 9000, drawn: 4000 }, { points: 0, applicants: 3000, drawn: 170 }] } };
    expect(estimateDrawOdds(noFree, 1, 'nonresident')).toBeCloseTo(4000 / 9000, 6);
    expect(estimateDrawOdds(h, 1, 'nonresident')).toBe(1);
  });
});

describe('small-sample success', () => {
  const mk = (id: string, hunters: number, harvest: number): Hunt => ({
    ...base,
    id,
    access: 'otc',
    harvest: { year: 2025, hunters, harvest, successRate: harvest / hunters },
  });
  it('a 1-of-1 hunt no longer sets the bar for everyone else', () => {
    const [tiny, big] = scoreHunts([mk('tiny', 1, 1), mk('big', 200, 120)], () => 0, { odds: 0, success: 100, quality: 0 });
    expect(tiny.raw.success).toBe(1); // shown as-is
    expect(big.metrics.success!).toBeGreaterThan(0.9); // was 0.6 when normalized against the 100% hunt
    expect(tiny.metrics.success!).toBeLessThanOrEqual(1);
  });
});

describe('missing metrics', () => {
  it('count as the list median, so a quality-only hunt does not outrank complete ones', () => {
    const full = (id: string, rate: number, q: 1 | 2 | 3 | 4 | 5): Hunt => ({
      ...base,
      id,
      draw: { year: 2026, tags: 50, applicants: 100 },
      harvest: { year: 2025, hunters: 100, harvest: rate * 100, successRate: rate },
      quality: { score: q, basisZh: '' },
    });
    const sparse: Hunt = { ...base, id: 'sparse', quality: { score: 5, basisZh: '' } };
    const s = scoreHunts([full('a', 0.8, 4), full('b', 0.6, 4), full('c', 0.4, 3), sparse], () => 0, DEFAULT_WEIGHTS);
    const by = Object.fromEntries(s.map((x) => [x.hunt.id, x.score!]));
    expect(by.sparse).toBeLessThan(by.a);
    expect(s.find((x) => x.hunt.id === 'sparse')!.missing).toEqual(['odds', 'success']);
  });
});

describe('resident-only hunts', () => {
  it('give nonresidents zero odds, residents normal odds', () => {
    const h = { id: 'ak-x', state: 'AK', speciesIds: ['moose'], zoneIds: ['13A'], name: 'x', weapon: 'general', access: 'otc', residentOnly: true, sources: [], verifiedAt: '2026-12-19' } as Hunt;
    expect(estimateDrawOdds(h, 0, 'nonresident')).toBe(0);
    expect(estimateDrawOdds(h, 0, 'resident')).toBe(1);
  });
});

describe('shared lottery with a nonresident cap', () => {
  it("uses each pool's drawn ÷ applicants, not the hunt's total tags", () => {
    const h = {
      id: 'id-x', state: 'ID', speciesIds: ['elk'], zoneIds: ['39'], name: 'x', weapon: 'general', access: 'draw',
      draw: { year: 2026, applicants: 900, tags: 100, drawn: 90, pool: 'resident' },
      drawNonresident: { year: 2026, applicants: 500, tags: 100, drawn: 10, pool: 'nonresident' },
      sources: [], verifiedAt: '2026-12-19',
    } as Hunt;
    expect(estimateDrawOdds(h, 0, 'nonresident')).toBeCloseTo(0.02);
    expect(estimateDrawOdds(h, 0, 'resident')).toBeCloseTo(0.1);
  });
});

describe('residents over the counter, nonresidents by draw', () => {
  it('gives residents 1 and nonresidents their draw odds', () => {
    const h = {
      id: 'id-elk-x', state: 'ID', speciesIds: ['elk'], zoneIds: ['39'], name: 'x', weapon: 'general', access: 'otc', accessNonresident: 'draw',
      drawNonresident: { year: 2026, applicants: 400, tags: 100, drawn: 100, pool: 'nonresident' },
      sources: [], verifiedAt: '2026-12-19',
    } as Hunt;
    expect(estimateDrawOdds(h, 0, 'resident')).toBe(1);
    expect(estimateDrawOdds(h, 0, 'nonresident')).toBeCloseTo(0.25);
  });
});

describe('nonresident-only hunts', () => {
  it('give residents zero odds', () => {
    const h = {
      id: 'nv-x', state: 'NV', speciesIds: ['mule-deer'], zoneIds: ['014'], name: 'x', weapon: 'general', access: 'draw', nonresidentOnly: true,
      drawNonresident: { year: 2026, applicants: 100, tags: 10, drawn: 10, pool: 'nonresident' },
      sources: [], verifiedAt: '2026-12-19',
    } as Hunt;
    expect(estimateDrawOdds(h, 0, 'resident')).toBe(0);
    expect(estimateDrawOdds(h, 0, 'nonresident')).toBeCloseTo(0.1);
  });
});

describe('weighted draw without a per-point table', () => {
  it('uses the realized first-choice rate, not tags ÷ applicants', () => {
    const h = {
      id: 'nv-y', state: 'NV', speciesIds: ['mule-deer'], zoneIds: ['101'], name: 'x', weapon: 'general', access: 'draw', pointPool: 'mule-deer-antlered',
      draw: { year: 2025, applicants: 574, tags: 600, drawn: 166, pool: 'resident', weighting: 'squared-points' },
      sources: [], verifiedAt: '2026-12-19',
    } as Hunt;
    expect(estimateDrawOdds(h, 0, 'resident')).toBeCloseTo(166 / 574);
  });
});
