import {GeoServiceError} from '../src/features/geo/contracts.ts';

interface Entry<T> {value:T; expiresAt:number; bytes:number}

/** Shared requests have a bounded deadline and memory budget, independent of individual callers. */
export function createQueryCache<T>(options:{ttlMs:number; maxBytes:number; maxEntries:number; concurrency:number; timeoutMs:number; now?:()=>number}) {
  const now = options.now ?? Date.now;
  const cached = new Map<string, Entry<T>>();
  const pending = new Map<string, Promise<T>>();
  let bytes = 0;
  let closed = false;
  const aborters = new Set<AbortController>();
  const remove = (key:string) => {
    bytes -= cached.get(key)?.bytes ?? 0;
    cached.delete(key);
  };
  const query = (key:string, load:(signal:AbortSignal)=>Promise<T>, force=false): Promise<T> => {
    if(closed) return Promise.reject(new GeoServiceError('unavailable'));
    const inFlight = pending.get(key);
    if(inFlight) return inFlight;
    for(const [id, entry] of cached) if(entry.expiresAt <= now()) remove(id);
    const hit = cached.get(key);
    if(hit && !force) { cached.delete(key); cached.set(key,hit); return Promise.resolve(hit.value); }
    if(pending.size >= options.concurrency) return Promise.reject(new GeoServiceError('rate-limit'));
    const aborter = new AbortController();
    aborters.add(aborter);
    let timer:ReturnType<typeof setTimeout>;
    const timeout = new Promise<never>((_resolve,reject) => {
      timer = setTimeout(() => { aborter.abort(); reject(new GeoServiceError('timeout')); }, options.timeoutMs);
    });
    const task = Promise.race([Promise.resolve().then(() => load(aborter.signal)), timeout]).then(value => {
      const size = Buffer.byteLength(JSON.stringify(value));
      if(size > options.maxBytes) throw new GeoServiceError('too-large');
      if(!closed) {
        remove(key);
        cached.set(key,{value, bytes:size, expiresAt:now()+options.ttlMs});
        bytes += size;
        while(bytes > options.maxBytes || cached.size > options.maxEntries) remove(cached.keys().next().value!);
      }
      return value;
    }).finally(() => { clearTimeout(timer); pending.delete(key); aborters.delete(aborter); });
    pending.set(key,task);
    return task;
  };
  return {query, close() { closed=true; for(const aborter of aborters) aborter.abort(); cached.clear(); bytes=0; }};
}
