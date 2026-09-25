import { existsSync } from 'node:fs';
import { buildApp } from './app';
import { loadConfig } from './config';
import { SqliteDatabase } from './adapters/database';
import { SqliteSyncStore } from './adapters/sqlite-sync-store';
import { SqliteSessionStore } from './adapters/sqlite-session-store';
import { Sessions, digest } from './modules/sessions';
import { createBackup } from './modules/backups';

const config = loadConfig();
const database = new SqliteDatabase(config.database);
const sessionStore = new SqliteSessionStore(database);
sessionStore.bindOwner(digest(config.passwordHash));
const app = await buildApp({
  syncStore: new SqliteSyncStore(database),
  sessions: new Sessions(sessionStore, config.passwordHash),
  allowedOrigins: config.allowedOrigins,
  secureCookies: config.secureCookies,
  staticRoot: existsSync(config.staticRoot) ? config.staticRoot : undefined,
  logger: true,
});
let backingUp = false;
const backup = async () => {
  if (backingUp) return;
  backingUp = true;
  try {
    await createBackup(database, config.backupDirectory);
    app.log.info('Backup completed');
  } catch {
    app.log.error('Backup failed. Check the backup volume and available disk space.');
  } finally {
    backingUp = false;
  }
};
const timer = setInterval(
  () => {
    void backup();
  },
  24 * 60 * 60 * 1000,
);
timer.unref();
await app.listen({ host: config.host, port: config.port });
await backup();
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    clearInterval(timer);
    void app.close().then(() => {
      database.close();
      process.exit(0);
    });
  });
