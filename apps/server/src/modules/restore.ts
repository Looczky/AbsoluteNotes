import Database from 'better-sqlite3';
import {
  constants,
  copyFileSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { SqliteDatabase } from '../adapters/database';

export function restoreBackup(source: string, destination: string): void {
  if (resolve(source) === resolve(destination)) throw new Error('Choose a separate destination.');
  if ([destination, `${destination}-wal`, `${destination}-shm`].some(existsSync))
    throw new Error(
      'Restore requires an empty destination. Stop the server and move the existing database and sidecars to a safe location first.',
    );
  mkdirSync(dirname(destination), { recursive: true, mode: 0o700 });
  const staging = mkdtempSync(join(dirname(destination), '.restore-'));
  const candidate = join(staging, 'notes.sqlite');
  try {
    copyFileSync(source, candidate, constants.COPYFILE_EXCL);
    const check = new Database(candidate, { readonly: true, fileMustExist: true });
    try {
      if (check.pragma('integrity_check', { simple: true }) !== 'ok')
        throw new Error('Backup failed SQLite integrity verification.');
      if (check.pragma('user_version', { simple: true }) !== 1)
        throw new Error('Unsupported backup schema. Use a compatible AbsoluteNotes version.');
      const identity = check
        .prepare("SELECT key FROM metadata WHERE key IN ('workspaceId', 'generation')")
        .all();
      if (identity.length !== 2) throw new Error('This is not an AbsoluteNotes backup.');
    } finally {
      check.close();
    }
    const database = new SqliteDatabase(candidate);
    try {
      database.connection.transaction(() => {
        database.connection
          .prepare("UPDATE metadata SET value = ? WHERE key = 'generation'")
          .run(randomUUID());
        database.connection.exec('DELETE FROM sessions; DELETE FROM receipts;');
      })();
    } finally {
      database.close();
    }
    // Publishing a completed file with an exclusive link never overwrites data.
    linkSync(candidate, destination);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}
