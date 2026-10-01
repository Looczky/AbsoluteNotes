# AbsoluteNotes architecture

> Updated requirement (2026-09-26): password-free local use and optional server sync. The shipped app starts without sign-in, the default server requires no authentication, and Android accepts HTTP (including bare LAN addresses). No certificate installation is required. Earlier authentication/HTTPS sections below describe the initial design or future options, not current setup requirements.

Status: approved and implemented as the first working release. See [implementation notes](implementation.md) for current limits and verification.

## Product boundaries

An Android app and a desktop website share one personal workspace. Both support offline writing and synchronize through a server owned by the user. The default interface is one column of note titles or first lines, with Note and List templates. Three-second selection exposes optional bulk tags. Metadata, Markdown preview, search, trash, export, and backup/restore are available through extra actions. Existing notebook and pin data is preserved.

The current app has no authentication or registration. Android opens directly into local notes and server sync is optional. Deployment starts on a local network over HTTP; HTTPS remains an optional transport. Anyone who can reach the server can read and change notes. End-to-end encryption is a separate future design decision, not a configuration switch.

## System design

```mermaid
flowchart TB
    subgraph Clients[User devices]
        Android[Android app - React and Capacitor]
        Browser[Desktop website - React]
        Core[Shared note operations and sync engine]
        Local[Local storage interface]
        PhoneDB[(Android SQLite)]
        WebDB[(Browser IndexedDB)]
        Android --> Core
        Browser --> Core
        Core --> Local
        Local --> PhoneDB
        Local --> WebDB
    end

    subgraph Host[User-owned server]
        HTTPS[HTTP API and website entry point]
        Web[Website files]
        API[Fastify API - authentication and validation]
        Services[Note and sync operations]
        Store[Server storage interface]
        DB[(SQLite)]
        Backup[Scheduled consistent backups]
        HTTPS --> Web
        HTTPS --> API
        API --> Services
        Services --> Store
        Store --> DB
        DB --> Backup
    end

    Browser -->|Load website| HTTPS
    Core <-->|HTTP or HTTPS sync| HTTPS
```

The shared client core above represents the same code running independently on each device, with its own local database. Clients exchange changes through the API; they never open the server database directly. The server is a modular monolith: one application with explicit internal boundaries.

The Android package bundles its interface. The website caches its application shell with a service worker so that it can reopen offline after its first successful load. LAN deployment must include a trusted HTTPS certificate for browser features and Android connectivity; a plain HTTP LAN address is not the production configuration.

## Code organization and dependencies

```text
apps/
  client/                 React UI, platform adapters, composition root
    src/features/         Editor, notebooks, search, settings
    src/adapters/         IndexedDB, Android SQLite, HTTP, credentials
  server/                 Fastify routes, server operations, adapters
    src/modules/          Notes, sync, sessions, backups
    src/adapters/         SQLite repositories, password hashing, filesystem
packages/
  domain/                 Plain TypeScript models and business rules
  client-core/            Offline note operations, outbox, sync coordination
  contracts/              Versioned API schemas and transport types
tests/
  contracts/              Shared adapter behavior tests
  integration/            Database, API, migrations, backup/restore
  e2e/                    Essential browser workflows
docs/
  architecture.md
  testing.md
```

Unit tests live beside the code they exercise. These directories describe the intended structure; they are not implemented yet.

The dependency rule is **UI and adapters depend on application operations; application operations depend on domain rules and small interfaces**. Domain code imports no React, Fastify, Capacitor, SQL, network, or filesystem packages. API schemas belong to the transport boundary, with explicit conversion to domain inputs.

Composition roots select and supply concrete dependencies when each app starts. For example, the client receives an Android SQLite adapter or a browser IndexedDB adapter. Unit tests supply an in-memory adapter and controlled clock. Constructor or function parameters provide dependency injection; no dependency-injection framework is needed.

Server and client storage have different responsibilities and therefore different interfaces. Sharing domain rules does not require sharing database schemas or forcing both stores into one generic repository.

## Applying SOLID

