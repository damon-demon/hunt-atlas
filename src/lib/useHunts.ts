import { useEffect, useState } from 'react';
import { loadAllHunts, loadHuntsFor } from '../data';
import type { Hunt } from '../types';

/** The hunt files a species page in `state` needs (undefined while loading). Includes other species in the same files. */
export function useHuntsFor(speciesId: string, state: string): Hunt[] | undefined {
  const key = `${state}:${speciesId}`;
  const [got, setGot] = useState<{ key: string; hunts: Hunt[] }>();
  useEffect(() => {
    let live = true;
    loadHuntsFor(speciesId, state).then((hunts) => {
      if (live) setGot({ key, hunts });
    });
    return () => {
      live = false;
    };
  }, [key, speciesId, state]);
  return got?.key === key ? got.hunts : undefined;
}

/** Every state's hunts (undefined while loading). */
export function useAllHunts(): Hunt[] | undefined {
  const [hunts, setHunts] = useState<Hunt[]>();
  useEffect(() => {
    let live = true;
    loadAllHunts().then((h) => {
      if (live) setHunts(h);
    });
    return () => {
      live = false;
    };
  }, []);
  return hunts;
}
