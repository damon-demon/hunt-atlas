export type LatLng = [number, number];

export function haversineMiles(a: LatLng, b: LatLng): number {
  const R = 3958.8;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function nearest<T extends { lat: number; lng: number }>(
  items: T[],
  from: LatLng,
  { radiusMiles = Infinity, limit = Infinity }: { radiusMiles?: number; limit?: number } = {},
): { item: T; miles: number }[] {
  return items
    .map((item) => ({ item, miles: haversineMiles(from, [item.lat, item.lng]) }))
    .filter((x) => x.miles <= radiusMiles)
    .sort((a, b) => a.miles - b.miles)
    .slice(0, limit);
}
