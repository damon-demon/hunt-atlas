import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';
import type { DrawHistory, Eating, SpeciesStateNotes } from './types';
import { businesses, eatingInferred, eatingRating, hunts, rawModules, species, speciesById, stateSpecies } from './data';

// Draw history is lazy-loaded in the app; load it eagerly here.
const drawHistoryMods = import.meta.glob('./data/states/*/draw-history*.json', { eager: true }) as Record<string, { default: DrawHistory[] }>;
const stateNoteMods = import.meta.glob('./data/state-notes/*.json', { eager: true }) as Record<string, { default: SpeciesStateNotes }>;
const eatingMods = import.meta.glob('./data/eating/*.json', { eager: true }) as Record<string, { default: Eating }>;
const drawHistory = new Map(Object.values(drawHistoryMods).flatMap((m) => m.default).map((h) => [h.huntId, h] as const));
import { businessSchema, categorySchema, drawHistorySchema, eatingSchema, huntSchema, stateNotesSchema, speciesSchema, stateInfoSchema, stateSpeciesSchema } from './schema';

function check(schema: ZodType, value: unknown, where: string): string[] {
  const r = schema.safeParse(value);
  return r.success ? [] : r.error.issues.map((i) => `${where} ${i.path.join('.')}: ${i.message}`);
}

function checkFiles<T>(mods: Record<string, { default: T }>, schema: ZodType, isArray: boolean): string[] {
  return Object.entries(mods).flatMap(([path, m]) =>
    isArray ? (m.default as unknown[]).flatMap((v, i) => check(schema, v, `${path}[${i}]`)) : check(schema, m.default, path),
  );
}

describe('data files match schema', () => {
  it('categories', () => expect(checkFiles(rawModules.categoryMods, categorySchema, true)).toEqual([]));
  it('species', () => expect(checkFiles(rawModules.speciesMods, speciesSchema, false)).toEqual([]));
  it('state info', () => expect(checkFiles(rawModules.stateMods, stateInfoSchema, false)).toEqual([]));
  it('state species', () => expect(checkFiles(rawModules.stateSpeciesMods, stateSpeciesSchema, true)).toEqual([]));
  it('hunts', () => expect(checkFiles(rawModules.huntMods, huntSchema, true)).toEqual([]));
  it('businesses', () => expect(checkFiles(rawModules.businessMods, businessSchema, true)).toEqual([]));
  it('state notes', () => expect(checkFiles(stateNoteMods, stateNotesSchema, false)).toEqual([]));
  it('eating', () => expect(checkFiles(eatingMods, eatingSchema, false)).toEqual([]));
  it('draw history', () => expect(checkFiles(drawHistoryMods, drawHistorySchema, true)).toEqual([]));
});

