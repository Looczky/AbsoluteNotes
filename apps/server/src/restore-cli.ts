import { existsSync } from 'node:fs';
import { restoreBackup } from './modules/restore';
const source = process.argv[2];
const destination = process.env.DATABASE_PATH ?? './data/notes.sqlite';
if (!source || !existsSync(source))
  throw new Error('Pass a backup file: npm run restore -- /path/to/backup.sqlite');
restoreBackup(source, destination);
console.log('Restored. Devices will reconnect and must review any recovery conflicts.');
