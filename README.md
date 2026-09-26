# AbsoluteNotes

Notes for Android and desktop browsers, stored locally and optionally synced through your own server. Open the app and start writing: no account, password, or certificate setup.

Markdown, checklists, notebooks, search, pins, trash/restore, conflict resolution, JSON import/export, and daily server backups are included. TypeScript + React + Capacitor, Fastify + SQLite, and IndexedDB in browsers, with SOLID boundaries and executable tests.

## Run

Use Node.js 24. On Linux, building SQLite from source may require Python 3, make, and a C++ compiler.

```bash
npm ci
npm run build
npm start
```

Open `http://localhost:3000`. The server listens on the LAN too. On Android, go to **Settings & backups → Connect server**, enter your computer's address (for example `192.168.1.25:3000`), and tap **Connect server**. No password. Use `PORT=4173 npm start` if you prefer port 4173. Notes can be written on Android before connecting any server.

Everyone who can reach this server can read and change its notes. This version intentionally has no authentication; HTTP traffic is unencrypted.

Data lives in ignored `data/` and `backups/` directories. `HOST`, `PORT`, `DATABASE_PATH`, and `BACKUP_DIR` can be set in `.env` (see `.env.example`). For development use `npm run dev`. For Docker use `docker compose up -d --build`.

## Android build

Install JDK 21 and Android SDK Platform 36, set `JAVA_HOME` and `ANDROID_HOME`, then run `npm run android:build`. The resulting debug APK is in `apps/client/android/app/build/outputs/apk/debug/app-debug.apk`; the delivered copy is `artifacts/AbsoluteNotes-debug.apk` (version 0.2.0). This rebuild needs a reinstall because the first APK signing key was in temporary storage and was cleared. Export any notes stored only in the old Android app before uninstalling it. The new development key is retained under ignored `secrets/android-debug.keystore` so future local builds can update this version. Server notes are unaffected. Android supports HTTP and HTTPS with no mandatory server configuration. The APK is a development build, and physical-device runtime testing remains necessary.

## Tests

```bash
npm run lint
npm run typecheck
npm run test:coverage
npm run build
npx playwright install chromium
npm run test:e2e
```

Unit and integration tests cover local storage, sync/retries/conflicts, password-free API access, backups, recovery, and address parsing. Browser tests cover opening without a server/password, editing, offline reload/reconnect, notebooks and archive round trips. Core coverage has 90% thresholds. Legacy authentication adapters remain isolated and tested for future use; the application does not activate them.

- [Server setup, backup and restore](docs/deployment.md)
- [Architecture and SOLID boundaries](docs/architecture.md)
- [Implementation and scaling limits](docs/implementation.md)
- [Testing approach](docs/testing.md)

Plain LAN HTTP cannot use browser service workers for offline reopening. The APK remains available offline because its interface is bundled. Docker configuration is validated; Docker startup and a physical Android device require verification on their hosts.