describe('referential integrity', () => {
  it('species file name matches id', () => {
    const bad = Object.entries(rawModules.speciesMods).filter(([p, m]) => !p.endsWith(`/${m.default.id}.json`));
    expect(bad.map(([p]) => p)).toEqual([]);
  });

  it('ids are unique', () => {
    const dup = (ids: string[]) => ids.filter((id, i) => ids.indexOf(id) !== i);
    expect(dup(hunts.map((h) => h.id))).toEqual([]);
    expect(dup(businesses.map((b) => b.id))).toEqual([]);
  });

  it('a species appears at most once per state across species*.json files', () => {
    const dups: string[] = [];
    const seen = new Map<string, string>();
    for (const [path, m] of Object.entries(rawModules.stateSpeciesMods)) {
      const code = path.split('/')[2];
      for (const s of m.default) {
        const key = `${code}:${s.speciesId}`;
        if (seen.has(key)) dups.push(`${key} in ${seen.get(key)} and ${path}`);
        else seen.set(key, path);
      }
    }
    expect(dups).toEqual([]);
  });

  it('draw history points at real drawn hunts, with unique years before the current draw', () => {
    const byId = new Map(hunts.map((h) => [h.id, h]));
    const bad: string[] = [];
    const seen = new Set<string>();
    for (const m of Object.values(drawHistoryMods))
      for (const d of m.default) {
        if (seen.has(d.huntId)) bad.push(`${d.huntId}: listed twice`);
        seen.add(d.huntId);
      }
    for (const [id, d] of drawHistory) {
      const h = byId.get(id);
      if (!h) bad.push(`${id}: no such hunt`);
      else if (!h.draw) bad.push(`${id}: hunt has no current draw stats`);
      const ys = d.years.map((y) => y.year);
      if (new Set(ys).size !== ys.length) bad.push(`${id}: duplicate years`);
      if (h?.draw && ys.some((y) => y >= h.draw!.year)) bad.push(`${id}: history year >= current draw year ${h.draw.year}`);
    }
    expect(bad).toEqual([]);
  });

  it('eating files match their species, with one featured zh + one west recipe when eaten', () => {
    const bad: string[] = [];
    for (const [path, m] of Object.entries(eatingMods)) {
      const e = m.default;
      if (!path.endsWith(`/${e.speciesId}.json`)) bad.push(`${path}: file name != speciesId`);
      if (!speciesById.has(e.speciesId)) bad.push(`${path}: unknown species`);
      const ids = e.recipes.map((r) => r.id);
      if (new Set(ids).size !== ids.length) bad.push(`${path}: duplicate recipe ids`);
      if (e.rating >= 2 && !(e.recipes.some((r) => r.style === 'zh') && e.recipes.some((r) => r.style === 'west')))
        bad.push(`${path}: needs one zh and one west featured recipe`);
      if (eatingRating.get(e.speciesId) !== e.rating) bad.push(`${path}: card rating index out of sync`);
      if (eatingInferred.has(e.speciesId) !== !!e.inferred) bad.push(`${path}: inferred index out of sync`);
    }
    if (eatingRating.size !== Object.keys(eatingMods).length) bad.push('card rating index size mismatch');
    expect(bad).toEqual([]);
  });

  it('state-notes files match an existing species', () => {
    const bad = Object.entries(stateNoteMods)
      .filter(([p, m]) => !p.endsWith(`/${m.default.speciesId}.json`) || !speciesById.has(m.default.speciesId))
      .map(([p]) => p);
    expect(bad).toEqual([]);
  });

  it('memberOf points at an existing group hub that is not itself a member', () => {
    const bad = species.filter((s) => s.memberOf && (!speciesById.has(s.memberOf) || speciesById.get(s.memberOf)!.memberOf)).map((s) => s.id);
    expect(bad).toEqual([]);
  });

  it('referenced species exist', () => {
    const missing = new Set<string>();
    for (const h of hunts) for (const id of h.speciesIds) if (!speciesById.has(id)) missing.add(`hunt ${h.id} -> ${id}`);
    for (const [code, m] of stateSpecies) for (const id of m.keys()) if (!speciesById.has(id)) missing.add(`${code} species -> ${id}`);
    for (const b of businesses) for (const id of b.speciesIds ?? []) if (!speciesById.has(id)) missing.add(`business ${b.id} -> ${id}`);
    expect([...missing]).toEqual([]);
  });

  it('local species images exist', () => {
    const missing = species
      .filter((s) => s.image && !s.image.url.startsWith('http'))
      .filter((s) => !existsSync(resolve(__dirname, '../public', s.image!.url)))
      .map((s) => s.id);
    expect(missing).toEqual([]);
  });

  it('hunt zoneIds exist in their GeoJSON layer', () => {
    const layers = new Map<string, Set<string> | null>();
    const missing: string[] = [];
    for (const h of hunts) {
      if (!h.zoneLayer || h.zoneIds.length === 0) continue;
      const key = `${h.state.toLowerCase()}/${h.zoneLayer}`;
      if (!layers.has(key)) {
        const file = resolve(__dirname, `../public/geo/${key}.geojson`);
        layers.set(
          key,
          existsSync(file)
            ? new Set((JSON.parse(readFileSync(file, 'utf8')).features as { properties: { zoneId: string } }[]).map((f) => f.properties.zoneId))
            : null,
        );
      }
      const ids = layers.get(key);
      if (ids === null) continue; // layer not available: map just won't draw it
      for (const z of h.zoneIds) if (!ids!.has(z)) missing.push(`${h.id} -> ${key}:${z}`);
    }
    expect(missing).toEqual([]);
  });
});
