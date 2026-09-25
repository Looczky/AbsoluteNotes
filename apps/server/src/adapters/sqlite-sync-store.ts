import { createHash } from 'node:crypto';
import {
  decideMutation,
  type Entity,
  type Mutation,
  type MutationResult,
  type VersionedEntity,
  type Snapshot,
  type ChangePage,
} from '@absolute/domain';
import { ServiceError, type ServerSyncStore, type WorkspaceInfo } from '../modules/sync';
import type { SqliteDatabase } from './database';

export class SqliteSyncStore implements ServerSyncStore {
  constructor(private readonly database: SqliteDatabase) {}
  info(): WorkspaceInfo {
    const read = (key: string) =>
      (
        this.database.connection.prepare('SELECT value FROM metadata WHERE key = ?').get(key) as {
          value: string;
        }
      ).value;
    return { workspaceId: read('workspaceId'), generation: read('generation') };
  }
  private current(id: string): VersionedEntity | null {
    const row = this.database.connection
      .prepare('SELECT revision, json FROM entities WHERE id = ?')
      .get(id) as { revision: number; json: string } | undefined;
    return row ? { revision: row.revision, entity: JSON.parse(row.json) as Entity } : null;
  }
  private checkGeneration(generation: string): void {
    if (this.info().generation !== generation)
      throw new ServiceError(
        409,
        'reset_required',
        'The server was restored. Refresh your synchronized baseline.',
      );
  }
  async apply(mutation: Mutation, generation: string): Promise<MutationResult> {
    return this.database.connection
      .transaction(() => {
        this.checkGeneration(generation);
        const hash = createHash('sha256').update(JSON.stringify(mutation)).digest('hex');
        const receipt = this.database.connection
          .prepare('SELECT hash, result FROM receipts WHERE id = ?')
          .get(mutation.id) as { hash: string; result: string } | undefined;
        if (receipt) {
          if (receipt.hash !== hash)
            throw new ServiceError(
              409,
              'invalid',
              'Mutation ID was reused with different content.',
            );
          return JSON.parse(receipt.result) as MutationResult;
        }
        const current = this.current(mutation.entity.id);
        const result = decideMutation(current, mutation);
        if (result.status === 'accepted') {
          const entity = mutation.entity;
          if (entity.kind === 'note' && entity.notebookId && !entity.deleted) {
            const parent = this.current(entity.notebookId);
            if (!parent || parent.entity.kind !== 'notebook' || parent.entity.deleted)
              throw new ServiceError(
                422,
                'invalid',
                'The notebook is missing or deleted. Move the note to another notebook.',
              );
          }
          if (entity.kind === 'notebook' && entity.deleted) {
            const child = this.database.connection
              .prepare(
                "SELECT 1 FROM entities WHERE kind = 'note' AND json_extract(json, '$.notebookId') = ? AND json_extract(json, '$.deleted') = 0 LIMIT 1",
              )
              .get(entity.id);
            if (child)
              throw new ServiceError(
                422,
                'invalid',
                'Move all notes out of this notebook before deleting it.',
              );
          }
          this.database.connection
            .prepare(
              'INSERT INTO entities (id, kind, revision, json) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision, json=excluded.json',
            )
            .run(entity.id, entity.kind, result.current.revision, JSON.stringify(entity));
          this.database.connection
            .prepare('INSERT INTO changes (json) VALUES (?)')
            .run(JSON.stringify(result.current));
        }
        this.database.connection
          .prepare('INSERT INTO receipts VALUES (?, ?, ?)')
          .run(mutation.id, hash, JSON.stringify(result));
        return result;
      })
      .immediate();
  }
  async changes(cursor: number, generation: string, limit: number): Promise<ChangePage> {
    return this.database.connection.transaction(() => {
      this.checkGeneration(generation);
      const maximum = (
        this.database.connection
          .prepare('SELECT COALESCE(MAX(cursor), 0) AS cursor FROM changes')
          .get() as { cursor: number }
      ).cursor;
      if (cursor > maximum)
        throw new ServiceError(409, 'reset_required', 'Sync cursor is ahead of the server.');
      const rows = this.database.connection
        .prepare('SELECT cursor, json FROM changes WHERE cursor > ? ORDER BY cursor LIMIT ?')
        .all(cursor, limit + 1) as { cursor: number; json: string }[];
      const page = rows.slice(0, limit);
      return {
        generation,
        changes: page.map((row) => ({
          cursor: row.cursor,
          value: JSON.parse(row.json) as VersionedEntity,
        })),
        nextCursor: page.at(-1)?.cursor ?? cursor,
        hasMore: rows.length > limit,
      };
    })();
  }
  async snapshot(): Promise<Snapshot> {
    return this.database.connection.transaction(() => ({
      generation: this.info().generation,
      cursor: (
        this.database.connection
          .prepare('SELECT COALESCE(MAX(cursor), 0) AS cursor FROM changes')
          .get() as { cursor: number }
      ).cursor,
      values: (
        this.database.connection
          .prepare('SELECT revision, json FROM entities ORDER BY id')
          .all() as { revision: number; json: string }[]
      ).map((row) => ({ revision: row.revision, entity: JSON.parse(row.json) as Entity })),
    }))();
  }
}
