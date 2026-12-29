import type {ProjectRepository} from '../features/storage/project-repository.ts';
import type {PersistedStorageSnapshot, StorageTrailLike} from '../core/types.ts';

export const PROJECT_STORES = ['trails', 'project', 'trailRecords', 'trackGeometry', 'geoCache'] as const;
const KEY = 'main';
interface Manifest<TTrail extends StorageTrailLike> {
  revision: number;
  ids: string[];
  snapshot: Omit<PersistedStorageSnapshot<TTrail>, 'trails'>;
}
interface Fingerprint {metadata: string; geometry: string}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function complete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error || new Error('Project transaction aborted'));
    transaction.onerror = () => reject(transaction.error || new Error('Project transaction failed'));
  });
}

function fingerprint(trail: StorageTrailLike): Fingerprint {
  const {track, track_breaks, _descCum, ...metadata} = trail;
  const geometry = {track, track_breaks, _descCum};
  return {metadata:JSON.stringify(metadata), geometry:JSON.stringify(geometry)};
}

/** Transactional per-trail storage. The old trails/main record is retained as a recovery checkpoint. */
export function createIndexedDbProjectRepository<TTrail extends StorageTrailLike & {id:string}>(): ProjectRepository<TTrail> {
  let revision: number | null = null;
  let stored = new Map<string, Fingerprint>();
  let tail: Promise<unknown> = Promise.resolve();
  const serial = <T>(run: () => Promise<T>): Promise<T> => {
    const operation = tail.then(run);
    tail = operation.catch(() => {});
    return operation;
  };
  const read = (db: IDBDatabase) => serial(async () => {
    const tx = db.transaction(['trails', 'project', 'trailRecords', 'trackGeometry'], 'readonly');
    const done = complete(tx);
    void done.catch(() => {});
    // Queue requests while the transaction remains active.
    const manifest = await result(tx.objectStore('project').get(KEY)) as Manifest<TTrail> | undefined;
    if(!manifest) {
      const legacy = await result(tx.objectStore('trails').get(KEY)) as PersistedStorageSnapshot<TTrail> | undefined;
      await done;
      revision = 0; stored.clear();
      return legacy;
    }
    const records = await Promise.all(manifest.ids.map(async id => {
      const [metadata, geometry] = await Promise.all([
        result(tx.objectStore('trailRecords').get(id)), result(tx.objectStore('trackGeometry').get(id)),
      ]);
      if(!metadata || !geometry) throw new Error('Incomplete stored project: ' + id);
      return {...metadata, ...geometry} as TTrail;
    }));
    await done;
    stored = new Map(records.map(trail => [trail.id, fingerprint(trail)]));
    revision = manifest.revision;
    return {...manifest.snapshot, trails:records};
  });
  const write = (db: IDBDatabase, snapshot: PersistedStorageSnapshot<TTrail>) => {
    // Snapshot the inputs before asynchronous DB work; later edits get the next transaction.
    const {trails = [], ...workspace} = snapshot;
    const records = trails.map(trail => ({id:trail.id, hash:fingerprint(trail)}));
    const nextSnapshot = structuredClone(workspace);
    return serial(async () => {
      const tx = db.transaction(['project', 'trailRecords', 'trackGeometry'], 'readwrite');
      const done = complete(tx);
      void done.catch(() => {});
      const manifestStore = tx.objectStore('project');
      const metadataStore = tx.objectStore('trailRecords');
      const geometryStore = tx.objectStore('trackGeometry');
      try {
        const manifest = await result(manifestStore.get(KEY)) as Manifest<TTrail> | undefined;
        const actualRevision = manifest?.revision ?? 0;
        if(revision !== null && actualRevision !== revision) throw new Error('Project was changed in another tab; export a backup and reload.');
        if(revision === null && manifest) throw new Error('Load existing project before saving.');
        const next = new Map<string, Fingerprint>();
        for(const record of records) {
          if(next.has(record.id)) throw new Error('Duplicate trail id: ' + record.id);
          const previous = stored.get(record.id);
          // String fingerprints are immutable, so the committed values represent this save.
          if(previous?.metadata !== record.hash.metadata) metadataStore.put(JSON.parse(record.hash.metadata), record.id);
          if(previous?.geometry !== record.hash.geometry) geometryStore.put(JSON.parse(record.hash.geometry), record.id);
          next.set(record.id, record.hash);
        }
        for(const id of manifest?.ids || []) {
          if(!next.has(id)) { metadataStore.delete(id); geometryStore.delete(id); }
        }
        manifestStore.put({revision:actualRevision + 1, ids:records.map(record => record.id), snapshot:nextSnapshot}, KEY);
        await done;
        stored = next;
        revision = actualRevision + 1;
      } catch(error) {
        try { tx.abort(); } catch {}
        await done.catch(() => {});
        throw error;
      }
    });
  };
  return {read, write, clear:db => write(db, {trails:[]})};
}
