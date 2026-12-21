import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';
import type { DrawHistory, Eating, Hunt, SpeciesStateNotes } from './types';
import { businesses, eatingInferred, eatingRating, huntCount, huntStates, rawModules, species, speciesById, stateSpecies } from './data';

// Hunts and draw history are lazy-loaded in the app; load them eagerly here.
const huntMods = import.meta.glob('./data/states/*/hunts-*.json', { eager: true }) as Record<string, { default: Hunt[] }>;
const hunts = Object.values(huntMods).flatMap((m) => m.default);
const drawHistoryMods = import.meta.glob('./data/states/*/draw-history*.json', { eager: true }) as Record<string, { default: DrawHistory[] }>;
const stateNoteMods = import.meta.glob('./data/state-notes/*.json', { eager: true }) as Record<string, { default: SpeciesStateNotes }>;
const eatingMods = import.meta.glob('./data/eating/*.json', { eager: true }) as Record<string, { default: Eating }>;
// State files are lazy in the app (a build-time index covers what pages need first).
const stateMods = import.meta.glob('./data/states/*/state.json', { eager: true }) as Record<string, { default: unknown }>;
const stateSpeciesMods = import.meta.glob('./data/states/*/species*.json', { eager: true }) as Record<string, { default: { speciesId: string }[] }>;
const drawHistory = new Map(Object.values(drawHistoryMods).flatMap((m) => m.default).map((h) => [h.huntId, h] as const));
import { files as huntFileSpecies } from 'virtual:hunt-index';
import { pointsMatter } from './lib/scoring';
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
  it('state info', () => expect(checkFiles(stateMods, stateInfoSchema, false)).toEqual([]));
  it('state species', () => expect(checkFiles(stateSpeciesMods, stateSpeciesSchema, true)).toEqual([]));
  it('hunts', () => expect(checkFiles(huntMods, huntSchema, true)).toEqual([]));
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
    const dup = (ids: string[]) => {
      const seen = new Set<string>();
      return ids.filter((id) => seen.has(id) || !seen.add(id));
    };
    expect(dup(hunts.map((h) => h.id))).toEqual([]);
    expect(dup(businesses.map((b) => b.id))).toEqual([]);
  });

  it('hunt files sit in their own state folder, and the hunt-count index matches them', () => {
    const bad: string[] = [];
    for (const [path, m] of Object.entries(huntMods))
      for (const h of m.default) if (h.state.toLowerCase() !== path.split('/')[3]) bad.push(`${h.id}: state ${h.state} in ${path}`);
    const counts = new Map<string, number>();
    for (const h of hunts) for (const id of h.speciesIds) counts.set(`${h.state}:${id}`, (counts.get(`${h.state}:${id}`) ?? 0) + 1);
    for (const [k, n] of counts) {
      const [st, id] = k.split(':');
      if (huntCount(id, st) !== n) bad.push(`index ${k}: ${huntCount(id, st)} != ${n}`);
    }
    expect(huntStates).toEqual([...new Set(hunts.map((h) => h.state))].sort());
    for (const [path, m] of Object.entries(huntMods)) {
      const want = [...new Set(m.default.flatMap((h) => h.speciesIds))].sort().join();
      if ((huntFileSpecies[path.replace('./data/', './')] ?? []).join() !== want) bad.push(`file index ${path} out of sync`);
    }
    expect(bad).toEqual([]);
  });

  it('draw stats are consistent about residency, points pool and weighting', () => {
    const bad: string[] = [];
    for (const h of hunts) {
      if (h.drawNonresident && h.drawNonresident.pool !== 'nonresident') bad.push(`${h.id}: drawNonresident.pool must be 'nonresident'`);
      if (h.drawNonresident && h.draw && h.draw.pool !== 'resident') bad.push(`${h.id}: draw.pool must be 'resident' when drawNonresident is set`);
      if (h.nonresidentOnly && (h.draw || h.residentOnly)) bad.push(`${h.id}: nonresidentOnly hunt has resident draw or residentOnly`);
      if (h.drawNonresident && !h.draw && h.access === 'draw' && !h.nonresidentOnly) bad.push(`${h.id}: resident draw missing (use draw with pool 'resident', or accessNonresident when residents buy over the counter)`);
      if (h.accessNonresident !== undefined && h.accessNonresident === h.access) bad.push(`${h.id}: accessNonresident equals access`);
      if (h.accessNonresident === 'draw' && !h.drawNonresident) bad.push(`${h.id}: nonresident draw without drawNonresident`);
      if (h.draw?.pool === 'nonresident') bad.push(`${h.id}: nonresident numbers belong in drawNonresident`);
      if (h.residentOnly && (h.drawNonresident || h.nonresidentQuota || h.nonresidentGuideRequired || h.accessNonresident)) bad.push(`${h.id}: residentOnly hunt has nonresident fields`);
      for (const d of [h.draw, h.drawNonresident]) {
        if (d?.weighting && (d.preferenceShare !== undefined || d.order !== undefined || d.randomWeight)) bad.push(`${h.id}: weighted draw with preference settings`);
        if (d?.weightFormula && d.weighting !== 'squared-points') bad.push(`${h.id}: weightFormula needs weighting 'squared-points'`);
        if (d?.randomPool && (d.preferenceShare === undefined || d.order === 'random-first' || d.weighting)) bad.push(`${h.id}: randomPool needs a points-first preference draw`);
      }
      for (const d of [h.draw, h.drawNonresident])
        if (d?.randomWeight && (d.preferenceShare === undefined || d.order === 'random-first')) bad.push(`${h.id}: bonus draw needs preferenceShare and a points-first order`);
      // Outside CA every species shares one unit map, so draws must name their point pool.
      // Points shared across hunts need an explicit pool outside CA (AK-style pure lotteries have no points).
      if (h.state !== 'CA' && h.access === 'draw' && !h.pointPool && pointsMatter(h)) bad.push(`${h.id}: point draw without pointPool`);
    }
    expect(bad).toEqual([]);
  });

  it('a species appears at most once per state across species*.json files', () => {
    const dups: string[] = [];
    const seen = new Map<string, string>();
    for (const [path, m] of Object.entries(stateSpeciesMods)) {
      const code = path.split('/')[3];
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
      else if (!h.draw && !h.drawNonresident) bad.push(`${id}: hunt has no current draw stats`);
      // Hunts drawn only by nonresidents (WY special licenses, region general licenses) keep `years` empty.
      if (h && !h.draw && d.years.length) bad.push(`${id}: resident history but no resident draw`);
      const ys = d.years.map((y) => y.year);
      if (new Set(ys).size !== ys.length) bad.push(`${id}: duplicate years`);
      if (h?.draw && ys.some((y) => y >= h.draw!.year)) bad.push(`${id}: history year >= current draw year ${h.draw.year}`);
      if (h?.draw && d.years.some((y) => (y.pool ?? 'all') !== (h.draw!.pool ?? 'all'))) bad.push(`${id}: history pool != draw pool`);
      if (d.yearsNonresident?.length) {
        if (!h?.drawNonresident) bad.push(`${id}: nonresident history but no drawNonresident`);
        else if (d.yearsNonresident.some((y) => y.year >= h.drawNonresident!.year || y.pool !== 'nonresident'))
          bad.push(`${id}: nonresident history year/pool wrong`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('per-file draw history sits beside the hunts file holding its hunts (loader picks files by species)', () => {
    const fileOf = new Map(Object.entries(huntMods).flatMap(([path, m]) => m.default.map((h) => [h.id, path] as const)));
    const bad: string[] = [];
    for (const [path, m] of Object.entries(drawHistoryMods)) {
      if (path.endsWith('/draw-history.json')) continue;
      const huntsPath = path.replace('/draw-history-', '/hunts-');
      if (!(huntsPath in huntMods)) bad.push(`${path}: no matching ${huntsPath}`);
      for (const d of m.default) if (fileOf.get(d.huntId) !== huntsPath) bad.push(`${path}: ${d.huntId} lives in ${fileOf.get(d.huntId)}`);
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
