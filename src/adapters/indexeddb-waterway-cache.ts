import type {WaterwayCacheEntry, WaterwayCacheStore} from '../features/waterways/ports.ts';
import {executeIndexedDbOperation, openIndexedDbDatabase} from './indexed-db.ts';
import {PROJECT_STORES} from './project-repository.ts';
import {createWaterwayCacheStore} from './overpass-waterways.ts';

/** Keeps the synchronous UI lookup backed by IndexedDB when it is available. */
export function createIndexedDbWaterwayCache(factory: IDBFactory | undefined, legacy: Storage | null, onError: (error:unknown)=>void) {
  const initial = createWaterwayCacheStore(legacy);
  const memory = createWaterwayCacheStore(null);
  for(const entry of [...initial.entries()].reverse()) memory.put(entry);
  let database: IDBDatabase | null = null;
  let disposed = false;
  let queue = Promise.resolve();
  const persist = () => {
    if(!database || disposed) return;
    const db = database;
    const entries = memory.entries();
    queue = queue.then(async () => {
      await executeIndexedDbOperation(db, {kind:'write', mode:'readwrite', storeName:'geoCache', key:'waterways', value:entries});
    }).catch(onError);
  };
  const ready = openIndexedDbDatabase(factory, 'hiking_trail_db', 2, PROJECT_STORES).then(async db => {
    if(disposed) { db.close(); return; }
    database = db;
    const previous = await executeIndexedDbOperation<WaterwayCacheEntry[]>(db, {kind:'read', mode:'readonly', storeName:'geoCache', key:'waterways'});
    if(disposed) return;
    const combined = new Map<string, WaterwayCacheEntry>();
    for(const entry of [...(previous || []), ...memory.entries()]) {
      if(!entry || typeof entry.key !== 'string' || !Array.isArray(entry.rows) || !Number.isFinite(entry.time)) continue;
      if((combined.get(entry.key)?.time ?? -Infinity) < entry.time) combined.set(entry.key, entry);
    }
    for(const entry of [...combined.values()].sort((a,b) => a.time-b.time)) memory.put(entry);
    persist();
  }).catch(onError);
  const cache: WaterwayCacheStore = {
    entries:memory.entries,
    put(entry) { memory.put(entry); if(database) persist(); else initial.put(entry); },
  };
  return {cache, ready, dispose() { disposed = true; void queue.then(() => database?.close()); }};
}
