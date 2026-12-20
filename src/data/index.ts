// Loads every JSON data file at build time. Adding a state = adding files under states/<code>/.
import eatingRatingIndex, { inferred as eatingInferredIds } from 'virtual:eating-ratings';
import huntIndex, { files as huntFileSpecies } from 'virtual:hunt-index';
import stateIndex from 'virtual:state-index';
import type { Business, Category, DrawHistory, Eating, Hunt, Species, SpeciesStateNotes, StateInfo, StateSpecies, StateSummary } from '../types';

type Mod<T> = Record<string, { default: T }>;

const categoryMods = import.meta.glob('./categories.json', { eager: true }) as Mod<Category[]>;
const speciesMods = import.meta.glob('./species/*.json', { eager: true }) as Mod<Species>;
// State rules and species notes: a small build-time index up front (vite.config.ts), full files lazy per state.
const stateLoaders = import.meta.glob('./states/*/state.json', { import: 'default' }) as Record<string, () => Promise<StateInfo>>;
const stateSpeciesLoaders = import.meta.glob('./states/*/species*.json', { import: 'default' }) as Record<string, () => Promise<StateSpecies[]>>;
// Hunts: lazy per state (MBs per state); counts come from a build-time index (vite.config.ts).
const huntLoaders = import.meta.glob('./states/*/hunts-*.json', { import: 'default' }) as Record<string, () => Promise<Hunt[]>>;
const businessMods = import.meta.glob('./states/*/businesses.json', { eager: true }) as Mod<Business[]>;
// Cards only need the rating (a small index built by vite.config.ts); full eating files load with the species page.
const eatingLoaders = import.meta.glob('./eating/*.json', { import: 'default' }) as Record<string, () => Promise<Eating>>;
// Large (MBs): loaded on demand, per state.
const drawHistoryLoaders = import.meta.glob('./states/*/draw-history*.json', { import: 'default' }) as Record<string, () => Promise<DrawHistory[]>>;

const stateOfPath = (p: string) => p.split('/')[2].toUpperCase();

export const categories: Category[] = Object.values(categoryMods)
  .flatMap((m) => m.default)
  .sort((a, b) => a.order - b.order);

export const species: Species[] = Object.values(speciesMods)
  .map((m) => m.default)
  .sort((a, b) => a.nameEn.localeCompare(b.nameEn));

export const speciesById = new Map(species.map((s) => [s.id, s]));

/** Every covered state: names, map view, deadlines (full rules and fees: loadStateFull). */
export const states: StateSummary[] = stateIndex;
export const stateByCode = new Map(states.map((s) => [s.code, s]));

/** stateSpecies.get('CA')?.get('elk') — brief rows: status, access, zone layer (summaries: loadSummaries). */
export const stateSpecies = new Map(states.map((s) => [s.code, new Map(s.species.map((x) => [x.speciesId, x]))]));

let summariesP: Promise<Record<string, Record<string, string>>> | undefined;
/** { [state]: { [speciesId]: summaryZh } } — the species page's per-state one-liners (lazy, cached; kept out of the main bundle). */
export const loadSummaries = () => (summariesP ??= import('virtual:state-summaries').then((m) => m.default));

/** A state's full state.json and species files. */
export interface StateFull {
  info: StateInfo;
  species: Map<string, StateSpecies>;
}
const stateFullCache = new Map<string, Promise<StateFull | undefined>>();
/** Full rules, fees and per-species notes for a state (lazy, cached). */
export function loadStateFull(code: string): Promise<StateFull | undefined> {
  let p = stateFullCache.get(code);
  if (!p) {
    const c = code.toLowerCase();
    const info = stateLoaders[`./states/${c}/state.json`];
    const files = Object.keys(stateSpeciesLoaders).filter((path) => path.split('/')[2] === c).sort();
    p = info
      ? Promise.all([info(), Promise.all(files.map((f) => stateSpeciesLoaders[f]()))]).then(([i, lists]) => ({
          info: i,
          species: new Map(lists.flat().map((x) => [x.speciesId, x])),
        }))
      : Promise.resolve(undefined);
    stateFullCache.set(code, p);
  }
  return p;
}

const huntFileCache = new Map<string, Promise<Hunt[]>>();
function loadHuntFile(path: string): Promise<Hunt[]> {
  let p = huntFileCache.get(path);
  if (!p) {
    p = huntLoaders[path]();
    huntFileCache.set(path, p);
  }
  return p;
}
const loadHuntFiles = (paths: string[]) => Promise.all(paths.map(loadHuntFile)).then((x) => x.flat());

/** Every hunt in a state (lazy, cached). */
export function loadHunts(state: string): Promise<Hunt[]> {
  const code = state.toLowerCase();
  return loadHuntFiles(Object.keys(huntLoaders).filter((path) => path.split('/')[2] === code));
}

/** The hunt files huntsFor(speciesId, state) needs: those holding the species, or its group hub when it has none. */
export function loadHuntsFor(speciesId: string, state: string): Promise<Hunt[]> {
  const code = state.toLowerCase();
  const target = (huntIndex[state]?.[speciesId] ?? 0) > 0 ? speciesId : hubIn(speciesId, state);
  if (!target) return Promise.resolve([]);
  const paths = Object.keys(huntLoaders).filter((path) => path.split('/')[2] === code && huntFileSpecies[path]?.includes(target));
  return loadHuntFiles(paths);
}
/** States that have hunt files. */
export const huntStates = [...new Set(Object.keys(huntLoaders).map(stateOfPath))].sort();
/** Every hunt in every state (planner page). */
export function loadAllHunts(): Promise<Hunt[]> {
  return Promise.all(huntStates.map(loadHunts)).then((x) => x.flat());
}
export const businesses: Business[] = Object.values(businessMods).flatMap((m) => m.default);
export const businessById = new Map(businesses.map((b) => [b.id, b]));

