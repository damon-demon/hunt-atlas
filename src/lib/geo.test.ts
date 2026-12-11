import { describe, expect, it } from 'vitest';
import { haversineMiles, nearest } from './geo';

describe('haversineMiles', () => {
  it('is ~0 for the same point', () => {
    expect(haversineMiles([38, -120], [38, -120])).toBeCloseTo(0);
  });
  it('matches a known distance (SF to LA ~347 mi)', () => {
    expect(haversineMiles([37.7749, -122.4194], [34.0522, -118.2437])).toBeGreaterThan(340);
    expect(haversineMiles([37.7749, -122.4194], [34.0522, -118.2437])).toBeLessThan(355);
  });
});

describe('nearest', () => {
  const items = [
    { id: 'far', lat: 34, lng: -118 },
    { id: 'near', lat: 38.1, lng: -120 },
    { id: 'mid', lat: 37, lng: -120 },
  ];
  it('sorts by distance and respects radius/limit', () => {
    const r = nearest(items, [38, -120], { radiusMiles: 100, limit: 5 });
    expect(r.map((x) => x.item.id)).toEqual(['near', 'mid']);
    expect(r[0].miles).toBeLessThan(10);
  });
});
