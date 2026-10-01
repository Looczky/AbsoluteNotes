# Implementation decisions and limits

> Updated requirement (2026-09-26): password-free local use and optional server sync. The shipped app starts without sign-in, the default server requires no authentication, and Android accepts HTTP (including bare LAN addresses). No certificate installation is required. Earlier authentication/HTTPS sections below describe the initial design or future options, not current setup requirements.

## Boundaries

The approved architecture is implemented as a TypeScript workspace. `packages/domain` owns pure entity and revision rules, `packages/client-core` owns note operations and synchronization through narrow ports, and `packages/contracts` validates the wire format. React, IndexedDB, native SQLite, HTTP, Fastify, and server SQLite live in adapters/composition roots. The boundary check runs with lint and rejects forbidden core imports. Constructor injection and shared behavioral adapter tests keep replacements possible without coupling business rules to a framework.

The API is a modular monolith, appropriate for one private workspace. A single SQLite write transaction commits the entity revision, change cursor, and idempotency receipt. Local transactions commit drafts, immutable pending requests, conflict state, and sync metadata. Lost replies reuse the same request; stale revisions preserve both versions. Restores rotate the generation and require explicit reconciliation.

## Implemented product decisions

- One password-free local workspace; no accounts, registration, sharing, or collaborative text merging.
- One column of single-line note titles, falling back to the first nonempty body line. New offers Note and List templates; lists have editable checkboxes and notes save automatically.
- Optional tags through three-second selection, right-click, or Select notes; tags are absent from the default view. The creation date appears below the title when a note is open; other metadata is in Details. Search, Markdown preview, trash/restore, import/export, sync, and conflict choices remain in optional menus. Legacy notebook assignments and pin data are retained.
- Locally durable edits, synchronization after edits/reconnect/resume, and a 30-second foreground refresh. Mobile background jobs while the app is closed are not implemented.
- No sign-in, credentials, cookies, or tokens are used by the app. The server exposes its single workspace directly. Legacy server session adapters remain isolated and tested for potential future use; the normal server startup does not activate them.
- Native notes live in app-private SQLite; browser notes use IndexedDB with a best-effort persistent-storage request. Browser clearing/eviction can still remove local-only content. Notes can be created before any server connection exists. Android connection setup is optional; the website automatically connects to its own server.
- HTTP or HTTPS transport, with no mandatory certificates, end-to-end encryption, or local database encryption. Anyone who can reach the server can read and change notes. People with access to the server/storage or an unlocked device can access notes. Native cloud and device-transfer backups are disabled. Markdown renders without raw HTML or remote images, and assets/fonts are served locally.
- Daily server backups retain 14 files. Restoring a verified backup preserves workspace identity, resets sessions/receipts, and protects device edits through conflicts. Off-device retention is an operator responsibility.

## Scaling path

The current build targets personal use, with one server instance and one workspace. Sync change pages are bounded to 100 records and mutation bodies have limits. The UI renders notes in groups of 100, but local search/listing and recovery snapshots currently load all records into memory. There is no measured maximum library size, load-test result, or multi-user capacity claim.

When larger collections justify it, add indexed local query ports and adapter-specific search, window the note list, and paginate recovery snapshots. Measure with representative long notes and Unicode first. Receipts and deletion markers currently remain indefinitely: compaction needs a retention protocol and generation reset so old devices cannot replay forgotten deletions.

For concurrent users or replicas, first introduce explicit user/workspace authorization throughout storage and API contracts. Then add a PostgreSQL implementation of the server sync/session interfaces, preserving revision comparison, receipt uniqueness, and monotonically ordered committed changes in transactions. Shared rate limiting and scheduled-backup ownership would also be required. Run the same adapter/concurrency/recovery suites against PostgreSQL before switching. Neither PostgreSQL nor multi-user isolation is implemented in this release.

## Verification limits

The minimal interface update on 2026-10-01 passes 53 unit/integration tests and 13 desktop/mobile browser tests (the touch-only case is skipped on desktop). Checks include offline list reopening, tags across two browser sessions, legacy archive imports, canceled gestures, and a full three-second emulated touch hold. Core coverage is 99.47% lines, 96.92% branches, 100% functions, and 99.09% statements. Lint, dependency boundaries, strict type checking, and production web/server builds pass. The Android 0.3.1 debug APK builds and its APK v2 signature verifies.

Core coverage thresholds are enforced at 90%. Real SQLite and IndexedDB contract tests cover persistence, rollback, and serialized writes; API/protocol tests cover auth, retries, conflicts, references, recovery, and concurrent updates. Playwright tests run the production web build at desktop and mobile sizes, including offline reopening and a second browser session.

The native plugin runtime, Android keyboard/back navigation, native share sheet, and airplane-mode/restart behavior still need physical-device or emulator testing. A mobile browser test is not native runtime validation. The 0.3.1 APK uses the retained development signing key, which differs from the certificate of the published 0.2.0 APK; updating from 0.2.0 requires an export and reinstall. Docker Compose configuration is valid, but this host's Docker daemon permissions prevented a container smoke test.

Use a single editing tab per browser profile. The shared local database currently has no cross-tab draft ownership; separate devices/browser profiles synchronize through the server with revision conflicts. Future concurrent-tab support requires a coordinated writer and stale-draft detection.
