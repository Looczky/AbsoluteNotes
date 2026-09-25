import { describe, expect, it, vi } from 'vitest';
import {
  decideMutation,
  newNote,
  type Change,
  type Mutation,
  type MutationResult,
  type VersionedEntity,
} from '@absolute/domain';
import { NotesService, localRecord } from './notes';
import { SyncEngine } from './sync';
import { SyncError, type SyncTransport } from './ports';
import { MemoryStore, testRuntime } from '../../../tests/helpers/memory-store';

class TestTransport implements SyncTransport {
  generation = 'g';
  values = new Map<string, VersionedEntity>();
  receipts = new Map<string, MutationResult>();
  changes: Change[] = [];
  loseReply = false;
  async push(mutation: Mutation) {
    const result =
      this.receipts.get(mutation.id) ??
      decideMutation(this.values.get(mutation.entity.id) ?? null, mutation);
    if (!this.receipts.has(mutation.id)) {
      this.receipts.set(mutation.id, result);
      if (result.status === 'accepted') {
        this.values.set(mutation.entity.id, result.current);
        this.changes.push({ cursor: this.changes.length + 1, value: result.current });
      }
    }
    if (this.loseReply) {
      this.loseReply = false;
      throw new SyncError('network', 'Lost response');
    }
    return result;
  }
  async pull(cursor: number, generation: string) {
    if (generation !== this.generation) throw new SyncError('reset_required', 'Restored');
    const changes = this.changes.filter((change) => change.cursor > cursor).slice(0, 1);
    return {
      generation,
      changes,
      nextCursor: changes.at(-1)?.cursor ?? cursor,
      hasMore: this.changes.length > (changes.at(-1)?.cursor ?? cursor),
    };
  }
  async snapshot() {
    return {
      generation: this.generation,
      cursor: this.changes.length,
      values: [...this.values.values()],
    };
  }
}
async function setup(transport = new TestTransport()) {
  const store = new MemoryStore();
  const runtime = testRuntime();
  const notes = new NotesService(store, runtime);
  await notes.bind({ workspaceId: 'workspace', serverUrl: '', generation: 'g' });
  return { store, runtime, notes, transport, engine: new SyncEngine(store, transport, runtime) };
}
describe('durable synchronization', () => {
  it('syncs creation, remote changes and deletion with ordered pages', async () => {
    const { notes, engine, transport, store, runtime } = await setup();
    const book = await notes.createNotebook('Work');
    const note = await notes.createNote(book.id);
    await engine.sync();
    expect((await notes.list()).every((record) => !record.dirty && !record.pending)).toBe(true);
    expect(store.metadata?.cursor).toBe(2);
    await transport.push({
      id: 'remote',
      entity: { ...note, title: 'Changed on phone' },
      baseRevision: 1,
    });
    const remote = newNote('remote-note', runtime.now());
    await transport.push({ id: 'remote-create', entity: remote, baseRevision: 0 });
    await engine.sync();
    expect(store.records.get(note.id)?.draft.title).toBe('Changed on phone');
    expect(store.records.has(remote.id)).toBe(true);
    await notes.save({ ...note, deleted: true });
    await engine.sync();
    expect(transport.values.get(note.id)?.entity.deleted).toBe(true);
  });
  it('retries a lost response with the exact immutable mutation and survives restart', async () => {
    const { notes, engine, transport, store, runtime } = await setup();
    const note = await notes.createNote();
    transport.loseReply = true;
    await expect(engine.sync()).rejects.toThrow('Lost response');
    const pending = structuredClone(store.records.get(note.id)?.pending);
    await new SyncEngine(store, transport, runtime).sync();
    expect(transport.receipts.has(pending!.id)).toBe(true);
    expect(transport.changes).toHaveLength(1);
    expect(store.records.get(note.id)).toMatchObject({ pending: null, dirty: false });
  });
  it('retains newer typing while an earlier mutation is in flight', async () => {
    const { notes, engine, transport, store } = await setup();
    const note = await notes.createNote();
    const push = transport.push.bind(transport);
    let first = true;
    transport.push = async (mutation) => {
      if (first) {
        first = false;
        await notes.save({ ...note, body: 'Typed during sync' });
      }
      return push(mutation);
    };
    await engine.sync();
    expect(store.records.get(note.id)).toMatchObject({
      dirty: true,
      draft: { body: 'Typed during sync' },
    });
    await engine.sync();
    expect(transport.values.get(note.id)?.entity).toMatchObject({ body: 'Typed during sync' });
  });
  it('preserves both versions on conflict and updates the remote conflict version', async () => {
    const { notes, engine, transport, store } = await setup();
    const note = await notes.createNote();
    await engine.sync();
    await notes.save({ ...note, body: 'Local' });
    await transport.push({ id: 'remote-1', entity: { ...note, body: 'Remote' }, baseRevision: 1 });
    await engine.sync();
    expect(store.records.get(note.id)).toMatchObject({
      draft: { body: 'Local' },
      conflict: { remote: { entity: { body: 'Remote' } } },
    });
    await transport.push({
      id: 'remote-2',
      entity: { ...note, body: 'Newer remote' },
      baseRevision: 2,
    });
    await engine.sync();
    expect(store.records.get(note.id)?.conflict?.remote?.entity).toMatchObject({
      body: 'Newer remote',
    });
    await notes.resolve(note.id, 'both');
    await engine.sync();
    expect(transport.values.size).toBe(2);
  });
  it('preserves recovery conflicts when the server generation changes', async () => {
    const { notes, engine, transport, store, runtime } = await setup();
    const note = await notes.createNote();
    await engine.sync();
    const removed = newNote('removed-after-backup', runtime.now());
    store.records.set(removed.id, {
      ...localRecord(removed),
      base: { entity: removed, revision: 1 },
      dirty: false,
    });
    await notes.save({ ...note, body: 'Keep me' });
    const unchanged = newNote('unchanged', runtime.now());
    await transport.push({ id: 'unchanged', entity: unchanged, baseRevision: 0 });
    await engine.sync();
    await notes.save({ ...note, body: 'Keep latest local' });
    const fresh = newNote('snapshot-only', runtime.now());
    await transport.push({ id: 'fresh', entity: fresh, baseRevision: 0 });
    transport.generation = 'restored';
    await engine.sync();
    expect(store.metadata?.generation).toBe('restored');
    expect(store.records.get(note.id)?.draft).toMatchObject({ body: 'Keep latest local' });
    expect(store.records.get(note.id)?.conflict).not.toBeNull();
    expect(store.records.get(removed.id)?.conflict).toEqual({ remote: null });
    expect(store.records.get(fresh.id)?.draft).toEqual(fresh);
  });
  it('rejects unbound sync and invalid/nonadvancing pages without losing data', async () => {
    const { store, runtime, transport, engine, notes } = await setup();
    const note = await notes.createNote();
    for (const page of [
      { generation: 'wrong', changes: [], nextCursor: 0, hasMore: false },
      { generation: 'g', changes: [], nextCursor: -1, hasMore: false },
      { generation: 'g', changes: [], nextCursor: 0, hasMore: true },
    ]) {
      transport.pull = async () => page;
      await expect(engine.sync()).rejects.toThrow('Invalid sync');
    }
    expect(store.records.get(note.id)?.dirty).toBe(true);
    await expect(new SyncEngine(new MemoryStore(), transport, runtime).sync()).rejects.toThrow(
      'Connect',
    );
  });
  it('deduplicates concurrent sync triggers and releases its lock after failure', async () => {
    const { transport, engine } = await setup();
    transport.pull = vi.fn().mockRejectedValue(new SyncError('authentication', 'Sign in'));
    const a = engine.sync();
    const b = engine.sync();
    expect(a).toBe(b);
    await expect(a).rejects.toThrow('Sign in');
    await expect(engine.sync()).rejects.toThrow('Sign in');
    expect(transport.pull).toHaveBeenCalledTimes(2);
  });
});
