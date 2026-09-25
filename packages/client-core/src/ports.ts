import type {
  Entity,
  Mutation,
  MutationResult,
  VersionedEntity,
  ChangePage,
  Snapshot,
} from '@absolute/domain';

export interface LocalRecord {
  id: string;
  draft: Entity;
  base: VersionedEntity | null;
  dirty: boolean;
  pending: Mutation | null;
  conflict: { remote: VersionedEntity | null } | null;
}
export interface SyncMeta {
  workspaceId: string;
  serverUrl: string;
  generation: string;
  cursor: number;
}
export interface LocalTransaction {
  get(id: string): Promise<LocalRecord | undefined>;
  all(): Promise<LocalRecord[]>;
  put(record: LocalRecord): Promise<void>;
  meta(): Promise<SyncMeta | undefined>;
  setMeta(meta: SyncMeta): Promise<void>;
}
export interface LocalNoteStore {
  transaction<T>(operation: (tx: LocalTransaction) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
export interface SyncTransport {
  pull(cursor: number, generation: string): Promise<ChangePage>;
  push(mutation: Mutation, generation: string): Promise<MutationResult>;
  snapshot(): Promise<Snapshot>;
}
export class SyncError extends Error {
  constructor(
    public readonly code: 'authentication' | 'reset_required' | 'invalid' | 'network',
    message: string,
  ) {
    super(message);
    this.name = 'SyncError';
  }
}
export interface Runtime {
  id(): string;
  now(): string;
}
