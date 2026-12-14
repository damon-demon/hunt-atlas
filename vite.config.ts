import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';

/**
 * `virtual:eating-ratings` → default { [speciesId]: rating }, plus `inferred` (ids rated from relatives). Species cards need only the rating, so the
 * full eating files (recipes, safety notes — several MB in total) can stay lazy-loaded.
 */
function eatingRatings(): Plugin {
  const id = 'virtual:eating-ratings';
  const resolved = '\0' + id;
  const dir = resolve(import.meta.dirname, 'src/data/eating');
  return {
    name: 'eating-ratings',
    resolveId: (x) => (x === id ? resolved : undefined),
    load(x) {
      if (x !== resolved) return;
      const out: Record<string, number> = {};
      const inferred: string[] = [];
      for (const f of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
        const path = join(dir, f);
        this.addWatchFile(path);
        const e = JSON.parse(readFileSync(path, 'utf8')) as { rating: number; inferred?: boolean };
        const sid = f.slice(0, -'.json'.length);
        out[sid] = e.rating;
        if (e.inferred) inferred.push(sid);
      }
      return `export default ${JSON.stringify(out)};\nexport const inferred = ${JSON.stringify(inferred)};`;
    },
    configureServer(server) {
      // New or deleted eating files: rebuild the index and reload.
      const onChange = (file: string) => {
        if (!file.startsWith(dir)) return;
        const mod = server.moduleGraph.getModuleById(resolved);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('add', onChange);
      server.watcher.on('unlink', onChange);
    },
  };
}

/**
 * `virtual:hunt-index` → { [state]: { [speciesId]: number of hunts } }. Hunt files are lazy-loaded per state
 * (several MB once more states are in); species pages only need the counts.
 */
function huntIndex(): Plugin {
  const id = 'virtual:hunt-index';
  const resolved = '\0' + id;
  const dir = resolve(import.meta.dirname, 'src/data/states');
  const isHuntFile = (f: string) => /\/states\/[a-z]{2}\/hunts-[^/]+\.json$/.test(f);
  return {
    name: 'hunt-index',
    resolveId: (x) => (x === id ? resolved : undefined),
    load(x) {
      if (x !== resolved) return;
      const out: Record<string, Record<string, number>> = {};
      for (const st of readdirSync(dir).sort()) {
        const sdir = join(dir, st);
        if (!existsSync(sdir) || !/^[a-z]{2}$/.test(st)) continue;
        for (const f of readdirSync(sdir).filter((f) => f.startsWith('hunts-') && f.endsWith('.json')).sort()) {
          const path = join(sdir, f);
          this.addWatchFile(path);
          const hunts = JSON.parse(readFileSync(path, 'utf8')) as { speciesIds: string[] }[];
          const counts = (out[st.toUpperCase()] ??= {});
          for (const h of hunts) for (const sid of h.speciesIds) counts[sid] = (counts[sid] ?? 0) + 1;
        }
      }
      return `export default ${JSON.stringify(out)};`;
    },
    configureServer(server) {
      const onChange = (file: string) => {
        if (!isHuntFile(file)) return;
        const mod = server.moduleGraph.getModuleById(resolved);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('add', onChange);
      server.watcher.on('unlink', onChange);
    },
  };
}

// base './' so the build works under any GitHub Pages sub-path (HashRouter handles routing).
export default defineConfig({
  base: './',
  plugins: [react(), eatingRatings(), huntIndex()],
  test: {
    environment: 'node',
  },
});
