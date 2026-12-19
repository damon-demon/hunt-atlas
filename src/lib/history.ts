import { useEffect, useState } from 'react';
import type { DrawHistory, DrawStats, Hunt } from '../types';
import { loadDrawHistory } from '../data';
import { drawFor, type Residency } from './scoring';

export type History = Map<string, DrawHistory>;

/** Past years + current drawing for the applicant's residency (nonresident history only where it's kept apart). */
export function seriesFor(h: Hunt, hist: History, residency: Residency): DrawStats[] {
  const cur = drawFor(h, residency);
  const past = hist.get(h.id);
  const years = cur && cur === h.drawNonresident ? (past?.yearsNonresident ?? []) : (past?.years ?? []);
  return [...years, ...(cur ? [cur] : [])];
}

/** The state's draw history for one species (lazy-loaded); undefined while loading. */
export function useHistory(state: string, speciesId: string): History | undefined {
  const key = `${state}:${speciesId}`;
  const [hist, setHist] = useState<{ key: string; map: History }>();
  useEffect(() => {
    let live = true;
    loadDrawHistory(state, speciesId).then((map) => {
      if (live) setHist({ key, map });
    });
    return () => {
      live = false;
    };
  }, [state, speciesId, key]);
  return hist?.key === key ? hist.map : undefined;
}
