import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';
import { businesses, hunts, rawModules, species, speciesById, stateSpecies } from './data';
import { businessSchema, categorySchema, huntSchema, speciesSchema, stateInfoSchema, stateSpeciesSchema } from './schema';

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
