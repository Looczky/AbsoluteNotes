import { resolve } from 'node:path';
export function loadConfig() {
  return {
    allowedOrigins: (process.env.ALLOWED_ORIGINS ?? '').split(',').filter(Boolean),
    database: process.env.DATABASE_PATH ?? './data/notes.sqlite',
    backupDirectory: process.env.BACKUP_DIR ?? './backups',
    port: Number(process.env.PORT ?? 3000),
    host: process.env.HOST ?? '0.0.0.0',
    staticRoot: resolve('apps/client/dist'),
  };
}
