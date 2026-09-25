import { mkdir, readdir, unlink, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { SqliteDatabase } from '../adapters/database';

export async function createBackup(
  database: SqliteDatabase,
  directory: string,
  retention = 14,
): Promise<string> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const name = `absolute-notes-${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}.sqlite`;
  const destination = join(directory, name);
  const partial = `${destination}.partial`;
  await database.connection.backup(partial);
  await rename(partial, destination);
  const backups = (await readdir(directory))
    .filter((file) => /^absolute-notes-.*\.sqlite$/.test(file))
    .sort()
    .reverse();
  for (const file of backups.slice(Math.max(1, retention))) await unlink(join(directory, file));
  return destination;
}
