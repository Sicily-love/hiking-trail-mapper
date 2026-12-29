import {GeoServiceError, readBoundedJson} from '../features/geo/contracts.ts';
import {parseWaterways, waterwayQueryForBounds, type Waterway, type WaterwayBounds} from '../core/waterways.ts';

const RESPONSE_LIMIT = 4_000_000;
const CACHE_TTL = 7 * 86_400_000;
const CACHE_LIMIT = 8;
const CACHE_KEY = 'ors-waterways-cache-v1';
const LEGACY_CACHE_KEY = 'ors-waterways-test-cache';

import type {GeoDataProvider, WaterwayCacheEntry, WaterwayCacheStore} from '../features/waterways/ports.ts';

export function createOverpassWaterwayClient(fetcher: typeof fetch): GeoDataProvider {
  return Object.freeze({
    async queryWaterways(bounds: readonly WaterwayBounds[], signal: AbortSignal): Promise<Waterway[]> {
      const query = waterwayQueryForBounds(bounds);
      const response = await fetcher('https://overpass.private.coffee/api/interpreter', {
        method:'POST',
        body:new URLSearchParams({data:query}),
        signal,
      });
      const rows = parseWaterways(await readBoundedJson(response, RESPONSE_LIMIT));
      if(rows.length > 3000) throw new GeoServiceError('too-large');
      return rows;
    },
  });
}

export function createWaterwayCacheStore(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null, now = Date.now): WaterwayCacheStore {
  const read = (): WaterwayCacheEntry[] => {
    if(!storage) return [];
    try {
      const current = JSON.parse(storage.getItem(CACHE_KEY) || 'null');
      if(Array.isArray(current?.entries)) {
        return current.entries
          .filter((entry: WaterwayCacheEntry) => entry && typeof entry.key === 'string' && Array.isArray(entry.rows) && now() - Number(entry.time) < CACHE_TTL)
          .map((entry: WaterwayCacheEntry) => ({...entry, key:normalizeKey(entry.key), rows:parseWaterways({elements:entry.rows.map(rowToElement)})})).slice(0, CACHE_LIMIT);
      }
      const legacy = JSON.parse(storage.getItem(LEGACY_CACHE_KEY) || 'null');
      if(legacy?.key && Array.isArray(legacy.rows) && now() - Number(legacy.time) < CACHE_TTL) {
        const entry = {key:normalizeKey(String(legacy.key)), rows:parseWaterways({elements:legacy.rows.map(rowToElement)}), time:Number(legacy.time)};
        return [entry];
      }
    } catch {
      return [];
    }
    return [];
  };
  let cached = read();
  return Object.freeze({
    entries:() => { cached = cached.filter(entry => now() - entry.time < CACHE_TTL); return [...cached]; },
    put(entry: WaterwayCacheEntry): void {
      cached = [entry, ...cached.filter(candidate => candidate.key !== entry.key && now() - candidate.time < CACHE_TTL)].slice(0, CACHE_LIMIT);
      while(cached.length > 1 && JSON.stringify(cached).length > 12_000_000) cached.pop();
      try { storage?.setItem(CACHE_KEY, JSON.stringify({entries:cached})); storage?.removeItem(LEGACY_CACHE_KEY); } catch {}
    },
  });
}

function rowToElement(row: Waterway) {
  return {
    type:'way',
    id:row.id,
    tags:{waterway:row.kind, name:row.name, intermittent:row.intermittent ? 'yes' : 'no'},
    geometry:row.points.map(([lat, lon]) => ({lat, lon})),
  };
}

function normalizeKey(key: string): string {
  return key.startsWith('group:') ? 'waterways:v1:' + key.slice(key.lastIndexOf(':') + 1) : key;
}
