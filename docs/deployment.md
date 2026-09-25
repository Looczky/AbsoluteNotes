# Private server deployment

## LAN or VPN with Docker Compose

1. Install Docker Engine and Compose on your server. Generate `secrets/owner-password-hash` as described in the README.
2. Copy `.env.example` to `.env`. Set `NOTES_BIND_IP` to the server's LAN address (for example `192.168.1.20`) and `NOTES_HOST` to your chosen private DNS name (default `notes.home.arpa`). Configure your router's DNS or local hosts files so that name resolves to the server on both the computer and phone. Loopback is the safe default and is only reachable on the server itself.
3. The image runs as UID 1000 (`node`). Ensure that UID can read the mounted hash file; Compose file secrets retain host file permissions. Keep the enclosing secrets directory restricted and do not make the hash world-readable.
4. Run `docker compose config --quiet`, then `docker compose up -d --build`. Use `docker compose logs app proxy` to diagnose startup. The app requires a healthy database and password configuration. Caddy terminates HTTPS with its own private CA and forwards to the app over the private Docker network.
5. Export the public root certificate: `docker compose cp proxy:/data/caddy/pki/authorities/local/root.crt ./absolute-notes-root.crt`. Import it into the computer/browser trust store and Android's CA certificate settings. Trust only the root from your own server. Keep Caddy's private CA key private. The Android network configuration explicitly permits user-installed CA certificates; cleartext HTTP is blocked.
6. Open `https://notes.home.arpa` (or your configured hostname), sign in, and use the same address in Android. For off-site access, connect your own VPN to the LAN. Do not forward this service through your router unless you deliberately plan an internet deployment.

The Docker image includes production web assets and API. Persistent volumes hold the SQLite database, backups, and Caddy certificates. `docker compose down` retains them; do not add `--volumes` unless you intend to delete data. The APK bundles its own web assets, so changing the Android client requires installing a rebuilt APK.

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

Set `DATABASE_PATH: /data/recovered.sqlite` under the app's Compose environment before `docker compose up -d app`. Keep the previous files until recovery is verified. Restore retains the workspace ID but changes its generation and clears sessions and request receipts. Sign in again on devices. Their divergent local content becomes a recoverable conflict, not an automatic overwrite of the restored server. Review conflicts and confirm notes/notebooks before resuming normal use.

## Upgrades and credentials

Take and export a fresh backup before upgrading. Rebuild with `docker compose up -d --build`. The current schema is version 1; newer unsupported database schemas are refused. Future schema changes must add tested migrations. A database rollback needs its compatible application version and a backup.

To rotate the workspace password, generate a new hash in the existing secret file, preserve restrictive ownership/permissions, and restart the app (`docker compose restart app`). On startup a changed hash revokes every existing session. Devices retain their local notes and sign in again to resume sync.

For web client updates, wait until local edits are saved, then close all tabs/windows for this site and reopen it so the waiting service worker activates. Keep one editing tab per browser profile; independent devices are supported, simultaneous editing tabs in the same profile are not coordinated.

## Validation status

The app's production builds, API/storage tests, backup/restore tests, desktop/mobile browser tests, and Android debug compilation have been run locally. Compose syntax passes validation. Docker image startup and private-CA connectivity from a physical Android device still need verification on the deployment host.
