import { SqliteDatabase } from './adapters/database';
import { createBackup } from './modules/backups';
const database = new SqliteDatabase(process.env.DATABASE_PATH ?? './data/notes.sqlite');
try {
  console.log(await createBackup(database, process.env.BACKUP_DIR ?? './backups'));
} finally {
  database.close();
}
