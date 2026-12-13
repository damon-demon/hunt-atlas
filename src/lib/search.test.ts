import { describe, expect, it } from 'vitest';
import type { Species } from '../types';
import { searchSpecies } from './search';

const mk = (p: Partial<Species>): Species => ({ id: 'x', nameZh: '', nameEn: '', category: 'big-game', summaryZh: '', usStates: [], ...p });
const pronghorn = mk({ id: 'pronghorn', nameZh: '叉角羚', nameEn: 'Pronghorn', aliasesEn: ['Antelope', 'Speed goat'], aliasesZh: ['美洲羚羊'] });
const elk = mk({ id: 'elk', nameZh: '北美马鹿', nameEn: 'Elk (Wapiti)', subspecies: [{ nameZh: '图勒马鹿', nameEn: 'Tule elk' }] });
const all = [pronghorn, elk];

describe('searchSpecies', () => {
  it('matches English aliases case-insensitively', () => {
    expect(searchSpecies(all, 'antelope').map((s) => s.id)).toEqual(['pronghorn']);
    expect(searchSpecies(all, 'SPEED GOAT').map((s) => s.id)).toEqual(['pronghorn']);
  });
  it('matches Chinese names and aliases', () => {
    expect(searchSpecies(all, '羚羊').map((s) => s.id)).toEqual(['pronghorn']);
    expect(searchSpecies(all, '马鹿').map((s) => s.id)).toEqual(['elk']);
  });
  it('matches subspecies names', () => {
    expect(searchSpecies(all, 'tule').map((s) => s.id)).toEqual(['elk']);
  });
  it('ranks name matches before alias matches', () => {
    const goat = mk({ id: 'mountain-goat', nameZh: '雪山羊', nameEn: 'Mountain Goat' });
    expect(searchSpecies([pronghorn, goat], 'goat').map((s) => s.id)).toEqual(['mountain-goat', 'pronghorn']);
  });
  it('ranks exact alias matches before partial alias matches', () => {
    const blackbuck = mk({ id: 'blackbuck', nameZh: '印度黑羚', nameEn: 'Blackbuck', aliasesEn: ['Indian antelope'] });
    expect(searchSpecies([blackbuck, pronghorn], 'antelope').map((s) => s.id)).toEqual(['pronghorn', 'blackbuck']);
  });
  it('returns everything for an empty query', () => {
    expect(searchSpecies(all, '  ')).toHaveLength(2);
  });
});
