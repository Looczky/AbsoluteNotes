import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export class SqliteDatabase {
  readonly connection: Database.Database;
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    this.connection = new Database(path);
    const version = this.connection.pragma('user_version', { simple: true }) as number;
    if (version > 1) {
      this.connection.close();
      throw new Error('Database is newer than this application. Upgrade AbsoluteNotes first.');
    }
    this.connection.pragma('foreign_keys = ON');
    this.connection.pragma('journal_mode = WAL');
    this.connection.pragma('busy_timeout = 5000');
    this.connection.pragma('synchronous = FULL');
    if (version === 0)
      this.connection.transaction(() => {
        this.connection.exec(`
        CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE entities (id TEXT PRIMARY KEY, kind TEXT NOT NULL, revision INTEGER NOT NULL CHECK (revision > 0), json TEXT NOT NULL);
        CREATE TABLE changes (cursor INTEGER PRIMARY KEY AUTOINCREMENT, json TEXT NOT NULL);
        CREATE TABLE receipts (id TEXT PRIMARY KEY, hash TEXT NOT NULL, result TEXT NOT NULL);
        CREATE TABLE sessions (hash TEXT PRIMARY KEY, csrf TEXT NOT NULL, deviceName TEXT NOT NULL, expiresAt TEXT NOT NULL);
        CREATE INDEX sessions_expiry ON sessions(expiresAt);
        PRAGMA user_version = 1;
      `);
        this.connection
          .prepare('INSERT INTO metadata VALUES (?, ?)')
          .run('workspaceId', randomUUID());
        this.connection
          .prepare('INSERT INTO metadata VALUES (?, ?)')
          .run('generation', randomUUID());
      })();
  }
  close(): void {
    this.connection.close();
  }
}
