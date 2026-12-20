import L, { type LeafletMouseEvent, type PathOptions } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { type RefObject, useEffect, useMemo, useRef } from 'react';
import { GeoJSON, LayersControl, MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import { Link } from 'react-router';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import type { Business, BusinessType } from '../types';
import { businessColor, businessLetter, businessZh, scoreColor } from '../lib/format';
import type { ZoneProps } from '../lib/useGeo';

const icons = new Map<string, L.DivIcon>();
function iconFor(type: BusinessType, highlight = false) {
  const key = `${type}${highlight ? ':hl' : ''}`;
  if (!icons.has(key))
    icons.set(
      key,
      L.divIcon({
        className: highlight ? 'pin pin-hl' : 'pin',
        html: `<span style="background:${businessColor[type]}">${businessLetter[type]}</span>`,
        iconSize: highlight ? [30, 30] : [22, 22],
        iconAnchor: highlight ? [15, 15] : [11, 11],
      }),
    );
  return icons.get(key)!;
}

function FitTo({ data, selected }: { data: FeatureCollection | null; selected?: string }) {
  const map = useMap();
  useEffect(() => {
    if (!data || data.features.length === 0) return;
    const target = selected
      ? data.features.filter((f) => (f.properties as ZoneProps).zoneId === selected)
      : data.features;
    if (target.length === 0) return;
    const b = L.geoJSON({ type: 'FeatureCollection', features: target } as FeatureCollection).getBounds();
    if (b.isValid()) map.flyToBounds(b, { padding: [24, 24], maxZoom: selected ? 9 : 7, duration: 0.6 });
  }, [data, selected, map]);
  return null;
}

interface Props {
  center: [number, number];
  zoom: number;
  zones: FeatureCollection<Geometry, ZoneProps> | null;
  scoreByZone: Map<string, number | undefined>;
  activeZones: Set<string>; // zones that have at least one hunt after filters
  selectedZone?: string;
  onSelectZone: (zoneId: string) => void;
  businesses: Business[];
  highlightId?: string; // drawn larger and on top
}

/**
 * Layers are merged into one collection, so a later layer (e.g. counties) can cover the
 * selected zone; restyling doesn't reorder paths, so raise it explicitly. Lives inside
 * MapContainer (which mounts its children a render late), after the GeoJSON and keyed off the
 * same layer key (prefixed, as sibling keys must differ), so it runs after every (re-)add of the layer.
 */
function RaiseSelected({ geo, selected }: { geo: RefObject<L.GeoJSON | null>; selected?: string }) {
  useEffect(() => {
    if (!selected) return;
    geo.current?.eachLayer((l) => {
      const f = (l as L.Layer & { feature?: Feature<Geometry, ZoneProps> }).feature;
      if (f?.properties.zoneId === selected) (l as L.Path).bringToFront();
    });
  }, [geo, selected]);
  return null;
}

export function ZoneMap({ center, zoom, zones, scoreByZone, activeZones, selectedZone, onSelectZone, businesses, highlightId }: Props) {
  // GeoJSON data is immutable in react-leaflet: remount when the layer changes.
  const layerKey = useMemo(() => (zones ? zones.features.map((f) => f.properties.zoneId).join('|') : 'none'), [zones]);

  const geoRef = useRef<L.GeoJSON | null>(null);

  const style = (f?: Feature<Geometry, ZoneProps>): PathOptions => {
    const id = f?.properties.zoneId ?? '';
    const active = activeZones.has(id);
    const isSel = id === selectedZone;
    return {
      color: isSel ? '#FF5A0A' : '#5C4A33',
      weight: isSel ? 3.5 : 1,
      opacity: active ? 0.9 : 0.35,
      dashArray: active ? undefined : '3 4',
      fillColor: active ? scoreColor(scoreByZone.get(id)) : '#FFFFFF',
      fillOpacity: active ? 0.72 : 0.15,
    };
  };

  return (
    <MapContainer center={center} zoom={zoom} className="zonemap" scrollWheelZoom={false}>
      <LayersControl position="topright">
        <LayersControl.BaseLayer checked name="简洁（灰度街道）">
          <TileLayer
            className="tiles-muted"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            maxZoom={19}
          />
        </LayersControl.BaseLayer>
        <LayersControl.BaseLayer name="地形（等高线）">
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, SRTM | &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)'
            url="https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png"
            maxZoom={17}
          />
        </LayersControl.BaseLayer>
      </LayersControl>
      {zones && (
        <GeoJSON
          key={layerKey}
          ref={geoRef}
          data={zones}
          style={style as L.StyleFunction}
          eventHandlers={{
            click: (e: LeafletMouseEvent) => {
              const f = (e.propagatedFrom as L.Layer & { feature?: Feature<Geometry, ZoneProps> })?.feature;
              if (f) onSelectZone(f.properties.zoneId);
            },
          }}
          onEachFeature={(f: Feature<Geometry, ZoneProps>, layer) => {
            layer.bindTooltip(`<b>${f.properties.zoneId}</b> ${f.properties.name !== f.properties.zoneId ? f.properties.name : ''}`, {
              sticky: true,
              className: 'zone-tip',
            });
          }}
        />
      )}
      {businesses.map((b) => (
        <Marker
          key={b.id}
          position={[b.lat, b.lng]}
          icon={iconFor(b.type, b.id === highlightId)}
          zIndexOffset={b.id === highlightId ? 1000 : 0}
          title={b.name}
        >
          <Popup>
            <div className="pop">
              <small>{businessZh[b.type]}</small>
              <strong>{b.name}</strong>
              <span>{b.city}{b.geoPrecision === 'city' ? '（城市级位置）' : ''}</span>
              <Link to={`/business/${b.id}`}>详情与周边 →</Link>
            </div>
          </Popup>
        </Marker>
      ))}
      <RaiseSelected key={`raise:${layerKey}`} geo={geoRef} selected={selectedZone} />
      <FitTo data={zones} selected={selectedZone} />
    </MapContainer>
  );
}