| Principle             | Concrete rule in this project                                                                                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Single responsibility | Components display and collect input; note operations enforce rules; sync coordinates changes; adapters perform I/O.                                                           |
| Open/closed           | Add another storage or transport implementation through an existing interface when its behavior fits. New business behavior can still require changing the domain.             |
| Liskov substitution   | Every implementation must pass the relevant contract tests, including transaction rollback, ordering, and error behavior. An in-memory fake alone cannot establish this.       |
| Interface segregation | Use focused boundaries such as `LocalNoteStore`, `SyncTransport`, `ServerSyncStore`, and `SessionStore`. Do not make the editor depend on backups or authentication internals. |
| Dependency inversion  | Business operations receive interfaces rather than constructing databases, HTTP clients, or framework objects.                                                                 |

Prefer plain functions and composition. Introduce abstractions around actual external dependencies and variation, not a class or interface for every function. Enforce package import boundaries with lint rules during implementation.

## Durable saves and synchronization

The local database is the source used to render the UI. The server orders accepted shared revisions. An unsynchronized local edit remains durable pending work, not a disposable cache entry.

```mermaid
sequenceDiagram
    participant UI as Editor
    participant Local as Local database
    participant Sync as Sync engine
    participant API as Server
    UI->>Local: Transaction: save note and pending mutation
    Local-->>UI: Saved on this device
    Sync->>Local: Read pending mutation
    Sync->>API: Send mutation ID and base revision
    API->>API: Atomically check revision, write note and change record
    API-->>Sync: Accepted revision or conflict with current version
    Sync->>Local: Transaction: record result and retain any newer edits
    Sync->>API: Fetch changes after saved cursor
    API-->>Sync: Ordered change page and next cursor
    Sync->>Local: Transaction: apply changes and advance cursor
```

Required invariants:

1. Saving a note and adding its pending mutation happen in one local transaction. Show “Saved on this device” only after that transaction commits. “Synced” is a separate state.
2. Client-generated IDs allow offline creation. Each submitted mutation has an immutable, unique ID and a base server revision. Retrying that exact mutation returns its original result; reusing its ID with different content is rejected.
3. The server checks the base revision and commits the entity update, mutation receipt, and change record in one transaction. Two edits based on the same revision cannot silently overwrite each other.
4. A stale edit creates a durable conflict containing both versions. The original pending mutation is resolved only when that conflict has been saved locally. The UI offers a comparison and a deliberate resolution; it never silently chooses the newest timestamp.
5. Pulling remote changes must preserve pending local edits. An acknowledgement for an older edit must not overwrite text typed while the request was in flight. Submit mutations for each entity in order and rebase subsequent pending edits only on an acknowledged predecessor.
6. Each workspace has an ordered change cursor. Allocate and publish it within the storage transaction, preserving commit order. Wall-clock timestamps and an unconstrained database sequence are not sufficient sync cursors.
7. Apply each incoming page and its next cursor in one local transaction. Reapplying a page after interruption must be safe. Notebook and note changes use the same ordered stream so that references stay coherent.
8. Moving a note to trash is a synchronized, reversible change. Permanent deletion leaves a deletion marker for sync. A stale device must not recreate deleted notes automatically.
9. Retry transient failures with bounded exponential backoff and jitter. Stop automatic retry for invalid requests or expired authentication, retain pending changes, and display an actionable state. Sync runs on opening/resuming the app, after edits, and on reconnect; continuous background execution is not a first-version promise.
10. Version the API under `/api/v1`. Provide a consistent full snapshot for first sync and cursor recovery. If the change log is later compacted, expire old cursors explicitly and rebuild the synchronized baseline while preserving local pending work. Receipts and deletion markers cannot be discarded without a compatible retry and stale-device policy.

Browser storage can be cleared by the user, and a request for persistent storage may be denied. Keep unsynced status visible, handle quota errors, and provide export. Changing server or workspace must not send the previous workspace's pending changes to the new destination.

## Data and access boundaries

