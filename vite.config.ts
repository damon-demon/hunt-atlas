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
 * `virtual:hunt-index` → default { [state]: { [speciesId]: number of hunts } }, plus `files` { [hunt file]: species ids in it }.
 * Hunt files are lazy-loaded (several MB per state); species pages load only the files that hold their species.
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
      const files: Record<string, string[]> = {}; // './states/wa/hunts-deer.json' -> species in it
      for (const st of readdirSync(dir).sort()) {
        const sdir = join(dir, st);
        if (!existsSync(sdir) || !/^[a-z]{2}$/.test(st)) continue;
        for (const f of readdirSync(sdir).filter((f) => f.startsWith('hunts-') && f.endsWith('.json')).sort()) {
          const path = join(sdir, f);
          this.addWatchFile(path);
          const hunts = JSON.parse(readFileSync(path, 'utf8')) as { speciesIds: string[] }[];
          const counts = (out[st.toUpperCase()] ??= {});
          for (const h of hunts) for (const sid of h.speciesIds) counts[sid] = (counts[sid] ?? 0) + 1;
          files[`./states/${st}/${f}`] = [...new Set(hunts.flatMap((h) => h.speciesIds))].sort();
        }
      }
      return `export default ${JSON.stringify(out)};\nexport const files = ${JSON.stringify(files)};`;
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

/**
 * `virtual:state-index` → default StateSummary[]: what pages need before a state's files load (names, map view, deadlines,
 * species status/access). `virtual:state-summaries` → { [state]: { [speciesId]: summaryZh } }, a separate lazy chunk.
 * Full state.json / species*.json files are lazy-loaded per state.
 */
function stateIndex(): Plugin {
  const id = 'virtual:state-index';
  const resolved = '\0' + id;
  const sumId = 'virtual:state-summaries';
  const sumResolved = '\0' + sumId;
  const dir = resolve(import.meta.dirname, 'src/data/states');
  const isStateFile = (f: string) => /\/states\/[a-z]{2}\/(state|species[^/]*)\.json$/.test(f);
  return {
    name: 'state-index',
    resolveId: (x) => (x === id ? resolved : x === sumId ? sumResolved : undefined),
    load(x) {
      if (x === sumResolved) {
        // Species summaries are the bulk of the index; only the species page needs them before a state loads, so they get their own lazy chunk.
        const sums: Record<string, Record<string, string>> = {};
        for (const st of readdirSync(dir).sort()) {
          const sdir = join(dir, st);
          if (!/^[a-z]{2}$/.test(st) || !existsSync(join(sdir, 'state.json'))) continue;
          const m: Record<string, string> = (sums[st.toUpperCase()] = {});
          for (const f of readdirSync(sdir).filter((f) => /^species.*\.json$/.test(f)).sort()) {
            const path = join(sdir, f);
            this.addWatchFile(path);
            for (const r of JSON.parse(readFileSync(path, 'utf8'))) m[r.speciesId] = r.summaryZh;
          }
        }
        return `export default ${JSON.stringify(sums)};`;
      }
      if (x !== resolved) return;
      const out: unknown[] = [];
      for (const st of readdirSync(dir).sort()) {
        const sdir = join(dir, st);
        const info = join(sdir, 'state.json');
        if (!/^[a-z]{2}$/.test(st) || !existsSync(info)) continue;
        this.addWatchFile(info);
        const s = JSON.parse(readFileSync(info, 'utf8'));
        const species: unknown[] = [];
        for (const f of readdirSync(sdir).filter((f) => /^species.*\.json$/.test(f)).sort()) {
          const path = join(sdir, f);
          this.addWatchFile(path);
          for (const x of JSON.parse(readFileSync(path, 'utf8')))
            species.push({ speciesId: x.speciesId, status: x.status, access: x.access, zoneLayer: x.zoneLayer, residentOnly: x.residentOnly });
        }
        const { code, nameZh, nameEn, agency, licenseYear, center, zoom, mapNoteZh, mapWithheld, deadlines } = s;
        out.push({ code, nameZh, nameEn, agency, licenseYear, center, zoom, mapNoteZh, mapWithheld, deadlines, species });
      }
      return `export default ${JSON.stringify(out)};`;
    },
    configureServer(server) {
      const onChange = (file: string) => {
        if (!isStateFile(file)) return;
        for (const r of [resolved, sumResolved]) {
          const mod = server.moduleGraph.getModuleById(r);
          if (mod) server.moduleGraph.invalidateModule(mod);
        }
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
  plugins: [react(), eatingRatings(), huntIndex(), stateIndex()],
  test: {
    environment: 'node',
  },
});
