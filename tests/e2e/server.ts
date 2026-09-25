import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { buildApp } from '../../apps/server/src/app';
import { SqliteDatabase } from '../../apps/server/src/adapters/database';
import { SqliteSyncStore } from '../../apps/server/src/adapters/sqlite-sync-store';
import { SqliteSessionStore } from '../../apps/server/src/adapters/sqlite-session-store';
import { Sessions, hashPassword } from '../../apps/server/src/modules/sessions';
const port = Number(process.env.TEST_PORT ?? 4174);
const directory = await mkdtemp(join(tmpdir(), 'absolute-e2e-'));
const db = new SqliteDatabase(join(directory, 'notes.sqlite'));
const app = await buildApp({
  syncStore: new SqliteSyncStore(db),
  sessions: new Sessions(new SqliteSessionStore(db), await hashPassword('test-only-long-password')),
  allowedOrigins: [`http://127.0.0.1:${port}`],
  secureCookies: false,
  staticRoot: resolve('apps/client/dist'),
});
await app.listen({ host: '127.0.0.1', port });
console.log(`Disposable test workspace: http://127.0.0.1:${port}`);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    void app.close().then(() => {
      db.close();
      process.exit(0);
    });
  });
