# AbsoluteNotes

A private notes application for Android and desktop browsers. Notes save locally, work offline after first sign-in, and synchronize with a server you own.

Approved stack: TypeScript, React, Capacitor, Node.js/Fastify, and SQLite, with IndexedDB for browser storage and Docker Compose for deployment.

The first release includes Markdown editing and preview, checklists, notebooks, search, pinning, trash and restore, explicit conflict resolution, JSON archive import/export, Markdown export, password authentication, and daily server backups. It has one private workspace. There is no registration, telemetry, third-party cloud, or Apple project.

- [Architecture, diagrams, SOLID boundaries, sync, and scaling](docs/architecture.md)
- [Unit testing, adapter contracts, integration tests, and quality gates](docs/testing.md)
- [Private server deployment and recovery](docs/deployment.md)
- [Implementation decisions, scaling path, and current limitations](docs/implementation.md)

## Run locally

Use Node.js 24 and npm. Install dependencies with `npm ci`. On Linux, building SQLite from source may require Python 3, make, and a C++ compiler.

Generate the owner password hash without putting the password in shell history (Bash):

```bash
mkdir -p secrets
chmod 700 secrets
read -rs -p 'Workspace password (at least 12 characters): ' NOTES_PASSWORD
printf '\n'
printf '%s' "$NOTES_PASSWORD" | npm run --silent owner:password > secrets/owner-password-hash
unset NOTES_PASSWORD
chmod 600 secrets/owner-password-hash
cp .env.example .env
npm run dev
```

Open `http://127.0.0.1:5173` and sign in with that password. Development runs the web client on port 5173 and API on port 3000, both bound to loopback. The database is `data/notes.sqlite`, with backups in `backups/`. These directories and secrets are excluded from Git. Stop with Ctrl+C.

For a production web build served by the Node process:

```bash
npm run build
npm start
```

Open `http://127.0.0.1:3000` for local testing. The production build's service worker supports offline reopening; the Vite development server does not. LAN/phone use requires HTTPS—follow the deployment guide. Set `NODE_ENV=production` and HTTPS `ALLOWED_ORIGINS` when running behind your own reverse proxy. Production cookies are Secure.

## Android

Use JDK 21, Android SDK Platform 36, Android Build Tools, and an accepted SDK license. Set `JAVA_HOME` and `ANDROID_HOME` for your machine, then run:

```bash
npm run android:build
```

The debug APK is written to `apps/client/android/app/build/outputs/apk/debug/app-debug.apk`. A compiled copy from this session is in `artifacts/AbsoluteNotes-debug.apk`. It is a development build; release distribution needs your own signing key. Open the Android project in Android Studio for device debugging.

On first launch enter your private server's HTTPS URL and workspace password. Your phone must reach that host over LAN or VPN and trust its certificate. Android's `localhost` is the phone, not your computer. Install your private CA using the deployment guide. Notes remain available offline after sign-in. Native session tokens use Android Keystore encryption; Android cloud/device backups are disabled.

## Verify

```bash
npm run lint
npm run typecheck
npm run test:coverage
npm run build
npx playwright install chromium
npm run test:e2e
```

The browser suite starts a separate disposable server on port 4174 and exercises desktop and mobile browser layouts, real IndexedDB, offline reopening and cross-session sync. Core unit coverage enforces 90% minimum lines, branches, functions, and statements. CI repeats these checks and builds the Android APK.

Android compilation has passed; native runtime behavior still needs testing on an emulator or physical phone. Docker Compose configuration has been validated, but container startup could not be tested here because the host denies access to its Docker daemon.

## Back up and restore

```bash
npm run backup
DATABASE_PATH=./data/recovered.sqlite npm run restore -- ./backups/your-backup.sqlite
```

Restore into an absent destination with the server stopped. It preserves workspace identity, rotates the sync generation, clears old sessions and mutation receipts, and makes clients review divergent local edits after signing in again. Keep a separate off-device copy of backups; see the deployment guide for Docker commands and password rotation.
