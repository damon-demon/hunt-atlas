import { readdirSync, readFileSync } from 'node:fs';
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

// base './' so the build works under any GitHub Pages sub-path (HashRouter handles routing).
export default defineConfig({
  base: './',
  plugins: [react(), eatingRatings()],
  test: {
    environment: 'node',
  },
});
