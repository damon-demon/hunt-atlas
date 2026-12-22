import { describe, expect, it } from 'vitest';
import type { Fee } from '../types';
import { costItems } from './fees';
import pa from '../data/states/pa/state.json';
import paSmall from '../data/states/pa/species-small.json';

const lic = (id: string, extra: Partial<Fee> = {}): Fee =>
  ({ id, nameZh: id, nameEn: id, group: 'license', stage: 'buy', ...extra }) as Fee;

describe('costItems', () => {
  const st = {
    licenses: [
      lic('stamp', { required: true }),
      lic('hunting', { required: true, speciesIds: ['deer'] }),
    ],
  };

  it('charges a scoped base licence only for its own species', () => {
    const deer = costItems(st, { speciesId: 'deer', tagFees: [lic('deer-tag')] });
    expect(deer.required.map((f) => f.id)).toEqual(['stamp', 'hunting', 'deer-tag']);
    const beaver = costItems(st, { speciesId: 'beaver', tagFees: [lic('trapping')] });
    expect(beaver.required.map((f) => f.id)).toEqual(['stamp', 'trapping']);
  });

  it('counts a base licence repeated in the species fees once, and keeps optional items apart', () => {
    const r = costItems(st, { speciesId: 'deer', tagFees: [lic('hunting'), lic('extra', { optional: true })] });
    expect(r.required.map((f) => f.id)).toEqual(['stamp', 'hunting']);
    expect(r.optional.map((f) => f.id)).toEqual(['extra']);
  });

  it('does not add the PA hunting licence to a furtaker-only species', () => {
    const beaver = (paSmall as { speciesId: string; tagFees?: Fee[] }[]).find((x) => x.speciesId === 'beaver');
    const names = costItems(pa as { licenses: Fee[] }, beaver).required.map((f) => f.nameEn);
    expect(names).toContain('Nonresident Adult Furtaker License (17 and older)');
    expect(names.some((n) => /hunting license/i.test(n))).toBe(false);
  });
});
