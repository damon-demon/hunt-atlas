import type { Fee, StateInfo, StateSpecies } from '../types';

/**
 * What the cost calculator charges for one species: the state's base licences plus the species' own fees.
 * A base licence that lists speciesIds only counts for those species (e.g. a hunting licence that frogs, turtles
 * or furbearers don't need because they take a fishing or trapping licence instead).
 */
export function costItems(st: Pick<StateInfo, 'licenses'>, ss: Pick<StateSpecies, 'speciesId' | 'tagFees'> | undefined) {
  const base = st.licenses.filter(
    (f) => f.required && (!f.speciesIds || (ss !== undefined && f.speciesIds.includes(ss.speciesId))),
  );
  // some states repeat the base license in species fees (MT/NM/WY) — count it once
  const baseNames = new Set(st.licenses.filter((f) => f.required).map((f) => f.nameEn));
  const fees = (ss?.tagFees ?? []).filter((f) => !baseNames.has(f.nameEn));
  const required: Fee[] = [...base, ...fees.filter((f) => !f.optional)];
  const optional = fees.filter((f) => f.optional);
  return { required, optional };
}
