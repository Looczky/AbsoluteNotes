import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { validPasswordHash } from './modules/sessions';
export function loadConfig() {
  const passwordHash = process.env.OWNER_PASSWORD_HASH_FILE
    ? readFileSync(process.env.OWNER_PASSWORD_HASH_FILE, 'utf8').trim()
    : process.env.OWNER_PASSWORD_HASH?.trim();
  if (!passwordHash || !validPasswordHash(passwordHash))
    throw new Error(
      'Set OWNER_PASSWORD_HASH or OWNER_PASSWORD_HASH_FILE. Generate a hash with npm run owner:password.',
    );
  const production = process.env.NODE_ENV === 'production';
  const allowedOrigins = (
    process.env.ALLOWED_ORIGINS ??
    (production ? '' : 'http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:3000')
  )
    .split(',')
    .filter(Boolean);
  if (
    production &&
    !allowedOrigins.some(
      (origin) => origin.startsWith('https://') && origin !== 'https://localhost',
    )
  )
    throw new Error('Set ALLOWED_ORIGINS to your trusted HTTPS website origin.');
  return {
    passwordHash,
    allowedOrigins: [...allowedOrigins, 'https://localhost'],
    secureCookies: production,
    database: process.env.DATABASE_PATH ?? './data/notes.sqlite',
    backupDirectory: process.env.BACKUP_DIR ?? './backups',
    port: Number(process.env.PORT ?? 3000),
    host: process.env.HOST ?? '127.0.0.1',
    staticRoot: resolve('apps/client/dist'),
    production,
  };
}
