export interface Waterway {
  id: number;
  name: string;
  kind: 'river' | 'stream';
  intermittent: boolean;
  points: [number, number][];
}

export type WaterwayTrackPoint = readonly [lat: number, lng: number, ...extra: unknown[]];
export type WaterwayBounds = readonly [south: number, west: number, north: number, east: number];

export function parseWaterways(value: unknown): Waterway[] {
  const data = value as {elements?: unknown[]; remark?: string};
  if (!data || !Array.isArray(data.elements) || data.remark) throw new Error('Incomplete waterway response');
  const result = new Map<number, Waterway>();
  for (const item of data.elements) {
    const way = item as {id?: number; type?: string; tags?: Record<string, string>; geometry?: {lat: number; lon: number}[]};
    if (!way || way.type !== 'way' || !Number.isSafeInteger(way.id) || !Array.isArray(way.geometry)) continue;
    const kind = way.tags?.waterway;
    if (kind !== 'river' && kind !== 'stream') continue;
    // Reject malformed geometry instead of bridging across missing coordinates.
    if (way.geometry.length < 2 || way.geometry.some(p => !p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon) || Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180)) continue;
    result.set(way.id!, {id:way.id!, kind, name:String(way.tags?.['name:zh'] || way.tags?.name || '').slice(0, 160),
      intermittent:way.tags?.intermittent === 'yes' || (!!way.tags?.seasonal && way.tags.seasonal !== 'no'),
      points:way.geometry.map(p => [p.lat, p.lon])});
  }
  return Array.from(result.values());
}

function validatedBounds(bounds: readonly number[]): WaterwayBounds {
  const [south, west, north, east] = bounds;
  if (bounds.length !== 4 || !bounds.every(Number.isFinite) || south >= north || west >= east || south < -90 || north > 90 || west < -180 || east > 180 || north - south > 0.25 || east - west > 0.25) throw new Error('Zoom in to a smaller area');
  return [south, west, north, east];
}

/** Builds small query windows along every trail instead of querying one large group rectangle. */
export function waterwayBoundsForTracks(
  tracks: readonly (readonly WaterwayTrackPoint[])[],
  options: {bufferKm?: number; maxBoxes?: number} = {},
): WaterwayBounds[] {
  const bufferKm = Math.min(Math.max(options.bufferKm ?? 2, 0.2), 5);
  const maxBoxes = Math.min(Math.max(Math.floor(options.maxBoxes ?? 16), 1), 32);
  const tileSize = 0.12;
  const cells = new Map<string, {row: number; column: number}>();

  const addPoint = (lat: number, lng: number): void => {
    if(!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return;
    const row = Math.min(Math.ceil(180 / tileSize) - 1, Math.floor((lat + 90) / tileSize));
    const column = Math.min(Math.ceil(360 / tileSize) - 1, Math.floor((lng + 180) / tileSize));
    cells.set(`${row}:${column}`, {row, column});
    if(cells.size > maxBoxes) throw new Error('Trail group covers too many waterway areas');
  };

  for(const track of tracks) {
    let previous: WaterwayTrackPoint | null = null;
    for(const point of track) {
      const lat = Number(point?.[0]);
      const lng = Number(point?.[1]);
      if(!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
        previous = null;
        continue;
      }
      addPoint(lat, lng);
      if(previous) {
        const latDelta = lat - previous[0];
        const lngDelta = ((lng - previous[1] + 540) % 360) - 180;
        const steps = Math.min(50, Math.ceil(Math.max(Math.abs(latDelta), Math.abs(lngDelta)) / (tileSize / 2)));
        for(let step = 1; step < steps; step += 1) {
          addPoint(previous[0] + latDelta * step / steps, ((previous[1] + lngDelta * step / steps + 540) % 360) - 180);
        }
      }
      previous = point;
    }
  }
  if(!cells.size) throw new Error('Active group has no valid track points');

  return Array.from(cells.values())
    .sort((left, right) => left.row - right.row || left.column - right.column)
    .map(({row, column}) => {
      const southBase = row * tileSize - 90;
      const westBase = column * tileSize - 180;
      const latitude = southBase + tileSize / 2;
      const latPadding = bufferKm / 111;
      const longitudeScale = Math.max(Math.cos(latitude * Math.PI / 180), 0.3);
      const lngPadding = Math.min(bufferKm / (111 * longitudeScale), 0.06);
      return validatedBounds([
        Math.max(-90, southBase - latPadding),
        Math.max(-180, westBase - lngPadding),
        Math.min(90, southBase + tileSize + latPadding),
        Math.min(180, westBase + tileSize + lngPadding),
      ]);
    });
}

export function waterwayQueryForBounds(boundsList: readonly (readonly number[])[]): string {
  if(!boundsList.length || boundsList.length > 32) throw new Error('Invalid waterway query area count');
  const clauses = boundsList.map(bounds => {
    const valid = validatedBounds(bounds);
    return `way["waterway"~"^(river|stream)$"](${valid.join(',')});`;
  });
  return `[out:json][timeout:25];(${clauses.join('')});out geom;`;
}

export function waterwayQuery(bounds: readonly number[]): string {
  return waterwayQueryForBounds([bounds]);
}
