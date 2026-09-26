import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm, copyFile, writeFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { newNote, newNotebook, type Mutation, type Note } from '@absolute/domain';
import { NotesService, SyncEngine, SyncError, type SyncTransport } from '@absolute/client-core';
import { resultSchema, pageSchema, snapshotSchema } from '@absolute/contracts';
import { SqliteDatabase } from '../../apps/server/src/adapters/database';
import { SqliteSyncStore } from '../../apps/server/src/adapters/sqlite-sync-store';
import { SqliteSessionStore } from '../../apps/server/src/adapters/sqlite-session-store';
import { Sessions, hashPassword, verifyPassword } from '../../apps/server/src/modules/sessions';
import { createBackup } from '../../apps/server/src/modules/backups';
import { restoreBackup } from '../../apps/server/src/modules/restore';
import { buildApp } from '../../apps/server/src/app';
import { MemoryStore } from '../helpers/memory-store';

const now = '2026-09-25T12:00:00.000Z';
const password = 'test-only-long-password';
const passwordHash = await hashPassword(password);
let directory: string;
let database: SqliteDatabase;
let store: SqliteSyncStore;
let app: Awaited<ReturnType<typeof buildApp>>;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'absolute-server-'));
  database = new SqliteDatabase(join(directory, 'notes.sqlite'));
  store = new SqliteSyncStore(database);
  app = await buildApp({
    syncStore: store,
    sessions: new Sessions(new SqliteSessionStore(database), passwordHash),
    allowedOrigins: ['http://localhost:5173', 'https://localhost'],
    secureCookies: false,
  });
});
afterEach(async () => {
  await app.close();
  database.close();
  await rm(directory, { recursive: true });
});
async function login(native = true) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { password, deviceName: 'Test device', native },
  });
  expect(response.statusCode).toBe(200);
  return {
    ...response.json<{ token?: string; csrf: string; workspaceId: string; generation: string }>(),
    cookie: response.cookies[0]?.value,
  };
}
describe('password-free workspace', () => {
  beforeEach(async () => {
    await app.close();
    app = await buildApp({ syncStore: store, allowedOrigins: [] });
  });
  it('discovers, writes and reads notes without credentials, cookies or CSRF tokens', async () => {
    const workspace = await app.inject('/api/v1/workspace');
    expect(workspace.statusCode).toBe(200);
    expect(workspace.json()).toEqual(store.info());
    expect(workspace.headers['set-cookie']).toBeUndefined();
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/mutations',
      headers: { origin: 'https://localhost' },
      payload: {
        generation: store.info().generation,
        mutation: {
          id: 'open-write',
          baseRevision: 0,
          entity: { ...newNote('open-note', now), body: 'No sign-in required' },
        },
      },
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBe('https://localhost');
    expect((await app.inject('/api/v1/sync/snapshot')).json().values[0].entity.body).toBe(
      'No sign-in required',
    );
    expect((await app.inject('/api/v1/auth/session')).statusCode).toBe(404);
    expect(workspace.headers['content-security-policy']).not.toContain('upgrade-insecure-requests');
  });
  it('accepts native preflight and still validates writes and workspace generation', async () => {
    const preflight = await app.inject({
      method: 'OPTIONS',
      url: '/api/v1/sync/mutations',
      headers: {
        origin: 'https://localhost',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type',
      },
    });
    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe('https://localhost');
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/sync/mutations',
          payload: { invalid: true },
        })
      ).statusCode,
    ).toBe(400);
    const result = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/mutations',
      payload: {
        generation: 'old',
        mutation: { id: 'stale', baseRevision: 0, entity: newNote('note', now) },
      },
    });
    expect(result.json().code).toBe('reset_required');
  });
});
describe('authenticated API', () => {
  it('revokes existing sessions when the owner password changes, but retains them across normal restarts', async () => {
    const sessions = new SqliteSessionStore(database);
    sessions.bindOwner('first-password-fingerprint');
    const session = await login();
    const headers = { authorization: `Bearer ${session.token}` };
    sessions.bindOwner('first-password-fingerprint');
    expect((await app.inject({ url: '/api/v1/auth/session', headers })).statusCode).toBe(200);
    sessions.bindOwner('changed-password-fingerprint');
    expect((await app.inject({ url: '/api/v1/auth/session', headers })).statusCode).toBe(401);
  });
  it('requires a session and verifies passwords', async () => {
    expect((await app.inject('/api/v1/sync/snapshot')).statusCode).toBe(401);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/auth/login',
          payload: { password: 'wrong', deviceName: 'Test', native: true },
        })
      ).statusCode,
    ).toBe(401);
    expect(await verifyPassword(password, passwordHash)).toBe(true);
    expect(await verifyPassword(password, 'bad-hash')).toBe(false);
    await expect(hashPassword('short')).rejects.toThrow('12');
    const session = await login();
    const headers = { authorization: `Bearer ${session.token}` };
    const response = await app.inject({ url: '/api/v1/auth/session', headers });
    expect(response.json().workspaceId).toBe(session.workspaceId);
    expect(response.headers['cache-control']).toBe('no-store');
    await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers, payload: {} });
    expect((await app.inject({ url: '/api/v1/sync/snapshot', headers })).statusCode).toBe(401);
  });
  it('protects browser writes against CSRF and rejects untrusted login origins', async () => {
    const session = await login(false);
    const headers = { cookie: `session=${session.cookie}` };
    const payload = {
      generation: session.generation,
      mutation: { id: 'mutation', baseRevision: 0, entity: newNote('note', now) },
    };
    expect(
      (await app.inject({ method: 'POST', url: '/api/v1/sync/mutations', headers, payload }))
        .statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/sync/mutations',
          headers: { ...headers, 'x-csrf-token': session.csrf },
          payload,
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/auth/login',
          headers: { origin: 'https://untrusted.test' },
          payload: { password, deviceName: 'Test' },
        })
      ).statusCode,
    ).toBe(403);
  });
  it('rejects invalid payloads, expired sessions, and excessive login attempts', async () => {
    const session = await login();
    const headers = { authorization: `Bearer ${session.token}` };
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/sync/mutations',
          headers,
          payload: { generation: 'g', mutation: { unexpected: true } },
        })
      ).statusCode,
    ).toBe(400);
    database.connection
      .prepare('UPDATE sessions SET expiresAt = ?')
      .run('2000-01-01T00:00:00.000Z');
    expect((await app.inject({ url: '/api/v1/auth/session', headers })).statusCode).toBe(401);
    let status = 0;
    for (let i = 0; i < 9; i++)
      status = (
        await app.inject({
          method: 'POST',
          url: '/api/v1/auth/login',
          payload: { password: 'wrong', deviceName: 'Test' },
        })
      ).statusCode;
    expect(status).toBe(429);
  });
});
describe('SQLite sync contract', () => {
  it('is idempotent and handles two concurrent edits with a single winner', async () => {
    const { generation } = store.info();
    const note = newNote('note', now);
    const create: Mutation = { id: 'create', entity: note, baseRevision: 0 };
    const first = await store.apply(create, generation);
    expect(await store.apply(create, generation)).toEqual(first);
    expect((await store.changes(0, generation, 100)).changes).toHaveLength(1);
    await expect(
      store.apply({ ...create, entity: { ...note, title: 'other' } }, generation),
    ).rejects.toThrow('reused');
    const results = await Promise.all(
      ['phone', 'web'].map((title) =>
        store.apply({ id: title, entity: { ...note, title }, baseRevision: 1 }, generation),
      ),
    );
    expect(results.map((result) => result.status).sort()).toEqual(['accepted', 'conflict']);
    expect((await store.snapshot()).values[0]?.revision).toBe(2);
  });
  it('keeps paginated changes and blocks stale resurrection and invalid notebook references', async () => {
    const { generation } = store.info();
    const note = newNote('note', now);
    const book = newNotebook('book', 'Work', now);
    await expect(
      store.apply(
        { id: 'bad-parent', entity: { ...note, notebookId: 'book' }, baseRevision: 0 },
        generation,
      ),
    ).rejects.toThrow('missing');
    await store.apply({ id: 'book', entity: book, baseRevision: 0 }, generation);
    await store.apply(
      { id: 'note', entity: { ...note, notebookId: book.id }, baseRevision: 0 },
      generation,
    );
    await expect(
      store.apply(
        { id: 'delete-book', entity: { ...book, deleted: true }, baseRevision: 1 },
        generation,
      ),
    ).rejects.toThrow('Move all');
    await store.apply(
      { id: 'delete-note', entity: { ...note, deleted: true }, baseRevision: 1 },
      generation,
    );
    const stale = await store.apply({ id: 'stale', entity: note, baseRevision: 2 }, generation);
    expect(stale.status).toBe('conflict');
    const first = await store.changes(0, generation, 2);
    expect(first.hasMore).toBe(true);
    expect(first.nextCursor).toBe(2);
    expect((await store.changes(first.nextCursor, generation, 2)).changes).toHaveLength(1);
    await expect(store.changes(999, generation, 100)).rejects.toThrow('ahead');
    await expect(
      store.apply({ id: 'wrong-gen', entity: note, baseRevision: 2 }, 'old'),
    ).rejects.toThrow('restored');
  });
  it('backs up a live WAL database and restores intact records', async () => {
    await store.apply(
      { id: 'm', entity: newNote('note', now), baseRevision: 0 },
      store.info().generation,
    );
    const backup = await createBackup(database, join(directory, 'backups'), 1);
    const restoredPath = join(directory, 'restored.sqlite');
    await copyFile(backup, restoredPath);
    const restored = new SqliteDatabase(restoredPath);
    try {
      expect(await new SqliteSyncStore(restored).snapshot()).toEqual(await store.snapshot());
      expect(restored.connection.pragma('integrity_check', { simple: true })).toBe('ok');
    } finally {
      restored.close();
    }
  });
  it('rejects a future schema before modifying it', () => {
    const path = join(directory, 'future.sqlite');
    const future = new SqliteDatabase(path);
    future.connection.pragma('user_version = 999');
    future.close();
    expect(() => new SqliteDatabase(path)).toThrow('newer');
  });
  it('restores the same workspace with a fresh generation and revoked sessions and receipts', async () => {
    await login();
    await store.apply(
      { id: 'saved', entity: newNote('saved-note', now), baseRevision: 0 },
      store.info().generation,
    );
    const original = await store.snapshot();
    const backup = await createBackup(database, join(directory, 'backups'));
    const target = join(directory, 'recovered.sqlite');
    restoreBackup(backup, target);
    const restored = new SqliteDatabase(target);
    try {
      const restoredStore = new SqliteSyncStore(restored);
      expect(restoredStore.info().workspaceId).toBe(store.info().workspaceId);
      expect(restoredStore.info().generation).not.toBe(original.generation);
      expect((await restoredStore.snapshot()).values).toEqual(original.values);
      expect(restored.connection.prepare('SELECT * FROM sessions').all()).toEqual([]);
      expect(restored.connection.prepare('SELECT * FROM receipts').all()).toEqual([]);
      expect(() => restoreBackup(backup, target)).toThrow('empty destination');
    } finally {
      restored.close();
    }
    const invalid = join(directory, 'invalid.sqlite');
    const unused = join(directory, 'must-remain-absent.sqlite');
    await writeFile(invalid, 'This is not a SQLite database');
    expect(() => restoreBackup(invalid, unused)).toThrow();
    await expect(access(unused)).rejects.toThrow();
  });
  it('syncs notebook creation before child notes and deletion after moving notes out', async () => {
    const runtime = { id: randomUUID, now: () => now };
    const local = new MemoryStore();
    const notes = new NotesService(local, runtime);
    await notes.bind({ ...store.info(), serverUrl: '' });
    const transport: SyncTransport = {
      push: (mutation, generation) => store.apply(mutation, generation),
      pull: (cursor, generation) => store.changes(cursor, generation, 100),
      snapshot: () => store.snapshot(),
    };
    const engine = new SyncEngine(local, transport, runtime);
    const book = await notes.createNotebook('Temporary');
    const note = await notes.createNote(book.id);
    await engine.sync();
    await notes.save({ ...note, notebookId: null });
    await notes.removeNotebook(book.id);
    await engine.sync();
    const values = (await store.snapshot()).values;
    expect(values.find((value) => value.entity.id === book.id)?.entity.deleted).toBe(true);
    expect(values.find((value) => value.entity.id === note.id)?.entity).toMatchObject({
      notebookId: null,
    });
    expect((await notes.list()).every((record) => !record.dirty && !record.pending)).toBe(true);
  });
});
it('syncs two independent devices through the real authenticated API', async () => {
  const session = await login();
  function transport(): SyncTransport {
    const request = async (url: string, payload?: unknown) => {
      const response = await app.inject({
        method: payload ? 'POST' : 'GET',
        url: `/api/v1${url}`,
        headers: { authorization: `Bearer ${session.token}` },
        ...(payload
          ? {
              payload: JSON.stringify(payload),
              headers: {
                authorization: `Bearer ${session.token}`,
                'content-type': 'application/json',
              },
            }
          : {}),
      });
      if (response.statusCode !== 200) throw new SyncError('invalid', response.body);
      return response.json();
    };
    return {
      push: async (mutation, generation) =>
        resultSchema.parse(await request('/sync/mutations', { mutation, generation })),
      pull: async (cursor, generation) =>
        pageSchema.parse(await request(`/sync/changes?cursor=${cursor}&generation=${generation}`)),
      snapshot: async () => snapshotSchema.parse(await request('/sync/snapshot')),
    };
  }
  const runtime = { id: randomUUID, now: () => now };
  const aStore = new MemoryStore();
  const bStore = new MemoryStore();
  const a = new NotesService(aStore, runtime);
  const b = new NotesService(bStore, runtime);
  for (const client of [a, b])
    await client.bind({
      workspaceId: session.workspaceId,
      generation: session.generation,
      serverUrl: '',
    });
  const aSync = new SyncEngine(aStore, transport(), runtime);
  const bSync = new SyncEngine(bStore, transport(), runtime);
  const note = await a.createNote();
  await aSync.sync();
  await bSync.sync();
  await a.save({ ...note, body: 'Phone edits offline' });
  await b.save({ ...(bStore.records.get(note.id)!.draft as Note), body: 'Browser edits offline' });
  await aSync.sync();
  await bSync.sync();
  expect(bStore.records.get(note.id)?.conflict?.remote?.entity).toMatchObject({
    body: 'Phone edits offline',
  });
  expect(bStore.records.get(note.id)?.draft).toMatchObject({ body: 'Browser edits offline' });
  await b.resolve(note.id, 'both');
  await bSync.sync();
  await aSync.sync();
  expect(
    (await a.list()).map((item) => item.draft).sort((x, y) => x.id.localeCompare(y.id)),
  ).toEqual((await b.list()).map((item) => item.draft).sort((x, y) => x.id.localeCompare(y.id)));
});
