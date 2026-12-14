// Personal planning data, kept in localStorage (no accounts, no server).
import { useSyncExternalStore } from 'react';
import { DEFAULT_WEIGHTS, type Residency, type Weights } from './scoring';

export interface PlannerState {
  version: 1;
  residency: 'resident' | 'nonresident';
  homeState: string;
  points: Record<string, number>; // pointKey -> points, e.g. "CA:deer": 3
  wishlist: string[]; // hunt ids
  notes: Record<string, string>; // hunt id -> note
  weights: Weights;
  myRatings: Record<string, number>; // species id -> my own eating rating 1–5
}

const KEY = 'hunt-atlas:planner:v1';
const initial: PlannerState = {
  version: 1,
  residency: 'resident',
  homeState: 'CA',
  points: {},
  wishlist: [],
  notes: {},
  weights: DEFAULT_WEIGHTS,
  myRatings: {},
};

function load(): PlannerState {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    return raw ? { ...initial, ...(JSON.parse(raw) as Partial<PlannerState>) } : initial;
  } catch {
    return initial;
  }
}

let state = load();
const listeners = new Set<() => void>();

export function setPlanner(update: (s: PlannerState) => PlannerState) {
  state = update(state);
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // storage full or disabled: keep in memory
  }
  listeners.forEach((l) => l());
}

export function usePlanner(): PlannerState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

export const plannerActions = {
  setPoints: (key: string, points: number) =>
    setPlanner((s) => ({ ...s, points: { ...s.points, [key]: Math.max(0, Math.round(points)) } })),
  toggleWish: (huntId: string) =>
    setPlanner((s) => ({
      ...s,
      wishlist: s.wishlist.includes(huntId) ? s.wishlist.filter((id) => id !== huntId) : [...s.wishlist, huntId],
    })),
  setNote: (huntId: string, note: string) => setPlanner((s) => ({ ...s, notes: { ...s.notes, [huntId]: note } })),
  setWeights: (weights: Weights) => setPlanner((s) => ({ ...s, weights })),
  setMyRating: (speciesId: string, rating: number | undefined) =>
    setPlanner((s) => {
      const myRatings = { ...s.myRatings };
      if (rating === undefined) delete myRatings[speciesId];
      else myRatings[speciesId] = Math.max(1, Math.min(5, Math.round(rating)));
      return { ...s, myRatings };
    }),
  setResidency: (residency: PlannerState['residency']) => setPlanner((s) => ({ ...s, residency })),
  exportJson: () => JSON.stringify(state, null, 2),
  importJson: (text: string) => {
    const parsed = JSON.parse(text) as Partial<PlannerState>;
    if (parsed.version !== 1) throw new Error('文件版本不对：需要 version 为 1 的规划文件');
    setPlanner(() => ({ ...initial, ...parsed }) as PlannerState);
  },
};

/** How the planner applies in `state`: as a resident only of their home state. */
export function residencyIn(p: Pick<PlannerState, 'residency' | 'homeState'>, state: string): Residency {
  return p.residency === 'resident' && p.homeState === state ? 'resident' : 'nonresident';
}
