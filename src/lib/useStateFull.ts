import { useEffect, useState } from 'react';
import { loadStateFull, type StateFull } from '../data';

/** A state's full rules, fees and species notes; undefined while loading (or for a state we don't cover). */
export function useStateFull(code: string): StateFull | undefined {
  const [got, setGot] = useState<{ code: string; full: StateFull | undefined }>();
  useEffect(() => {
    let live = true;
    loadStateFull(code).then((full) => {
      if (live) setGot({ code, full });
    });
    return () => {
      live = false;
    };
  }, [code]);
  return got?.code === code ? got.full : undefined;
}