Initial server records: workspace, notebooks, notes, device sessions, accepted mutation receipts, and an ordered change log. Notes contain Markdown, notebook membership, pin state, revision, and trash/deletion state. The client additionally stores its synchronized baseline, local edits, outbox, conflicts, and sync cursor. Schema migrations are versioned independently on server and clients.

Every server operation addresses the single configured workspace directly. The first version has one workspace; recording its identity prevents storage and sync assumptions from making future separation harder. This does not implement multiple users or make the application ready for them without further authorization work.

The default server has no sessions, password requirement, or authentication headers. An unauthenticated workspace discovery endpoint provides the workspace identity before sync. Payload validation, revision checks, and workspace matching remain in place to avoid corrupting or mixing notes. Local application data is excluded from Android cloud backup to preserve the chosen self-hosting model.

Markdown preview must sanitize unsafe content and must not load remote images or embedded content automatically. The app bundles its assets and has no runtime dependency on third-party analytics, fonts, or hosted services.

## Deployment, recovery, and scaling

Start with a Node.js API instance and SQLite on local persistent storage, optionally managed through Docker Compose. TLS is optional. Serve the website from the same origin as the API. Enable foreign keys, explicit migrations, bounded transactions, and SQLite WAL where appropriate. WAL improves reader/writer concurrency but still permits only one writer at a time.

Scheduled backups use SQLite's supported consistent backup mechanism and are written outside the live database location. Sync is not a backup: deletions synchronize too. Include retention, a documented restore operation, and automated restore verification. After restoring an older server backup, rotate the sync generation and invalidate old sessions/cursors so clients cannot silently treat stale state as current. Export/import must preserve note content and organization; Markdown export is complemented by a full versioned archive.

| Growth pressure              | Planned response                                                                                                                                | Boundary protecting the rest of the app               |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| More notes on a device       | Indexed queries, pagination, incremental sync, virtualized lists; measure search latency and memory                                             | Local storage and search operations                   |
| More writes to the server    | Measure write contention and sync latency; migrate to PostgreSQL when SQLite becomes the bottleneck                                             | Server storage interfaces plus adapter contract tests |
| Multiple API instances       | Move to a shared database, shared sessions/rate limits, coordinated migrations and backup jobs; keep sync transactions correct across processes | Authentication and storage boundaries                 |
| More people using the server | Add explicit workspace membership and authorization, then isolation tests for every operation                                                   | Session-derived workspace scope                       |
| Large attachments            | Add file metadata and a blob-store interface, size limits, checksums, and resumable transfer                                                    | Separate attachment module                            |
| Live updates                 | Add a notification transport to prompt clients to sync; retain the same durable change protocol                                                 | Sync transport boundary                               |

PostgreSQL migration requires schema/data migration and verification, not just replacing a connection string. Maintain per-workspace commit ordering when replacing the SQLite adapter. Do not scale by sharing a SQLite file between machines. Extract services only after measurements demonstrate that independent deployment is useful.

## Implementation order after review

1. Set up the TypeScript workspace, import-boundary checks, Vitest, and CI quality gates. Implement note rules and storage contracts with unit tests.
2. Build local note operations, durable outbox, and browser/Android storage adapters with contract tests.
3. Build authenticated server sync, migrations, and two-device conflict/retry tests.
4. Add the responsive editor, notebooks, search, trash, and device sync status. Verify Android keyboard/back-button behavior and website offline reopening.
5. Add export/import, backup/restore, Docker deployment, and release smoke tests.

Update these documents and record the reason whenever an architectural boundary, dependency, or accepted product behavior changes. Report each implementation milestone with what changed, why, tests run, and any remaining limitations.

## References

- [Capacitor architecture](https://capacitorjs.com/docs) and [storage guidance](https://capacitorjs.com/docs/guides/storage).
- [SQLite usage guidance](https://www.sqlite.org/whentouse.html), [WAL behavior](https://www.sqlite.org/wal.html), and [consistent backups](https://www.sqlite.org/backup.html).
- [Browser storage persistence](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) and [service workers](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API).
