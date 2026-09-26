# Local server setup

The current version has no authentication. Everyone who can reach the server can read and change its notes. HTTP requires no certificate. This matches the current prototype requirements.

## Start on this computer

```bash
npm ci
npm run build
npm start
```

The server listens on port 3000 on all interfaces by default and creates its database under `data/`. No `.env`, password, or certificate is required. Open `http://localhost:3000` on the computer. In Android, open Settings & backups → Connect server and enter the computer's LAN address, such as `192.168.1.25:3000`. Both devices must be on the same reachable LAN. The APK also works entirely locally before a server is connected.

For a different port: `PORT=4173 npm start`. For computer-only access: `HOST=127.0.0.1 npm start`. Keep the process and computer running for sync. The APK accepts HTTP and HTTPS; a scheme is optional and defaults to HTTP. Existing workspace binding and offline data are preserved across app updates. A different workspace is still rejected to prevent accidentally mixing notes.

The desktop website connects automatically to the server serving it. Browser offline reopening via a service worker works on localhost or HTTPS; plain LAN HTTP supports local saves and online use, but browser security rules prevent offline reopening of the website. The Android app bundles its interface and works offline normally.

## Docker

```bash
docker compose up -d --build
```

This exposes the same password-free HTTP app on port 3000. Set `NOTES_BIND_IP` or `NOTES_PORT` to change the binding. The database and backups use persistent volumes; `docker compose down` retains them. Do not add `--volumes` unless you intend to delete data. Caddy and certificate installation are no longer part of the required setup.

## Backups

The server makes a consistent SQLite online backup at startup and every 24 hours, retaining the newest 14 files. It does not copy a live SQLite file without its WAL. Run an immediate backup with:

```bash
docker compose exec app node apps/server/dist/backup-cli.js
mkdir -p backups-export
docker compose cp app:/backups/. ./backups-export/
```

Copy completed `.sqlite` files to storage separate from the server. Protect backups like the notes themselves: they contain plaintext content and session records. A JSON archive from Settings is useful for portable content recovery; server backups preserve workspace identity and revision history. Monitor logs for `Backup failed` and available disk space.

## Recovery

Stop the app before restoring. Keep the original database and its `-wal`/`-shm` sidecars together in a safe location. The restore command refuses an existing destination or sidecars and verifies the candidate before publishing it.

For a native Node installation:

```bash
DATABASE_PATH=./data/recovered.sqlite npm run restore -- /path/to/backup.sqlite
```

Point `.env` at the recovered file, then restart. For Docker, first copy the chosen backup into the backups volume if needed, then restore to a new filename in the data volume:

```bash
docker compose stop app
docker compose run --rm --no-deps -e DATABASE_PATH=/data/recovered.sqlite app node apps/server/dist/restore-cli.js /backups/chosen-backup.sqlite
```

Set `DATABASE_PATH: /data/recovered.sqlite` under the app's Compose environment before `docker compose up -d app`. Keep the previous files until recovery is verified. Restore retains the workspace ID but changes its generation and clears legacy sessions and request receipts. Reconnect devices. Their divergent local content becomes a recoverable conflict, not an automatic overwrite of the restored server. Review conflicts and confirm notes/notebooks before resuming normal use.

## Updates

Back up first, then rebuild/restart the server. Normally install updated APKs over the old one to retain local notes. This 0.2.0 rebuild needs a reinstall because the previous temporary signing key was cleared; export any Android-only notes first. Future local builds use the retained key in `secrets/android-debug.keystore`. For website updates, save edits, close all tabs for the site, and reopen so the waiting service worker can activate. Use one editing tab per browser profile.

To restore, keep the old database and WAL/SHM files together. Recovery preserves workspace identity, changes the sync generation, and asks devices to review divergent local copies through conflict resolution. No sign-in is needed.