/** eatingRating.get('elk') — 0–5 (file name = species id, checked by tests). */
export const eatingRating = new Map(Object.entries(eatingRatingIndex));
/** Species whose eating rating is inferred (no source on this species' taste). */
export const eatingInferred = new Set(eatingInferredIds);
/** Full eating info (summary, safety, recipes) for a species (lazy). */
export function loadEating(speciesId: string): Promise<Eating | undefined> {
  const load = eatingLoaders[`./eating/${speciesId}.json`];
  return load ? load() : Promise.resolve(undefined);
}

const stateNoteLoaders = import.meta.glob('./state-notes/*.json', { import: 'default' }) as Record<string, () => Promise<SpeciesStateNotes>>;
/** Per-state "how it's hunted here" notes for a species (lazy). */
export function loadStateNotes(speciesId: string): Promise<SpeciesStateNotes | undefined> {
  const load = stateNoteLoaders[`./state-notes/${speciesId}.json`];
  return load ? load() : Promise.resolve(undefined);
}

const historyFileCache = new Map<string, Promise<DrawHistory[]>>();
function loadHistoryFile(path: string): Promise<DrawHistory[]> {
  let p = historyFileCache.get(path);
  if (!p) {
    p = drawHistoryLoaders[path]();
    historyFileCache.set(path, p);
  }
  return p;
}
/**
 * Prior years' draw stats keyed by hunt id (years oldest first). Cached per file.
 * Loads the state-wide draw-history.json plus, when a species is given, only the
 * draw-history-<x>.json files whose hunts-<x>.json holds that species (OR splits history by file).
 */
export function loadDrawHistory(state: string, speciesId?: string): Promise<Map<string, DrawHistory>> {
  const code = state.toLowerCase();
  const paths = Object.keys(drawHistoryLoaders).filter((path) => {
    if (path.split('/')[2] !== code) return false;
    if (path.endsWith('/draw-history.json') || !speciesId) return true;
    return huntFileSpecies[path.replace('/draw-history-', '/hunts-')]?.includes(speciesId) ?? false;
  });
  return Promise.all(paths.map(loadHistoryFile)).then(
    (files) => new Map(files.flat().map((h) => [h.huntId, { ...h, years: [...h.years].sort((a, b) => a.year - b.year) }] as const)),
  );
}

/** Members of a group hub (e.g. ducks -> mallard, teal…). */
export const membersOf = new Map<string, Species[]>();
for (const s of species) if (s.memberOf) membersOf.set(s.memberOf, [...(membersOf.get(s.memberOf) ?? []), s]);

/** A species' row in a state's map, falling back to its group hub (CA regulates ducks as one group). */
function pickStateSpecies<T>(m: Map<string, T> | undefined, speciesId: string, state: string): { ss: T; viaGroup?: Species } | undefined {
  const own = m?.get(speciesId);
  if (own) return { ss: own };
  // Inherit the group's state rules only where this species actually occurs and is huntable.
  const hub = hubIn(speciesId, state);
  const viaHub = hub ? m?.get(hub) : undefined;
  return viaHub ? { ss: viaHub, viaGroup: speciesById.get(hub!) } : undefined;
}
/** Brief state rules for a species (no loading needed). */
export function stateSpeciesFor(speciesId: string, state: string) {
  return pickStateSpecies(stateSpecies.get(state), speciesId, state);
}
/** Full state rules for a species, from loadStateFull's result. */
export function fullStateSpeciesFor(full: StateFull, speciesId: string, state: string) {
  return pickStateSpecies(full.species, speciesId, state);
}

/** The group hub whose hunts/rules apply to this species in `state`, if any (only where the species itself is huntable). */
function hubIn(speciesId: string, state: string): string | undefined {
  const sp = speciesById.get(speciesId);
  return sp?.memberOf && sp.usStates.includes(state) ? sp.memberOf : undefined;
}

/** Hunts for a species in a state, from that state's loaded hunts; falls back to its group hub's hunts. */
export function huntsFor(speciesId: string, state: string, stateHunts: Hunt[]): Hunt[] {
  const own = stateHunts.filter((h) => h.state === state && h.speciesIds.includes(speciesId));
  if (own.length > 0) return own;
  const hub = hubIn(speciesId, state);
  return hub ? stateHunts.filter((h) => h.state === state && h.speciesIds.includes(hub)) : [];
}

/** Number of hunts huntsFor would return (no loading needed). */
export function huntCount(speciesId: string, state: string): number {
  const counts = huntIndex[state] ?? {};
  const own = counts[speciesId] ?? 0;
  if (own > 0) return own;
  const hub = hubIn(speciesId, state);
  return hub ? (counts[hub] ?? 0) : 0;
}

/** States where we have detailed data for this species (own or via its group). */
export function coveredStatesFor(speciesId: string): string[] {
  return [...stateSpecies.keys()].filter((code) => stateSpeciesFor(speciesId, code));
}

export const rawModules = { categoryMods, speciesMods, businessMods };
