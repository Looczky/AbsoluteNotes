# AbsoluteNotes

Notes for Android and desktop browsers, stored locally and optionally synced through your own server. Open the app and start writing: no account, password, or certificate setup.

A single notes screen shows one line per note: its title, or the first nonempty line of text. The interface is in Polish. Tap **Nowa → Lista** for a shopping checklist or **Nowa → Notatka** to start writing. Titles are optional and changes save automatically on the device.

Hold a note for three seconds to select it, tap other notes, and use the tag button to tag them together. Desktop users can also right-click or use **Więcej opcji → Zaznacz notatki**. No tags are created or shown by default; find tagged notes through **Więcej opcji → Tagi**. The creation date appears below the title when a note is open; other details are under **Opcje notatki → Szczegóły**. Search, trash, backups, and optional sync stay out of the writing area. Existing notebooks remain available in extra info and settings.

Markdown preview, conflict resolution, JSON import/export (including tags and list templates), and daily server backups are included. TypeScript + React + Capacitor, Fastify + SQLite, and IndexedDB in browsers, with SOLID boundaries and executable tests.

## Run

Use Node.js 24. On Linux, building SQLite from source may require Python 3, make, and a C++ compiler.

```bash
npm ci
npm run build
npm start
```

Open `http://localhost:3000`. The server listens on the LAN too. On Android, go to **Ustawienia i kopie zapasowe → Połącz z serwerem**, enter your computer's address (for example `192.168.1.25:3000`), and tap **Połącz z serwerem**. No password. Use `PORT=4173 npm start` if you prefer port 4173. Notes can be written on Android before connecting any server.

Everyone who can reach this server can read and change its notes. This version intentionally has no authentication; HTTP traffic is unencrypted.

Data lives in ignored `data/` and `backups/` directories. `HOST`, `PORT`, `DATABASE_PATH`, and `BACKUP_DIR` can be set in `.env` (see `.env.example`). For development use `npm run dev`. For Docker use `docker compose up -d --build`.

## Android build

Install JDK 21 and Android SDK Platform 36, set `JAVA_HOME` and `ANDROID_HOME`, then run from the repository root:

```bash
npm ci
npm run android:build
```

`JAVA_HOME` must point to a full JDK including `javac`. The command rebuilds the web interface, copies it into Android, compiles the APK, and refreshes `artifacts/AbsoluteNotes-debug.apk` and `artifacts/AbsoluteNotes-0.3.1-debug.apk` with SHA-256 files. Running Gradle alone skips rebuilding the web interface. Local builds use the retained key under ignored `secrets/android-debug.keystore`. The published 0.2.0 APK has a different signing certificate, so export any Android-only notes before uninstalling it and installing 0.3.1. The APK is a development build, and physical-device runtime testing remains necessary.

## Tests

```bash
npm run lint
npm run typecheck
npm run test:coverage
npm run build
npx playwright install chromium
npm run test:e2e
```

Unit and integration tests cover local storage, bulk tags, sync/retries/conflicts, password-free API access, backups, recovery, and address parsing. Desktop and mobile browser tests cover templates, title-free notes, shopping checklists, offline reload/reconnect, three-second selection and canceled gestures, tags across devices, and archive round trips with legacy notebooks. Core coverage has 90% thresholds. Legacy authentication adapters remain isolated and tested for future use; the application does not activate them.

- [Server setup, backup and restore](docs/deployment.md)
- [Architecture and SOLID boundaries](docs/architecture.md)
- [Implementation and scaling limits](docs/implementation.md)
- [Testing approach](docs/testing.md)

Plain LAN HTTP cannot use browser service workers for offline reopening. The APK remains available offline because its interface is bundled. Docker configuration is validated; Docker startup and a physical Android device require verification on their hosts.
