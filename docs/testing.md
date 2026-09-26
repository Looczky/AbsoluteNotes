# AbsoluteNotes testing plan

> Updated requirement (2026-09-26): password-free local use and optional server sync. The shipped app starts without sign-in, the default server requires no authentication, and Android accepts HTTP (including bare LAN addresses). No certificate installation is required. Earlier authentication/HTTPS sections below describe the initial design or future options, not current setup requirements.

Status: executable unit, adapter, API, protocol, recovery, and browser suites are implemented. Android compiles; device testing remains a release requirement. The scenarios below also describe the ongoing quality standard, not a claim that every future scenario is automated.

Tests are part of each feature, beginning with the first implementation change. Use Vitest for TypeScript unit and integration tests. Exercise domain rules and application operations without React, Android, a real network, or a running server. Supply small in-memory adapters, deterministic IDs, and controlled clocks through the same interfaces as production.

## Unit tests

| Area            | Required behavior                                                                                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Note rules      | Create/edit Markdown and checklist content without unintended transformations; handle empty notes and Unicode; enforce declared size limits; pin, trash, and restore correctly |
| Notebooks       | Validate names and membership; define and verify what happens to notes when a notebook is removed                                                                              |
| Local saving    | Commit the note and pending mutation together; rollback both on failure; never report a failed write as saved                                                                  |
| Sync queue      | Preserve operation ordering; retry with the same immutable mutation ID; retain changes across failure and restart; bound retry delays                                          |
| Revision checks | Accept an edit against its current base; reject a stale base; distinguish an exact retry from mutation-ID reuse with different content                                         |
| Conflicts       | Preserve both versions; handle edit/edit and edit/delete conflicts; resolve deliberately without losing newer pending work                                                     |
| In-flight edits | Editing while an earlier save is being acknowledged never replaces newer local text; incoming server changes do not discard pending local edits                                |
| Sync cursor     | Apply pages in order; advance the cursor only with the local commit; handle duplicate pages, snapshot recovery, and invalid cursors                                            |
| Sessions        | Reject expired/revoked sessions; isolate workspace scope; stop sync on authentication failure without deleting pending work                                                    |
| Import/export   | Round-trip content and metadata; reject malformed archives and unsupported versions without a partial import                                                                   |

Assert externally meaningful outcomes, not private method calls or the exact arrangement of helper functions. Use fake timers for retry tests rather than sleeps. All critical failure cases must be tested even if a coverage percentage has already been reached.

## Storage contract tests

Every implementation of a given storage interface runs the same behavioral suite. Client SQLite and IndexedDB share the client contract; server SQLite and a future PostgreSQL implementation share a separate server contract.

Contracts cover persistence after reopening, transactional rollback, deterministic pagination, ordering, revision comparison, missing entities, duplicates, deletion markers, and documented errors. Tests against real databases verify what in-memory fakes cannot, including concurrent writes and crash/restart durability. SQLite bindings and IndexedDB differ enough that neither platform's passing suite substitutes for the other's.

## Integration and end-to-end tests

- **Server:** build Fastify separately from its listening process. Use `fastify.inject()` with a fresh temporary SQLite database to test routes, authentication, validation, status codes, persistence, and sync transactions. Add concurrent-request tests that demonstrate one accepted update and one conflict for a shared base revision.
- **Protocol:** connect two independent client stores to one test server. Edit offline on both, reconnect in different orders, lose a response after a successful commit, replay requests/pages, and restart mid-sync. Assert preserved content and converged accepted state.
- **Migrations:** upgrade representative old database fixtures and verify data preservation. Reject unsupported future schemas without modifying them.
- **Recovery:** restore a consistent backup into a clean environment. Verify notes, notebook relationships, and the documented session/cursor reset. Import a full archive and verify a round trip.
- **Website:** use [Playwright](https://playwright.dev/docs/intro) for login, create/edit/reload, offline reopening, reconnect, conflict resolution, trash/restore, keyboard navigation, and sanitized Markdown preview. Browser tests verify real IndexedDB and service-worker behavior.
- **Android:** run storage and sync checks on an emulator or device. Verify restart persistence, airplane-mode editing/reconnect, keyboard resizing, Android back navigation, secure session storage, and installation/update migration. Browser tests do not establish that the APK works.

## Quality gates

These commands and the CI workflow are available:

```text
npm run lint               # Include package import-boundary checks
npm run typecheck          # Strict TypeScript
npm run test:unit          # Fast isolated behavior tests
npm run test:integration   # Real adapters, API, protocol, migrations, recovery
npm run test:coverage      # Core coverage report and thresholds
npm run build             # Browser and server production builds
npm run test:e2e           # Essential browser journeys
```

Start with a 90% line and branch coverage threshold for domain and application/sync logic, including untested source files in the report. Coverage is a backstop; the scenarios above are the acceptance criteria. Avoid broad exclusions added just to make a threshold pass. Keep platform/infrastructure verification explicit rather than presenting unit coverage as proof of database durability or Android compatibility.

Run lint, type checks, unit tests, integration tests, and builds on each pull request. Run the essential browser suite in CI and Android build/device checks when native or shared client behavior changes and before a release. Future PostgreSQL support is gated on its storage contract and concurrent-sync suite passing against a real PostgreSQL instance.

## Performance and scaling checks

Use synthetic note collections with varied lengths and Unicode to establish baseline query time, sync page time, memory use, and SQLite write contention. Keep batches and query results bounded. Choose capacity targets from those measurements rather than claiming an untested user count.

Before migrating storage or adding API replicas, rerun concurrency, duplicate-delivery, conflict, cursor-ordering, and recovery tests. A migration must preserve correctness as well as improve throughput.

## Reporting changes

For each meaningful implementation milestone, report:

1. What changed and its user-visible effect.
2. Any architectural decision or deviation, with its reason.
3. Which checks ran, their results, and what remains unverified.

## References

- [Vitest getting started](https://vitest.dev/guide/).
- [Fastify testing and request injection](https://fastify.dev/docs/latest/Guides/Testing/).
