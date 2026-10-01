import { describe, expect, it } from 'vitest';
import { newNote, newNotebook } from '@absolute/domain';
import { NotesService, localRecord } from './notes';
import { MemoryStore, testRuntime } from '../../../tests/helpers/memory-store';

function setup() {
  const store = new MemoryStore();
  const runtime = testRuntime();
  return { store, runtime, notes: new NotesService(store, runtime) };
}
describe('offline note operations', () => {
  it('creates lists and adds or removes bulk tags without losing content', async () => {
    const { notes } = setup();
    const list = await notes.createNote(null, 'list');
    const note = await notes.createNote();
    expect(list).toMatchObject({ template: 'list', body: '- [ ] ' });
    expect(list.tags).toBeUndefined();
    await notes.save({ ...list, body: '- [x] Milk', tags: ['Home'] });
    await notes.tagNotes([list.id, note.id, list.id], ' Shopping ');
    await notes.tagNotes([list.id, note.id], 'shopping');
    expect((await notes.list()).find((item) => item.id === list.id)?.draft).toMatchObject({
      body: '- [x] Milk',
      tags: ['Home', 'Shopping'],
    });
    expect((await notes.list()).find((item) => item.id === note.id)?.draft).toMatchObject({
      tags: ['Shopping'],
    });
    await notes.tagNotes([list.id, note.id], 'SHOPPING', true);
    expect((await notes.list()).find((item) => item.id === list.id)?.draft).toMatchObject({
      tags: ['Home'],
    });
    expect((await notes.list()).find((item) => item.id === note.id)?.draft).toMatchObject({
      tags: [],
    });
  });
  it('rejects invalid bulk tags atomically', async () => {
    const { notes } = setup();
    const first = await notes.createNote();
    const full = await notes.createNote();
    await notes.save({ ...full, tags: Array.from({ length: 50 }, (_, i) => `tag ${i}`) });
    await expect(notes.tagNotes([first.id], ' ')).rejects.toThrow('between 1 and 50');
    await expect(notes.tagNotes([first.id], 'x'.repeat(51))).rejects.toThrow('between 1 and 50');
    await expect(notes.tagNotes([first.id, full.id], 'extra')).rejects.toThrow('up to 50 tags');
    await expect(notes.tagNotes([first.id, 'missing'], 'extra')).rejects.toThrow(
      'no longer exists',
    );
    expect((await notes.list()).find((item) => item.id === first.id)?.draft).toEqual(first);
  });
  it('binds a workspace once and rejects a different server or workspace', async () => {
    const { notes } = setup();
    const binding = { workspaceId: 'w', serverUrl: '', generation: 'g' };
    await notes.bind(binding);
    await notes.bind({ ...binding, generation: 'next' });
    expect(await notes.meta()).toEqual({ ...binding, cursor: 0 });
    await expect(notes.bind({ ...binding, workspaceId: 'other' })).rejects.toThrow(
      'another workspace',
    );
    await expect(notes.bind({ ...binding, serverUrl: 'https://other' })).rejects.toThrow(
      'another workspace',
    );
  });
  it('durably creates, edits, pins, trashes and restores', async () => {
    const { notes } = setup();
    const note = await notes.createNote();
    await notes.save({ ...note, body: '- [ ] Read', pinned: true, trashed: true });
    let record = (await notes.list())[0]!;
    expect(record.draft).toMatchObject({ body: '- [ ] Read', pinned: true, trashed: true });
    expect(record.dirty).toBe(true);
    await notes.save({
      ...record.draft,
      kind: 'note',
      body: '- [x] Read',
      notebookId: null,
      pinned: true,
      trashed: false,
    });
    record = (await notes.list())[0]!;
    expect(record.draft).toMatchObject({ trashed: false });
    await expect(notes.save(newNote('missing', '2026-09-25T12:00:00.000Z'))).rejects.toThrow(
      'no longer',
    );
    await expect(notes.save({ ...note, createdAt: '2026-09-24T12:00:00.000Z' })).rejects.toThrow(
      'identity',
    );
    await expect(notes.save(newNotebook(note.id, 'replacement', note.createdAt))).rejects.toThrow(
      'identity',
    );
    await notes.save({ ...note, deleted: true });
    await expect(notes.save(note)).rejects.toThrow('no longer');
  });
  it('checks notebook membership and refuses removal of nonempty notebooks', async () => {
    const { notes } = setup();
    await expect(notes.createNote('missing')).rejects.toThrow('existing notebook');
    const book = await notes.createNotebook('Work');
    const note = await notes.createNote(book.id);
    await expect(notes.createNote(note.id)).rejects.toThrow('existing notebook');
    await expect(notes.removeNotebook(book.id)).rejects.toThrow('Move all');
    await expect(notes.removeNotebook(note.id)).rejects.toThrow('not found');
    await expect(notes.removeNotebook('missing')).rejects.toThrow('not found');
    await notes.save({ ...note, notebookId: null });
    await notes.removeNotebook(book.id);
    await expect(notes.createNote(book.id)).rejects.toThrow('existing notebook');
    await expect(notes.save({ ...note, notebookId: book.id })).rejects.toThrow('existing notebook');
  });
  it('imports as new IDs, preserves relationships, and fails atomically on invalid archives', async () => {
    const { notes, runtime } = setup();
    const book = newNotebook('book', 'Work', runtime.now());
    const note = newNote('note', runtime.now(), book.id);
    expect(await notes.importEntities([note, book, newNote('orphan', runtime.now(), 'gone')])).toBe(
      3,
    );
    const imported = await notes.list();
    const parent = imported.find((item) => item.draft.kind === 'notebook')!;
    expect(
      imported.find((item) => item.draft.kind === 'note' && item.draft.notebookId)?.draft,
    ).toMatchObject({ notebookId: parent.id });
    await expect(notes.importEntities([note, note])).rejects.toThrow('duplicate');
    await expect(notes.importEntities([{ ...note, title: 'a'.repeat(201) }])).rejects.toThrow();
    expect(await notes.list()).toHaveLength(3);
  });
  for (const choice of ['local', 'remote', 'both'] as const) {
    it(`preserves offline child notes when resolving a deleted notebook using ${choice}`, async () => {
      const { notes, store } = setup();
      const book = await notes.createNotebook('Ideas');
      const note = await notes.createNote(book.id);
      await notes.createNote();
      const deleted = await notes.createNote(book.id);
      await notes.save({ ...deleted, deleted: true });
      const record = store.records.get(book.id)!;
      store.records.set(book.id, {
        ...record,
        conflict: { remote: { revision: 2, entity: { ...book, deleted: true } } },
      });
      await notes.resolve(book.id, choice);
      const records = await notes.list();
      const parent = records.find((item) => item.draft.kind === 'notebook' && !item.draft.deleted);
      expect(store.records.get(note.id)?.draft).toMatchObject({
        notebookId: choice === 'remote' ? null : parent!.id,
      });
      expect(store.records.get(note.id)?.dirty).toBe(true);
      expect(store.records.get(deleted.id)?.draft).toMatchObject({
        deleted: true,
        notebookId: book.id,
      });
    });
  }
  for (const choice of ['local', 'remote', 'both'] as const) {
    for (const remoteState of ['live', 'deleted', 'missing'] as const) {
      it(`resolves ${remoteState} conflicts using ${choice}`, async () => {
        const { store, notes, runtime } = setup();
        const note = newNote('original', runtime.now());
        const remote =
          remoteState === 'missing'
            ? null
            : {
                entity: { ...note, title: 'server', deleted: remoteState === 'deleted' },
                revision: 2,
              };
        store.records.set(note.id, {
          ...localRecord({ ...note, title: 'local' }),
          conflict: { remote },
        });
        await notes.resolve(note.id, choice);
        const records = await notes.list();
        expect(records.every((item) => item.conflict === null)).toBe(true);
        if (choice === 'both' || (choice === 'local' && remoteState === 'deleted'))
          expect(records).toHaveLength(2);
        else if (choice === 'local')
          expect(records[0]).toMatchObject({ dirty: true, draft: { title: 'local' } });
        else
          expect(records[0]).toMatchObject({
            dirty: false,
            draft: { title: remoteState === 'missing' ? 'local' : 'server' },
          });
        await expect(notes.resolve(note.id, choice)).rejects.toThrow('already');
      });
    }
  }
});
