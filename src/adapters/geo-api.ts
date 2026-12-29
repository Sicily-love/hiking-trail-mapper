import {GEO_LIMITS, GeoServiceError, normalizeWaterwayBounds, normalizeWeatherLocation, readBoundedJson, validateWaterwaysResponse, validateWeatherResponse, type GeoCapabilities} from '../features/geo/contracts.ts';
import type {GeoDataProvider} from '../features/waterways/ports.ts';
import type {CampWeatherClient} from './weather.ts';

/** Configured by the hosted URL or a build-time public API base. Only HTTP(S) is accepted. */
export function resolveGeoApiBase(location:Pick<Location,'href'|'protocol'>, configured?:string): string | null {
  const raw = new URL(location.href).searchParams.get('geo-api') ?? configured;
  if(!raw?.trim()) return null;
  try {
    const url = new URL(raw, location.href);
    if(!['http:','https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || (location.protocol === 'https:' && url.protocol !== 'https:')) return null;
    return url.href.replace(/\/+$/, '');
  } catch { return null; }
}

export function createGeoApiClient(base:string, fetcher:typeof fetch) {
  const request = async (path:string, init:RequestInit, maxBytes:number) => {
    try {
      const timeout = AbortSignal.timeout(24_000);
      const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
      const response = await fetcher(`${base}${path}`, {...init, signal, credentials:'omit', redirect:'error'});
      return await readBoundedJson(response,maxBytes);
    } catch(error) {
      if(error instanceof GeoServiceError) throw error;
      if(init.signal?.aborted) throw error;
      if(error instanceof Error && error.name === 'TimeoutError') throw new GeoServiceError('timeout');
      throw new GeoServiceError('unavailable');
    }
  };
  const capabilities = async (signal?:AbortSignal):Promise<GeoCapabilities> => {
    const value = await request('/api/v1/capabilities',{signal},8192) as GeoCapabilities;
    if(value?.version !== 1 || typeof value.waterways !== 'boolean' || typeof value.weather !== 'boolean') throw new GeoServiceError('unavailable');
    return value;
  };
  const waterwayProvider:GeoDataProvider = {async queryWaterways(bounds, signal, options) {
    const normalized = normalizeWaterwayBounds(bounds);
    const value = await request('/api/v1/geo/waterways/query',{method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({bounds:normalized,refresh:!!options?.force}), signal},GEO_LIMITS.maxResponseBytes);
    return validateWaterwaysResponse(value,normalized).rows;
  }};
  const weatherClient:CampWeatherClient = {async load(location, options={}) {
    const point = normalizeWeatherLocation(location);
    const query = new URLSearchParams({lat:String(point.lat),lng:String(point.lng)});
    if(point.elevationM !== undefined) query.set('elevationM',String(point.elevationM));
    if(options.force) query.set('refresh','true');
    const value = await request('/api/v1/weather/forecast?' + query,{signal:options.signal},1_000_000);
    return validateWeatherResponse(value,location);
  },clear() { /* Server owns the shared forecast cache. */ }};
  return {capabilities, waterwayProvider, weatherClient};
}
