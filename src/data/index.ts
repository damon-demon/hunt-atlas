// Loads every JSON data file at build time. Adding a state = adding files under states/<code>/.
import type { Business, Category, Hunt, Species, StateInfo, StateSpecies } from '../types';

type Mod<T> = Record<string, { default: T }>;

const categoryMods = import.meta.glob('./categories.json', { eager: true }) as Mod<Category[]>;
const speciesMods = import.meta.glob('./species/*.json', { eager: true }) as Mod<Species>;
const stateMods = import.meta.glob('./states/*/state.json', { eager: true }) as Mod<StateInfo>;
const stateSpeciesMods = import.meta.glob('./states/*/species*.json', { eager: true }) as Mod<StateSpecies[]>;
const huntMods = import.meta.glob('./states/*/hunts-*.json', { eager: true }) as Mod<Hunt[]>;
const businessMods = import.meta.glob('./states/*/businesses.json', { eager: true }) as Mod<Business[]>;

const stateOfPath = (p: string) => p.split('/')[2].toUpperCase();

export const categories: Category[] = Object.values(categoryMods)
  .flatMap((m) => m.default)
  .sort((a, b) => a.order - b.order);

export const species: Species[] = Object.values(speciesMods)
  .map((m) => m.default)
  .sort((a, b) => a.nameEn.localeCompare(b.nameEn));

export const speciesById = new Map(species.map((s) => [s.id, s]));

export const states: StateInfo[] = Object.values(stateMods).map((m) => m.default);
export const stateByCode = new Map(states.map((s) => [s.code, s]));

/** stateSpecies.get('CA')?.get('elk') */
export const stateSpecies = new Map<string, Map<string, StateSpecies>>();
for (const [path, mod] of Object.entries(stateSpeciesMods)) {
  const code = stateOfPath(path);
  const m = stateSpecies.get(code) ?? new Map<string, StateSpecies>();
  for (const s of mod.default) m.set(s.speciesId, s);
  stateSpecies.set(code, m);
}

export const hunts: Hunt[] = Object.values(huntMods).flatMap((m) => m.default);
export const businesses: Business[] = Object.values(businessMods).flatMap((m) => m.default);
export const businessById = new Map(businesses.map((b) => [b.id, b]));

export function huntsFor(speciesId: string, state: string): Hunt[] {
  return hunts.filter((h) => h.state === state && h.speciesIds.includes(speciesId));
}

/** States where we have detailed data for this species. */
export function coveredStatesFor(speciesId: string): string[] {
  return [...stateSpecies.entries()].filter(([, m]) => m.has(speciesId)).map(([code]) => code);
}

export const rawModules = { categoryMods, speciesMods, stateMods, stateSpeciesMods, huntMods, businessMods };
