import {
  validateEntity,
  type Mutation,
  type MutationResult,
  type ChangePage,
  type Snapshot,
} from '@absolute/domain';

export class ServiceError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
export interface WorkspaceInfo {
  workspaceId: string;
  generation: string;
}
export interface ServerSyncStore {
  info(): WorkspaceInfo;
  apply(mutation: Mutation, generation: string): Promise<MutationResult>;
  changes(cursor: number, generation: string, limit: number): Promise<ChangePage>;
  snapshot(): Promise<Snapshot>;
}
export class SyncService {
  constructor(private readonly store: ServerSyncStore) {}
  apply(mutation: Mutation, generation: string): Promise<MutationResult> {
    validateEntity(mutation.entity);
    return this.store.apply(mutation, generation);
  }
  changes(cursor: number, generation: string): Promise<ChangePage> {
    return this.store.changes(cursor, generation, 100);
  }
  snapshot(): Promise<Snapshot> {
    return this.store.snapshot();
  }
}
