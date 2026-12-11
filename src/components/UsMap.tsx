import { geoAlbersUsa, geoArea, geoPath } from 'd3-geo';
import type { Feature, Geometry } from 'geojson';
import { useMemo, useState } from 'react';
import { useGeo, type StateProps } from '../lib/useGeo';

interface Props {
  /** states drawn in the "available" tone */
  available?: Set<string>;
  /** states with detailed data in this site (drawn darker + marker) */
  covered: Set<string>;
  onSelect?: (code: string) => void;
  label: string;
  legend?: { available?: string; covered: string };
}

/** d3-geo wants clockwise exterior rings; RFC 7946 GeoJSON is counter-clockwise. Flip rings when a
 * feature would otherwise cover most of the sphere. */
function rewind<P>(f: Feature<Geometry, P>): Feature<Geometry, P> {
  if (geoArea(f.geometry as Parameters<typeof geoArea>[0]) <= 2 * Math.PI) return f;
  const g = f.geometry;
  if (g.type === 'Polygon') return { ...f, geometry: { ...g, coordinates: g.coordinates.map((r) => [...r].reverse()) } };
  if (g.type === 'MultiPolygon')
    return { ...f, geometry: { ...g, coordinates: g.coordinates.map((poly) => poly.map((r) => [...r].reverse())) } };
  return f;
}

const W = 960;
const H = 560;

export function UsMap({ available, covered, onSelect, label, legend }: Props) {
  const { data } = useGeo<StateProps>('us-states');
  const [hover, setHover] = useState<string | null>(null);
  const paths = useMemo(() => {
    if (!data) return [];
    const features = data.features.map(rewind);
    const projection = geoAlbersUsa().fitSize([W, H], { ...data, features });
    const path = geoPath(projection);
    return features.map((f) => ({
      code: f.properties.code,
      name: f.properties.name,
      d: path(f) ?? '',
      c: path.centroid(f),
    }));
  }, [data]);

  const hovered = paths.find((p) => p.code === hover);

  return (
    <figure className="usmap">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        {paths.map((p) => {
          const isCovered = covered.has(p.code);
          const isAvail = available ? available.has(p.code) : false;
          const cls = isCovered ? 'st covered' : isAvail ? 'st avail' : 'st';
          const clickable = isCovered && !!onSelect;
          return (
            <path
              key={p.code}
              d={p.d}
              className={cls + (clickable ? ' clickable' : '')}
              onMouseEnter={() => setHover(p.code)}
              onMouseLeave={() => setHover(null)}
              onClick={clickable ? () => onSelect!(p.code) : undefined}
              tabIndex={clickable ? 0 : undefined}
              onKeyDown={clickable ? (e) => (e.key === 'Enter' || e.key === ' ') && onSelect!(p.code) : undefined}
              aria-label={clickable ? `${p.name}，打开` : undefined}
              role={clickable ? 'link' : undefined}
            />
          );
        })}
        {paths
          .filter((p) => covered.has(p.code) && Number.isFinite(p.c[0]))
          .map((p) => (
            <g key={p.code} className="st-tag" transform={`translate(${p.c[0]},${p.c[1]})`} pointerEvents="none">
              <circle r="5" />
              <text x="10" y="5">{p.code}</text>
            </g>
          ))}
      </svg>
      <figcaption>
        <span className="usmap-hover" aria-live="polite">
          {hovered
            ? `${hovered.name}${covered.has(hovered.code) ? ' · 已收录' : available?.has(hovered.code) ? ' · 可猎，未收录' : ''}`
            : ' '}
        </span>
        {legend && (
          <span className="usmap-legend">
            {legend.available && (
              <span>
                <i className="sw avail" /> {legend.available}
              </span>
            )}
            <span>
              <i className="sw covered" /> {legend.covered}
            </span>
          </span>
        )}
      </figcaption>
    </figure>
  );
}
