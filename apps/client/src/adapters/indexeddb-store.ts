import Dexie, { type Table } from 'dexie';
import type {
  LocalNoteStore,
  LocalRecord,
  LocalTransaction,
  SyncMeta,
} from '@absolute/client-core';

export class IndexedDbStore implements LocalNoteStore {
  private readonly db: Dexie;
  private readonly records: Table<LocalRecord, string>;
  private readonly metadata: Table<{ key: string; value: SyncMeta }, string>;
  constructor(name = 'absolute-notes') {
    this.db = new Dexie(name);
    this.db
      .version(1)
      .stores({ records: 'id, draft.kind, draft.notebookId, draft.updatedAt', metadata: 'key' });
    this.records = this.db.table('records');
    this.metadata = this.db.table('metadata');
  }
  transaction<T>(operation: (tx: LocalTransaction) => Promise<T>): Promise<T> {
    return this.db.transaction('rw', this.records, this.metadata, async () =>
      operation({
        get: (id) => this.records.get(id),
        all: () => this.records.toArray(),
        put: async (record) => {
          await this.records.put(record);
        },
        meta: async () => (await this.metadata.get('sync'))?.value,
        setMeta: async (value) => {
          await this.metadata.put({ key: 'sync', value });
        },
      }),
    );
  }
  async close(): Promise<void> {
    this.db.close();
  }
}
