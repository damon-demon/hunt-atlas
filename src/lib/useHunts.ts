import { useEffect, useState } from 'react';
import { loadAllHunts, loadHunts } from '../data';
import type { Hunt } from '../types';

/** A state's hunts (undefined while loading). */
export function useHunts(state: string): Hunt[] | undefined {
  const [got, setGot] = useState<{ state: string; hunts: Hunt[] }>();
  useEffect(() => {
    let live = true;
    loadHunts(state).then((hunts) => {
      if (live) setGot({ state, hunts });
    });
    return () => {
      live = false;
    };
  }, [state]);
  return got?.state === state ? got.hunts : undefined;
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
