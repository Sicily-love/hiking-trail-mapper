import {
  buildOpenMeteoForecastUrl,
  parseOpenMeteoForecast,
  type CampWeatherForecast,
  type CampWeatherLocation,
} from '../core/weather.ts';

export interface CampWeatherLoadOptions {
  force?: boolean;
  signal?: AbortSignal;
}

export interface CampWeatherClient {
  load(location: CampWeatherLocation, options?: CampWeatherLoadOptions): Promise<CampWeatherForecast>;
  clear(): void;
}

export interface CampWeatherClientOptions {
  fetcher?: typeof fetch;
  now?: () => number;
  cacheTtlMs?: number;
  forecastDays?: number;
}

interface CachedForecast {
  expiresAt: number;
  value: CampWeatherForecast;
}

const DEFAULT_CACHE_TTL_MS = 30 * 60 * 1000;

/** Fetches point forecasts without exposing credentials and keeps a small in-memory cache. */
export function createCampWeatherClient(options: CampWeatherClientOptions = {}): CampWeatherClient {
  const fetcher = options.fetcher || ((input, init) => globalThis.fetch(input, init));
  const now = options.now || Date.now;
  const cacheTtlMs = Math.max(0, options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS);
  const forecastDays = options.forecastDays ?? 7;
  const cache = new Map<string, CachedForecast>();

  const load = async (
    location: CampWeatherLocation,
    loadOptions: CampWeatherLoadOptions = {},
  ): Promise<CampWeatherForecast> => {
    const url = buildOpenMeteoForecastUrl(location, forecastDays);
    const cached = cache.get(url);
    if(!loadOptions.force && cached && cached.expiresAt > now()) return cached.value;

    const response = await fetcher(url, {
      method:'GET',
      signal:loadOptions.signal,
      cache:loadOptions.force ? 'reload' : 'default',
    });
    if(!response.ok) throw new Error(`Weather request failed with HTTP ${response.status}`);
    const value = parseOpenMeteoForecast(await response.json(), location, new Date(now()));
    cache.set(url, {expiresAt:now() + cacheTtlMs, value});
    return value;
  };

  return Object.freeze({load, clear:() => cache.clear()});
}
