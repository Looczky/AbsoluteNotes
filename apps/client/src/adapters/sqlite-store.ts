import type {
  LocalNoteStore,
  LocalRecord,
  LocalTransaction,
  SyncMeta,
} from '@absolute/client-core';

export interface SqlDriver {
  execute(sql: string): Promise<void>;
  query(sql: string, parameters?: (string | number)[]): Promise<{ json: string }[]>;
  run(sql: string, parameters: (string | number)[]): Promise<void>;
  begin(): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  close(): Promise<void>;
}
export class SqliteLocalStore implements LocalNoteStore {
  private tail: Promise<unknown> = Promise.resolve();
  private constructor(private readonly driver: SqlDriver) {}
  static async open(driver: SqlDriver): Promise<SqliteLocalStore> {
    await driver.execute(
      'CREATE TABLE IF NOT EXISTS local_meta (key TEXT PRIMARY KEY, json TEXT NOT NULL);',
    );
    const version = (await driver.query("SELECT json FROM local_meta WHERE key = 'version'"))[0]
      ?.json;
    if (version && version !== '1')
      throw new Error('Local database is newer than this app. Upgrade the app.');
    await driver.execute(
      'CREATE TABLE IF NOT EXISTS local_records (id TEXT PRIMARY KEY, json TEXT NOT NULL);',
    );
    await driver.run("INSERT OR IGNORE INTO local_meta VALUES ('version', ?)", ['1']);
    return new SqliteLocalStore(driver);
  }
  transaction<T>(operation: (tx: LocalTransaction) => Promise<T>): Promise<T> {
    const work = this.tail.then(async () => {
      await this.driver.begin();
      try {
        const tx: LocalTransaction = {
          get: async (id) => {
            const row = (
              await this.driver.query('SELECT json FROM local_records WHERE id = ?', [id])
            )[0];
            return row ? (JSON.parse(row.json) as LocalRecord) : undefined;
          },
          all: async () =>
            (await this.driver.query('SELECT json FROM local_records ORDER BY id')).map(
              (row) => JSON.parse(row.json) as LocalRecord,
            ),
          put: async (record) => {
            await this.driver.run('INSERT OR REPLACE INTO local_records VALUES (?, ?)', [
              record.id,
              JSON.stringify(record),
            ]);
          },
          meta: async () => {
            const row = (
              await this.driver.query("SELECT json FROM local_meta WHERE key = 'sync'")
            )[0];
            return row ? (JSON.parse(row.json) as SyncMeta) : undefined;
          },
          setMeta: async (meta) => {
            await this.driver.run("INSERT OR REPLACE INTO local_meta VALUES ('sync', ?)", [
              JSON.stringify(meta),
            ]);
          },
        };
        const result = await operation(tx);
        await this.driver.commit();
        return result;
      } catch (error) {
        await this.driver.rollback();
        throw error;
      }
    });
    this.tail = work.catch(() => undefined);
    return work;
  }
  async close(): Promise<void> {
    await this.tail;
    await this.driver.close();
  }
}
