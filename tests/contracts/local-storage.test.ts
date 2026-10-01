import { afterEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newNote } from '@absolute/domain';
import { localRecord, type LocalNoteStore } from '@absolute/client-core';
import { IndexedDbStore } from '../../apps/client/src/adapters/indexeddb-store';
import { SqliteLocalStore } from '../../apps/client/src/adapters/sqlite-store';

async function sqlite(path: string) {
  const db = new Database(path);
  return SqliteLocalStore.open({
    execute: async (sql) => {
      db.exec(sql);
    },
    query: async (sql, params = []) => db.prepare(sql).all(...params) as { json: string }[],
    run: async (sql, params) => {
      db.prepare(sql).run(...params);
    },
    begin: async () => {
      db.exec('BEGIN IMMEDIATE');
    },
    commit: async () => {
      db.exec('COMMIT');
    },
    rollback: async () => {
      db.exec('ROLLBACK');
    },
    close: async () => {
      db.close();
    },
  });
}
for (const adapter of ['SQLite', 'IndexedDB'] as const)
  describe(`${adapter} local storage contract`, () => {
    let store: LocalNoteStore | undefined;
    let directory: string | undefined;
    afterEach(async () => {
      await store?.close();
      if (directory) await rm(directory, { recursive: true });
    });
    async function open() {
      directory = await mkdtemp(join(tmpdir(), 'absolute-contract-'));
      const name = `contract-${randomUUID()}`;
      const path = join(directory, 'local.sqlite');
      const reopen = () =>
        adapter === 'SQLite' ? sqlite(path) : Promise.resolve(new IndexedDbStore(name));
      store = await reopen();
      return { db: store, reopen };
    }
    it('persists complete records and metadata across reopening', async () => {
      const { db, reopen } = await open();
      const record = localRecord({
        ...newNote('note', '2026-09-25T12:00:00.000Z'),
        template: 'list',
        tags: ['Shopping'],
        body: '- [x] Milk',
      });
      const meta = { workspaceId: 'w', serverUrl: '', generation: 'g', cursor: 3 };
      await db.transaction(async (tx) => {
        await tx.put(record);
        await tx.setMeta(meta);
      });
      await db.close();
      store = await reopen();
      expect(await store.transaction((tx) => tx.get(record.id))).toEqual(record);
      expect(await store.transaction((tx) => tx.meta())).toEqual(meta);
      expect(await store.transaction((tx) => tx.get('missing'))).toBeUndefined();
    });
    it('rolls back note and cursor together and continues after failure', async () => {
      const { db } = await open();
      const record = localRecord(newNote('note', '2026-09-25T12:00:00.000Z'));
      await expect(
        db.transaction(async (tx) => {
          await tx.put(record);
          await tx.setMeta({ workspaceId: 'w', serverUrl: '', generation: 'g', cursor: 7 });
          throw new Error('disk failure');
        }),
      ).rejects.toThrow('disk failure');
      expect(await db.transaction((tx) => tx.all())).toEqual([]);
      expect(await db.transaction((tx) => tx.meta())).toBeUndefined();
      await db.transaction((tx) => tx.put(record));
      expect(await db.transaction((tx) => tx.all())).toHaveLength(1);
    });
    it('serializes concurrent transactions without dropping updates', async () => {
      const { db } = await open();
      await db.transaction((tx) =>
        tx.setMeta({ workspaceId: 'w', serverUrl: '', generation: 'g', cursor: 0 }),
      );
      await Promise.all(
        Array.from({ length: 10 }, () =>
          db.transaction(async (tx) => {
            const meta = (await tx.meta())!;
            await tx.setMeta({ ...meta, cursor: meta.cursor + 1 });
          }),
        ),
      );
      expect((await db.transaction((tx) => tx.meta()))?.cursor).toBe(10);
    });
  });
