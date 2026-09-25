import type {
  LocalNoteStore,
  LocalRecord,
  LocalTransaction,
  SyncMeta,
} from '@absolute/client-core';
export class MemoryStore implements LocalNoteStore {
  records = new Map<string, LocalRecord>();
  metadata: SyncMeta | undefined;
  private tail: Promise<unknown> = Promise.resolve();
  transaction<T>(operation: (tx: LocalTransaction) => Promise<T>): Promise<T> {
    const work = this.tail.then(async () => {
      const records = structuredClone(this.records);
      let meta = structuredClone(this.metadata);
      const result = await operation({
        get: async (id) => structuredClone(records.get(id)),
        all: async () => structuredClone([...records.values()]),
        put: async (record) => {
          records.set(record.id, structuredClone(record));
        },
        meta: async () => structuredClone(meta),
        setMeta: async (value) => {
          meta = structuredClone(value);
        },
      });
      this.records = records;
      this.metadata = meta;
      return result;
    });
    this.tail = work.catch(() => undefined);
    return work;
  }
  async close(): Promise<void> {}
}
export function testRuntime() {
  let counter = 0;
  return { id: () => `id-${++counter}`, now: () => '2026-09-25T12:00:00.000Z' };
}
