import { useEffect, useState } from 'react';
import type { FeatureCollection, Geometry } from 'geojson';

export type ZoneProps = { zoneId: string; name: string };
export type StateProps = { code: string; name: string };

const cache = new Map<string, Promise<FeatureCollection | null>>();

/** Fetch a GeoJSON file under public/geo (e.g. "ca/deer"). Resolves null if missing. */
export function loadGeo<P>(path: string): Promise<FeatureCollection<Geometry, P> | null> {
  if (!cache.has(path)) {
    cache.set(
      path,
      fetch(`${import.meta.env.BASE_URL}geo/${path}.geojson`)
        .then((r) => (r.ok ? (r.json() as Promise<FeatureCollection>) : null))
        .catch(() => null),
    );
  }
  return cache.get(path)! as Promise<FeatureCollection<Geometry, P> | null>;
}

export function useGeo<P>(path: string | undefined) {
  const [state, setState] = useState<{ path?: string; data: FeatureCollection<Geometry, P> | null; loading: boolean }>({
    data: null,
    loading: !!path,
  });
  useEffect(() => {
    if (!path) return;
    let alive = true;
    loadGeo<P>(path).then((data) => alive && setState({ path, data, loading: false }));
    return () => {
      alive = false;
    };
  }, [path]);
  if (!path) return { data: null, loading: false };
  return state.path === path ? state : { data: null, loading: true };
}

/** Several layers merged into one collection, in the given order (later layers draw on top). */
export function useGeoLayers<P>(paths: string[]) {
  const key = paths.join('|');
  const [state, setState] = useState<{ key: string; data: FeatureCollection<Geometry, P> | null }>({ key: '', data: null });
  useEffect(() => {
    if (!key) return;
    let alive = true;
    Promise.all(key.split('|').map((p) => loadGeo<P>(p))).then((cols) => {
      if (!alive) return;
      const features = cols.flatMap((c) => c?.features ?? []);
      setState({ key, data: features.length ? { type: 'FeatureCollection', features } : null });
    });
    return () => {
      alive = false;
    };
  }, [key]);
  if (!key) return { data: null, loading: false };
  return state.key === key ? { data: state.data, loading: false } : { data: null, loading: true };
}

/** Bounding-box center of a geometry, [lat, lng]. Good enough for "businesses near this zone". */
export function geometryCenter(g: Geometry): [number, number] {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const walk = (c: unknown): void => {
    if (Array.isArray(c) && typeof c[0] === 'number') {
      const [x, y] = c as number[];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    } else if (Array.isArray(c)) c.forEach(walk);
  };
  if (g.type === 'GeometryCollection') g.geometries.forEach((x) => walk('coordinates' in x ? x.coordinates : []));
  else walk(g.coordinates);
  return [(minY + maxY) / 2, (minX + maxX) / 2];
}
