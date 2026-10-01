import {
  DomainError,
  newNote,
  newNotebook,
  validateEntity,
  type Entity,
  type Note,
} from '@absolute/domain';
import type { LocalNoteStore, LocalRecord, LocalTransaction, Runtime, SyncMeta } from './ports';

export function localRecord(entity: Entity): LocalRecord {
  return { id: entity.id, draft: entity, base: null, dirty: true, pending: null, conflict: null };
}

export class NotesService {
  constructor(
    private readonly store: LocalNoteStore,
    private readonly runtime: Runtime,
  ) {}

  async bind(meta: Omit<SyncMeta, 'cursor'>): Promise<void> {
    await this.store.transaction(async (tx) => {
      const previous = await tx.meta();
      if (
        previous &&
        (previous.workspaceId !== meta.workspaceId || previous.serverUrl !== meta.serverUrl)
      )
        throw new DomainError(
          'This device belongs to another workspace. Export your notes and use a separate browser profile or app installation.',
        );
      if (!previous) await tx.setMeta({ ...meta, cursor: 0 });
    });
  }

  list(): Promise<LocalRecord[]> {
    return this.store.transaction((tx) => tx.all());
  }
  meta(): Promise<SyncMeta | undefined> {
    return this.store.transaction((tx) => tx.meta());
  }

  async createNote(
    notebookId: string | null = null,
    template: 'note' | 'list' = 'note',
  ): Promise<Note> {
    const note = newNote(this.runtime.id(), this.runtime.now(), notebookId);
    note.template = template;
    if (template === 'list') note.body = '- [ ] ';
    await this.store.transaction(async (tx) => {
      await this.checkNotebook(tx, note);
      await tx.put(localRecord(note));
    });
    return note;
  }

  async tagNotes(ids: string[], tag: string, remove = false): Promise<void> {
    const name = tag.trim();
    if (!name || name.length > 50) throw new DomainError('Use a tag between 1 and 50 characters.');
    await this.store.transaction(async (tx) => {
      for (const id of new Set(ids)) {
        const record = await tx.get(id);
        if (!record || record.draft.kind !== 'note' || record.draft.deleted)
          throw new DomainError('One of these notes no longer exists.');
        const tags = record.draft.tags ?? [];
        const matching = (value: string) => value.toLocaleLowerCase() === name.toLocaleLowerCase();
        const next = remove
          ? tags.filter((value) => !matching(value))
          : tags.some(matching)
            ? tags
            : [...tags, name];
        const draft = { ...record.draft, tags: next, updatedAt: this.runtime.now() };
        validateEntity(draft);
        await tx.put({ ...record, draft, dirty: true });
      }
    });
  }

  async createNotebook(title: string): Promise<Entity> {
    const notebook = newNotebook(this.runtime.id(), title, this.runtime.now());
    await this.store.transaction((tx) => tx.put(localRecord(notebook)));
    return notebook;
  }

  async save(entity: Entity): Promise<void> {
    validateEntity(entity);
    await this.store.transaction(async (tx) => {
      const record = await tx.get(entity.id);
      if (!record || record.draft.deleted) throw new DomainError('This item no longer exists.');
      if (record.draft.kind !== entity.kind || record.draft.createdAt !== entity.createdAt)
        throw new DomainError('Item identity cannot be changed.');
      await this.checkNotebook(tx, entity);
      await tx.put({ ...record, draft: { ...entity, updatedAt: this.runtime.now() }, dirty: true });
    });
  }

  async removeNotebook(id: string): Promise<void> {
    await this.store.transaction(async (tx) => {
      const record = await tx.get(id);
      if (!record || record.draft.kind !== 'notebook') throw new DomainError('Notebook not found.');
      const all = await tx.all();
      if (
        all.some(
          (item) =>
            item.draft.kind === 'note' && item.draft.notebookId === id && !item.draft.deleted,
        )
      )
        throw new DomainError(
          'Move all notes, including trashed notes, out of this notebook first.',
        );
      await tx.put({
        ...record,
        draft: { ...record.draft, deleted: true, updatedAt: this.runtime.now() },
        dirty: true,
      });
    });
  }

  async resolve(id: string, choice: 'local' | 'remote' | 'both'): Promise<void> {
    await this.store.transaction(async (tx) => {
      const record = await tx.get(id);
      if (!record?.conflict) throw new DomainError('This conflict has already been resolved.');
      const remote = record.conflict.remote;
      if (choice === 'remote') {
        if (record.draft.kind === 'notebook' && (!remote || remote.entity.deleted))
          await this.moveNotebookChildren(tx, id, null);
        await tx.put({
          ...record,
          draft: remote?.entity ?? { ...record.draft, deleted: true },
          base: remote,
          dirty: false,
          pending: null,
          conflict: null,
        });
      } else if (choice === 'both' || remote?.entity.deleted) {
        const copy = {
          ...record.draft,
          id: this.runtime.id(),
          title: `${record.draft.title.slice(0, 185)} (kopia lokalna)`,
          deleted: false,
          createdAt: this.runtime.now(),
          updatedAt: this.runtime.now(),
        };
        await tx.put(localRecord(copy));
        if (copy.kind === 'notebook') await this.moveNotebookChildren(tx, id, copy.id);
        await tx.put({
          ...record,
          draft: remote?.entity ?? { ...record.draft, deleted: true },
          base: remote,
          dirty: false,
          pending: null,
          conflict: null,
        });
      } else {
        await tx.put({ ...record, base: remote, dirty: true, pending: null, conflict: null });
      }
    });
  }

  async importEntities(entities: Entity[]): Promise<number> {
    // Always import as new items. One transaction avoids a partial archive import.
    const ids = new Map<string, string>();
    for (const entity of entities) {
      validateEntity(entity);
      if (ids.has(entity.id)) throw new DomainError('The archive contains duplicate IDs.');
      ids.set(entity.id, this.runtime.id());
    }
    await this.store.transaction(async (tx) => {
      for (const entity of entities) {
        const copy = {
          ...entity,
          id: ids.get(entity.id)!,
          createdAt: this.runtime.now(),
          updatedAt: this.runtime.now(),
        };
        if (copy.kind === 'note' && copy.notebookId) {
          const parent = entities.find(
            (item) => item.id === copy.notebookId && item.kind === 'notebook' && !item.deleted,
          );
          copy.notebookId = parent ? ids.get(parent.id)! : null;
        }
        await tx.put(localRecord(copy));
      }
    });
    return entities.length;
  }

  private async checkNotebook(tx: LocalTransaction, entity: Entity): Promise<void> {
    if (entity.kind === 'note' && entity.notebookId && !entity.deleted) {
      const parent = await tx.get(entity.notebookId);
      if (!parent || parent.draft.kind !== 'notebook' || parent.draft.deleted)
        throw new DomainError('Choose an existing notebook.');
    }
  }

  private async moveNotebookChildren(
    tx: LocalTransaction,
    from: string,
    to: string | null,
  ): Promise<void> {
    for (const child of await tx.all()) {
      if (child.draft.kind === 'note' && child.draft.notebookId === from && !child.draft.deleted)
        await tx.put({
          ...child,
          draft: { ...child.draft, notebookId: to, updatedAt: this.runtime.now() },
          pending: null,
          dirty: true,
        });
    }
  }
}
