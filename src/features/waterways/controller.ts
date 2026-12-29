import {GeoServiceError} from '../geo/contracts.ts';
import {parseWaterways, waterwayBoundsForTracks, type Waterway, type WaterwayBounds, type WaterwayTrackPoint} from '../../core/waterways.ts';
import type {GeoDataProvider, WaterwayCacheStore, WaterwayRenderModel} from './ports.ts';

export type WaterwayStatus = 'idle' | 'hidden' | 'visible' | 'loading' | 'loaded' | 'empty' | 'no-group' | 'too-wide' | 'cooldown' | 'error' | 'timeout' | 'rate-limit' | 'unavailable' | 'too-large' | 'restored' | 'import-error';
export interface WaterwaysSnapshot extends WaterwayRenderModel {
  loading: boolean;
  autoLoad: boolean;
  status: WaterwayStatus;
  statusGroup?: string;
}
export interface WaterwaysControllerOptions {
  activeGroupName(): string | null;
  activeGroupTracks(): readonly (readonly WaterwayTrackPoint[])[];
  cache: WaterwayCacheStore;
  client: GeoDataProvider;
  now?: () => number;
  setTimeout?: Window['setTimeout'];
  clearTimeout?: Window['clearTimeout'];
}
interface Coverage {group: string; key: string; bounds: WaterwayBounds[]}

export function createWaterwaysController(options: WaterwaysControllerOptions) {
  const now = options.now ?? Date.now;
  const schedule = options.setTimeout ?? globalThis.setTimeout.bind(globalThis);
  const cancel = options.clearTimeout ?? globalThis.clearTimeout.bind(globalThis);
  const listeners = new Set<(snapshot: WaterwaysSnapshot) => void>();
  let state: WaterwaysSnapshot = {enabled:false, loading:false, autoLoad:false, opacity:.85, rows:[], showNames:true, status:'idle'};
  let coverage: Coverage | null = null;
  let request: AbortController | null = null;
  let retryTimer: number | null = null;
  let generation = 0;
  let lastRequest = -Infinity;
  let disposed = false;
  let imported = false;

  const publish = (patch: Partial<WaterwaysSnapshot>) => {
    if(disposed) return;
    state = Object.freeze({...state, ...patch});
    listeners.forEach(listener => listener(state));
  };
  const interrupt = () => {
    generation += 1;
    request?.abort(); request = null;
    if(retryTimer !== null) cancel(retryTimer);
    retryTimer = null;
  };
  const resolveCoverage = (): Coverage | null => {
    const group = options.activeGroupName();
    const tracks = options.activeGroupTracks();
    if(!group || !tracks.length) return null;
    const bounds = waterwayBoundsForTracks(tracks, {bufferKm:2, maxBoxes:16});
    const key = 'waterways:v1:' + bounds.map(box => box.map(value => value.toFixed(5)).join(',')).join('|');
    return {group, key, bounds};
  };
  const cachedRows = (target: Coverage) => options.cache.entries().find(entry => entry.key === target.key)?.rows;

  const load = async (force: boolean): Promise<void> => {
    if(disposed || !coverage || request) return;
    const target = coverage;
    const cached = cachedRows(target);
    if(!force && cached) {
      publish({rows:cached, status:cached.length ? 'loaded' : 'empty', statusGroup:target.group});
      return;
    }
    const wait = 10_000 - (now() - lastRequest);
    if(wait > 0) {
      publish({status:'cooldown', statusGroup:target.group});
      if(!force && state.autoLoad && retryTimer === null) retryTimer = schedule(() => { retryTimer = null; void load(false); }, wait);
      return;
    }
    const abort = new AbortController();
    request = abort;
    const epoch = ++generation;
    lastRequest = now();
    publish({loading:true, status:'loading', statusGroup:target.group});
    const timer = schedule(() => abort.abort(), 25_000);
    try {
      const rows = await options.client.queryWaterways(target.bounds, abort.signal, {force});
      if(epoch !== generation || disposed) return;
      if(abort.signal.aborted) throw new Error('Waterway request timed out');
      options.cache.put({key:target.key, rows, time:now()});
      publish({rows, status:rows.length ? 'loaded' : 'empty', statusGroup:target.group});
    } catch(error) {
      const status = abort.signal.aborted ? 'timeout' : error instanceof GeoServiceError && error.code !== 'invalid' ? error.code : 'error';
      if(epoch === generation) publish({status, statusGroup:target.group});
    } finally {
      cancel(timer);
      if(epoch === generation) { request = null; publish({loading:false}); }
    }
  };

  const syncActiveGroup = (auto = true): void => {
    if(disposed) return;
    let next: Coverage | null;
    let invalid = false;
    try { next = resolveCoverage(); } catch { next = null; invalid = true; }
    if(next?.key === coverage?.key && next?.group === coverage?.group && !invalid) return;
    interrupt();
    coverage = next;
    imported = false;
    const cached = next && cachedRows(next);
    publish({loading:false, rows:cached || [], statusGroup:next?.group,
      status:invalid ? 'too-wide' : cached ? 'restored' : state.enabled ? 'idle' : 'hidden'});
    if(auto && next && state.enabled && state.autoLoad && !cached) void load(false);
  };

  return Object.freeze({
    snapshot:() => state,
    subscribe(listener: (snapshot: WaterwaysSnapshot) => void) { listeners.add(listener); listener(state); return () => listeners.delete(listener); },
    syncActiveGroup,
    restoreCachedGroup() {
      if(disposed || request || imported || !coverage) return;
      const rows = cachedRows(coverage);
      if(rows) publish({rows, status:'restored', statusGroup:coverage.group});
    },
    setEnabled(enabled: boolean) {
      if(!enabled) interrupt();
      publish({enabled, loading:enabled && state.loading, status:enabled ? (state.rows.length ? 'visible' : 'idle') : 'hidden'});
      if(enabled && state.autoLoad && !imported) void load(false);
    },
    setAutoLoad(autoLoad: boolean) { publish({autoLoad}); if(autoLoad && state.enabled && !imported) void load(false); },
    setOpacity(opacity: number) { publish({opacity:Math.min(1, Math.max(.25, opacity))}); },
    setShowNames(showNames: boolean) { publish({showNames}); },
    async loadActiveGroup() {
      syncActiveGroup(false);
      if(!coverage) { publish({status:state.status === 'too-wide' ? 'too-wide' : 'no-group'}); return; }
      if(imported) { imported = false; publish({rows:cachedRows(coverage) || []}); }
      publish({enabled:true});
      await load(true);
    },
    importValue(value: unknown) {
      try {
        const rows = parseWaterways(value);
        if(!rows.length || rows.length > 3000) throw new Error('No usable waterways');
        interrupt(); imported = true;
        publish({enabled:true, loading:false, rows, status:'loaded'});
        return true;
      } catch { publish({status:'import-error'}); return false; }
    },
    destroy() { disposed = true; interrupt(); listeners.clear(); },
  });
}
export type WaterwaysController = ReturnType<typeof createWaterwaysController>;
