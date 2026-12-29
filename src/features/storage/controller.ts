import type {ProjectRepository} from './project-repository.ts';
import type { RuntimeContext } from '../../app/runtime/context.ts';
import {
  buildStorageDeleteOperation,
  buildStorageReadOperation,
  buildStorageWriteOperation,
  restoreStorageSnapshot,
} from '../../core/storage.ts';
import type {
  IndexedDbStorageOperation,
  PersistedStorageSnapshot,
  RestoredStorageState,
  StorageTrailLike,
} from '../../core/types.ts';

export type StorageControllerEvent<TTrail extends StorageTrailLike = StorageTrailLike> =
  | {type:'storage.saved'; trailCount: number}
  | {type:'storage.loaded'; trailCount: number}
  | {type:'storage.cleared'}
  | {type:'storage.quota-exceeded'; trailCount: number; error: unknown}
  | {type:'storage.unavailable'; error: unknown}
  | {type:'storage.failed'; operation: 'load' | 'clear' | 'save'; error: unknown}
  | {type:'storage.snapshot'; snapshot: RestoredStorageState<TTrail>};

export interface StorageControllerDependencies<TTrail extends StorageTrailLike & {id: string}> {
  repository?: ProjectRepository<TTrail>;
  openDatabase: () => Promise<IDBDatabase>;
  execute: <T>(db: IDBDatabase, operation: IndexedDbStorageOperation<T>) => Promise<T | undefined>;
  onEvent?: (event: StorageControllerEvent<TTrail>) => void;
  setTimer?: (callback: () => void, delayMs: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (handle: ReturnType<typeof setTimeout>) => void;
  saveDelayMs?: number;
  storeName?: string;
  dataKey?: string;
}

export interface StorageController<TTrail extends StorageTrailLike & {id: string}> {
  readonly available: boolean;
  readonly status: 'idle' | 'dirty' | 'saving' | 'saved' | 'failed';
  open: () => Promise<IDBDatabase>;
  scheduleSave: () => void;
  flush: () => Promise<boolean>;
  load: (currentActiveGroup?: string | null) => Promise<RestoredStorageState<TTrail> | null>;
  clear: () => Promise<boolean>;
  dispose: () => void;
}

function isQuotaError(error: unknown): boolean {
  return (typeof DOMException !== 'undefined' && error instanceof DOMException)
    ? error.name === 'QuotaExceededError'
    : !!error && typeof error === 'object' && 'name' in error && error.name === 'QuotaExceededError';
}

/** Owns IndexedDB lifecycle and snapshot persistence without DOM dependencies. */
export function createStorageController<TTrail extends StorageTrailLike & {id: string}>(
  context: RuntimeContext<TTrail>,
  dependencies: StorageControllerDependencies<TTrail>,
): StorageController<TTrail> {
  const emit = (event: StorageControllerEvent<TTrail>): void => dependencies.onEvent?.(event);
  const setTimer = dependencies.setTimer || ((callback, delayMs) => setTimeout(callback, delayMs));
  const clearTimer = dependencies.clearTimer || (handle => clearTimeout(handle));
  const config = {storeName:dependencies.storeName, dataKey:dependencies.dataKey};
  const saveDelayMs = dependencies.saveDelayMs ?? 300;
  let databasePromise: Promise<IDBDatabase> | null = null;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let available = true;
  let status: StorageController<TTrail>['status'] = 'idle';
  let saveGeneration = 0;
  let disposed = false;

  const open = (): Promise<IDBDatabase> => {
    if(disposed) return Promise.reject(new Error('StorageController is disposed'));
    if(!available) return Promise.reject(new Error('IndexedDB is unavailable'));
    if(!databasePromise) {
      databasePromise = dependencies.openDatabase().catch(error => {
        available = false;
        emit({type:'storage.unavailable', error});
        throw error;
      });
    }
    return databasePromise;
  };

  const flush = async (): Promise<boolean> => {
    if(disposed || !available) return false;
    const generation = ++saveGeneration;
    status = 'saving';
    if(saveTimer !== null) {
      clearTimer(saveTimer);
      saveTimer = null;
    }
    try {
      const db = await open();
      const trails = context.projectSelectors.trails();
      const operation = buildStorageWriteOperation([...trails], context.stateSelectors.snapshot(), config);
      if(dependencies.repository) {
        const project = context.projectSelectors.snapshot();
        const state = context.stateSelectors.snapshot();
        await dependencies.repository.write(db, {...operation.value!, title:project.title, calc_method:project.calc_method,
          workspace:{mode:state.mode, modeVisibleTags:Object.fromEntries(Object.entries(state.modeVisibleTags).map(([key, value]) => [key, [...value]])),
            waypointModeTags:[...state.waypointModeTags], showTrack:state.showTrack, showLabel:state.showLabel,
            showHighPoint:state.showHighPoint, baseLayer:state.baseLayer, autoGenerateEscape:state.autoGenerateEscape}});
      } else await dependencies.execute(db, operation);
      if(generation === saveGeneration) status = 'saved';
      emit({type:'storage.saved', trailCount:trails.length});
      return true;
    } catch(error) {
      if(generation === saveGeneration) status = 'failed';
      if(isQuotaError(error)) {
        emit({type:'storage.quota-exceeded', trailCount:context.projectSelectors.trailCount(), error});
      } else if(available && dependencies.repository) {
        emit({type:'storage.failed', operation:'save', error});
      } else if(available) {
        available = false;
        emit({type:'storage.unavailable', error});
      }
      return false;
    }
  };

  const scheduleSave = (): void => {
    if(disposed) return;
    saveGeneration += 1;
    status = 'dirty';
    if(saveTimer !== null) clearTimer(saveTimer);
    saveTimer = setTimer(() => {
      saveTimer = null;
      void flush();
    }, saveDelayMs);
  };

  const load = async (currentActiveGroup?: string | null): Promise<RestoredStorageState<TTrail> | null> => {
    if(disposed || !available) return null;
    try {
      const db = await open();
      const operation = buildStorageReadOperation(config);
      const snapshot = dependencies.repository ? await dependencies.repository.read(db) : await dependencies.execute<PersistedStorageSnapshot<TTrail>>(
        db,
        operation as IndexedDbStorageOperation<PersistedStorageSnapshot<TTrail>>,
      );
      const restored = restoreStorageSnapshot(snapshot, {currentActiveGroup});
      if(!restored.ok) return null;
      emit({type:'storage.snapshot', snapshot:restored});
      emit({type:'storage.loaded', trailCount:restored.trails.length});
      return restored;
    } catch(error) {
      emit({type:'storage.failed', operation:'load', error});
      return null;
    }
  };

  const clear = async (): Promise<boolean> => {
    if(disposed || !available) return false;
    try {
      const db = await open();
      if(dependencies.repository) await dependencies.repository.clear(db);
      else await dependencies.execute(db, buildStorageDeleteOperation(config));
      emit({type:'storage.cleared'});
      return true;
    } catch(error) {
      emit({type:'storage.failed', operation:'clear', error});
      return false;
    }
  };

  const dispose = (): void => {
    if(disposed) return;
    disposed = true;
    if(saveTimer !== null) clearTimer(saveTimer);
    saveTimer = null;
  };

  return Object.freeze({
    get available() { return available; },
    get status() { return status; },
    open,
    scheduleSave,
    flush,
    load,
    clear,
    dispose,
  });
}
