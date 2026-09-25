import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite';
import { SqliteLocalStore } from './sqlite-store';
export async function createNativeStore(): Promise<SqliteLocalStore> {
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  const db = await sqlite.createConnection('absolute_notes', false, 'no-encryption', 1, false);
  await db.open();
  await db.execute('PRAGMA synchronous = FULL;', false);
  return SqliteLocalStore.open({
    execute: async (sql) => {
      await db.execute(sql, false);
    },
    query: async (sql, parameters = []) => (await db.query(sql, parameters)).values ?? [],
    run: async (sql, parameters) => {
      await db.run(sql, parameters, false);
    },
    begin: async () => {
      await db.beginTransaction();
    },
    commit: async () => {
      await db.commitTransaction();
    },
    rollback: async () => {
      await db.rollbackTransaction();
    },
    close: () => sqlite.closeConnection('absolute_notes', false),
  });
}
