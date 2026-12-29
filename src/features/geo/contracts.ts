import {waterwayQueryForBounds, type Waterway, type WaterwayBounds} from '../../core/waterways.ts';
import type {CampWeatherForecast, CampWeatherLocation} from '../../core/weather.ts';

export const GEO_API_VERSION = 1;
export const GEO_LIMITS = {maxBoxes:16, maxRows:3000, maxResponseBytes:4_000_000} as const;
export type GeoErrorCode = 'invalid' | 'timeout' | 'rate-limit' | 'unavailable' | 'too-large';

export class GeoServiceError extends Error {
  readonly code: GeoErrorCode;
  constructor(code: GeoErrorCode, message: string = code) { super(message); this.code = code; }
}

export interface GeoCapabilities {
  version: 1;
  waterways: boolean;
  weather: boolean;
  limits: typeof GEO_LIMITS;
}

export interface WaterwaysResponse {
  version: 1;
  source: 'OpenStreetMap';
  fetchedAt: string;
  bounds: WaterwayBounds[];
  rows: Waterway[];
}

/** Canonical coordinates without changing the requested coverage. */
export function normalizeWaterwayBounds(value: unknown): WaterwayBounds[] {
  if(!Array.isArray(value) || !value.length || value.length > GEO_LIMITS.maxBoxes ||
    !value.every(row => Array.isArray(row) && row.length === 4 && row.every(v => typeof v === 'number' && Number.isFinite(v)))) {
    throw new GeoServiceError('invalid');
  }
  try { waterwayQueryForBounds(value); } catch { throw new GeoServiceError('invalid'); }
  const unique = new Map(value.map(row => [row.join(','), row as WaterwayBounds]));
  return [...unique.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([,row]) => row);
}

export function normalizeWeatherLocation(value: {lat: unknown; lng: unknown; elevationM?: unknown}): CampWeatherLocation {
  const {lat, lng, elevationM} = value;
  if(typeof lat !== 'number' || !Number.isFinite(lat) || Math.abs(lat) > 90 ||
    typeof lng !== 'number' || !Number.isFinite(lng) || Math.abs(lng) > 180 ||
    (elevationM !== undefined && (typeof elevationM !== 'number' || !Number.isFinite(elevationM) || elevationM < -500 || elevationM > 10000))) {
    throw new GeoServiceError('invalid');
  }
  return {lat, lng, ...(typeof elevationM === 'number' ? {elevationM} : {})};
}

export function validateWaterwaysResponse(value: unknown, expected: readonly WaterwayBounds[]): WaterwaysResponse {
  const data = value as WaterwaysResponse;
  if(!data || data.version !== 1 || data.source !== 'OpenStreetMap' || !Number.isFinite(Date.parse(data.fetchedAt)) ||
    JSON.stringify(normalizeWaterwayBounds(data.bounds)) !== JSON.stringify(normalizeWaterwayBounds(expected)) ||
    !Array.isArray(data.rows) || data.rows.length > GEO_LIMITS.maxRows) throw new GeoServiceError('unavailable');
  const ids = new Set<number>();
  for(const row of data.rows) {
    if(!row || !Number.isSafeInteger(row.id) || ids.has(row.id) || (row.kind !== 'river' && row.kind !== 'stream') ||
      typeof row.name !== 'string' || row.name.length > 160 || typeof row.intermittent !== 'boolean' ||
      !Array.isArray(row.points) || row.points.length < 2 || !row.points.every(point => Array.isArray(point) && point.length === 2 &&
        point.every((coordinate,index) => typeof coordinate === 'number' && Number.isFinite(coordinate) && Math.abs(coordinate) <= (index ? 180 : 90)))) {
      throw new GeoServiceError('unavailable');
    }
    ids.add(row.id);
  }
  return data;
}

export function validateWeatherResponse(value: unknown, location: CampWeatherLocation): CampWeatherForecast {
  const forecast = value as CampWeatherForecast;
  const numbers = (row:object, keys:readonly string[]) => keys.every(key => {
    const field = (row as Record<string,unknown>)[key];
    return field === null || typeof field === 'number' && Number.isFinite(field);
  });
  const dailyFields=['temperatureMinC','temperatureMaxC','precipitationProbabilityPercent','precipitationMm','snowfallCm','windSpeedMaxKmh','windGustMaxKmh'];
  const hourlyFields=['temperatureC','precipitationProbabilityPercent','precipitationMm','rainMm','snowfallCm','windSpeedKmh','windGustKmh'];
  const currentFields=['temperatureC','apparentTemperatureC','windSpeedKmh','windGustKmh'];
  if(!forecast || !forecast.location || !Number.isFinite(forecast.location.lat) || !Number.isFinite(forecast.location.lng) ||
    Math.abs(forecast.location.lat - location.lat) > .00001 || Math.abs(forecast.location.lng - location.lng) > .00001 ||
    !Number.isFinite(Date.parse(forecast.fetchedAt)) || typeof forecast.timezone !== 'string' || typeof forecast.timezoneAbbreviation !== 'string' ||
    !numbers(forecast,['modelElevationM']) || !Array.isArray(forecast.days) || !forecast.days.length || !Array.isArray(forecast.hours) ||
    forecast.days.length > 16 || forecast.hours.length > 24*17 ||
    !forecast.days.every(day => day && typeof day.date === 'string' && Number.isFinite(day.weatherCode) && numbers(day,dailyFields)) ||
    !forecast.hours.every(hour => hour && typeof hour.time === 'string' && Number.isFinite(hour.weatherCode) && numbers(hour,hourlyFields)) ||
    (forecast.current !== null && (!forecast.current || typeof forecast.current.time !== 'string' || !Number.isFinite(forecast.current.weatherCode) || !numbers(forecast.current,currentFields)))) {
    throw new GeoServiceError('unavailable');
  }
  return {...forecast, location};
}

export function geoErrorFromHttp(status: number): GeoServiceError {
  return new GeoServiceError(status === 429 ? 'rate-limit' : status === 504 ? 'timeout' : status === 413 ? 'too-large' : status === 400 ? 'invalid' : 'unavailable');
}

export async function readBoundedJson(response: Response, maxBytes: number): Promise<unknown> {
  if(!response.ok) throw geoErrorFromHttp(response.status);
  if(Number(response.headers.get('content-length')) > maxBytes) throw new GeoServiceError('too-large');
  const reader = response.body?.getReader();
  if(!reader) throw new GeoServiceError('unavailable');
  let bytes = 0;
  let text = '';
  const decoder = new TextDecoder();
  try {
    while(true) {
      const {done,value} = await reader.read();
      if(done) break;
      bytes += value.byteLength;
      if(bytes > maxBytes) { await reader.cancel(); throw new GeoServiceError('too-large'); }
      text += decoder.decode(value, {stream:true});
    }
    return JSON.parse(text + decoder.decode());
  } finally { reader.releaseLock(); }
}
