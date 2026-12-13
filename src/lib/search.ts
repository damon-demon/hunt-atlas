import type { Species } from '../types';

const norm = (s: string) => s.toLowerCase().replace(/[\s\-_'’.()]/g, '');

/** Filter species by Chinese/English name, aliases, scientific name or subspecies. Name hits rank first, then exact alias hits, then partial alias hits. */
export function searchSpecies(list: Species[], query: string): Species[] {
  const q = norm(query);
  if (!q) return list;
  const scored: { s: Species; rank: number }[] = [];
  for (const s of list) {
    const names = [s.nameZh, s.nameEn];
    const others = [...(s.aliasesEn ?? []), ...(s.aliasesZh ?? []), s.scientificName ?? '', ...(s.subspecies ?? []).flatMap((x) => [x.nameZh, x.nameEn])];
    const aliases = others.filter(Boolean).map(norm);
    if (names.some((n) => norm(n).includes(q))) scored.push({ s, rank: 0 });
    else if (aliases.includes(q)) scored.push({ s, rank: 1 });
    else if (aliases.some((n) => n.includes(q))) scored.push({ s, rank: 2 });
  }
  return scored.sort((a, b) => a.rank - b.rank).map((x) => x.s);
}
