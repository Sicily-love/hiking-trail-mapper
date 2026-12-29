import type {PersistedStorageSnapshot, StorageTrailLike} from '../../core/types.ts';

export interface ProjectRepository<TTrail extends StorageTrailLike> {
  read(db: IDBDatabase): Promise<PersistedStorageSnapshot<TTrail> | undefined>;
  write(db: IDBDatabase, snapshot: PersistedStorageSnapshot<TTrail>): Promise<void>;
  clear(db: IDBDatabase): Promise<void>;
}
