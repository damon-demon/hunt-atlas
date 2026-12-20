declare module 'virtual:eating-ratings' {
  /** speciesId → eating rating 0–5 (built from src/data/eating/*.json by vite.config.ts). */
  const ratings: Record<string, number>;
  export default ratings;
  /** Species whose rating is inferred from relatives / diet. */
  export const inferred: string[];
}

declare module 'virtual:hunt-index' {
  /** { [state]: { [speciesId]: number of hunts } } */
  const index: Record<string, Record<string, number>>;
  export default index;
  /** { './states/wa/hunts-deer.json': species ids in that file } */
  export const files: Record<string, string[]>;
}

declare module 'virtual:state-index' {
  /** Per state: names, map view, deadlines and species status/access (built from src/data/states/<code>/ by vite.config.ts). */
  const index: import('./types').StateSummary[];
  export default index;
}

declare module 'virtual:state-summaries' {
  /** { [state]: { [speciesId]: summaryZh } } — loaded lazily (vite.config.ts). */
  const summaries: Record<string, Record<string, string>>;
  export default summaries;
}
