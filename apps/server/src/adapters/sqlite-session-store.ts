import type { Session, SessionStore } from '../modules/sessions';
import type { SqliteDatabase } from './database';
export class SqliteSessionStore implements SessionStore {
  constructor(private readonly database: SqliteDatabase) {}
  bindOwner(fingerprint: string): void {
    const db = this.database.connection;
    db.transaction(() => {
      const previous = db
        .prepare("SELECT value FROM metadata WHERE key = 'ownerFingerprint'")
        .get() as { value: string } | undefined;
      if (previous?.value !== fingerprint) {
        db.exec('DELETE FROM sessions');
        db.prepare("INSERT OR REPLACE INTO metadata VALUES ('ownerFingerprint', ?)").run(
          fingerprint,
        );
      }
    })();
  }
  save(session: Session): void {
    const db = this.database.connection;
    db.prepare('DELETE FROM sessions WHERE expiresAt <= ?').run(new Date().toISOString());
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?)').run(
      session.hash,
      session.csrf,
      session.deviceName,
      session.expiresAt,
    );
  }
  find(hash: string): Session | undefined {
    return this.database.connection.prepare('SELECT * FROM sessions WHERE hash = ?').get(hash) as
      Session | undefined;
  }
  remove(hash: string): void {
    this.database.connection.prepare('DELETE FROM sessions WHERE hash = ?').run(hash);
  }
}
