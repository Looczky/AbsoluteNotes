import { sameEntity, type VersionedEntity } from '@absolute/domain';
import {
  SyncError,
  type LocalNoteStore,
  type LocalTransaction,
  type Runtime,
  type SyncTransport,
} from './ports';

export class SyncEngine {
  private running: Promise<void> | null = null;
  constructor(
    private readonly store: LocalNoteStore,
    private readonly transport: SyncTransport,
    private readonly runtime: Runtime,
  ) {}

  sync(): Promise<void> {
    if (this.running) return this.running;
    this.running = this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run(): Promise<void> {
    // Check generation before sending any edits (including after a server restore).
    await this.pull();
    const records = await this.store.transaction((tx) => tx.all());
    // Create notebooks before their notes; remove notebooks after notes have moved.
    const order = (value: (typeof records)[number]) =>
      value.draft.kind === 'notebook' ? (value.draft.deleted ? 2 : 0) : 1;
    records.sort((a, b) => order(a) - order(b));
    for (const item of records) {
      const pending = await this.store.transaction(async (tx) => {
        const record = await tx.get(item.id);
        if (!record || record.conflict || (!record.dirty && !record.pending)) return null;
        const mutation = record.pending ?? {
          id: this.runtime.id(),
          baseRevision: record.base?.revision ?? 0,
          entity: record.draft,
        };
        await tx.put({ ...record, pending: mutation });
        return mutation;
      });
      if (!pending) continue;
      const meta = await this.store.transaction((tx) => tx.meta());
      if (!meta) throw new SyncError('authentication', 'Connect to your server first.');
      const result = await this.transport.push(pending, meta.generation);
      await this.store.transaction(async (tx) => {
        const record = (await tx.get(item.id))!;
        if (result.status === 'accepted') {
          const changed = !sameEntity(record.draft, pending.entity);
          await tx.put({
            ...record,
            base: result.current,
            draft: changed ? record.draft : result.current.entity,
            dirty: changed,
            pending: null,
          });
        } else {
          await tx.put({
            ...record,
            base: result.current,
            pending: null,
            dirty: false,
            conflict: { remote: result.current },
          });
        }
      });
    }
    await this.pull();
  }

  private async pull(): Promise<void> {
    let more = true;
    while (more) {
      const meta = await this.store.transaction((tx) => tx.meta());
      if (!meta) throw new SyncError('authentication', 'Connect to your server first.');
      try {
        const page = await this.transport.pull(meta.cursor, meta.generation);
        if (
          page.generation !== meta.generation ||
          page.nextCursor < meta.cursor ||
          (page.hasMore && page.nextCursor === meta.cursor)
        )
          throw new SyncError('invalid', 'Invalid sync response.');
        await this.store.transaction(async (tx) => {
          for (const change of page.changes) await this.receive(tx, change.value);
          await tx.setMeta({ ...meta, cursor: page.nextCursor });
        });
        more = page.hasMore;
      } catch (error) {
        if (!(error instanceof SyncError) || error.code !== 'reset_required') throw error;
        const snapshot = await this.transport.snapshot();
        await this.store.transaction(async (tx) => {
          const incoming = new Map(snapshot.values.map((value) => [value.entity.id, value]));
          for (const record of await tx.all()) {
            const remote = incoming.get(record.id) ?? null;
            // A generation reset invalidates previous acknowledgements and immutable requests.
            // Preserve local versions for explicit recovery instead of silently replaying them.
            if (
              record.dirty ||
              record.pending ||
              record.conflict ||
              (record.base && (!remote || !sameEntity(record.draft, remote.entity)))
            ) {
              await tx.put({
                ...record,
                base: remote,
                pending: null,
                dirty: false,
                conflict: { remote },
              });
            } else if (remote) await tx.put({ ...record, base: remote, draft: remote.entity });
            incoming.delete(record.id);
          }
          for (const value of incoming.values()) await this.receive(tx, value);
          await tx.setMeta({ ...meta, generation: snapshot.generation, cursor: snapshot.cursor });
        });
        more = false;
      }
    }
  }

  private async receive(tx: LocalTransaction, value: VersionedEntity): Promise<void> {
    const record = await tx.get(value.entity.id);
    if (!record) {
      await tx.put({
        id: value.entity.id,
        draft: value.entity,
        base: value,
        dirty: false,
        pending: null,
        conflict: null,
      });
    } else if (record.conflict) {
      if (value.revision >= (record.base?.revision ?? 0))
        await tx.put({ ...record, base: value, conflict: { remote: value } });
    } else if (!record.dirty && !record.pending && value.revision > (record.base?.revision ?? 0)) {
      await tx.put({ ...record, base: value, draft: value.entity });
    }
    // Pending edits keep their original base so the server can detect a real conflict.
  }
}
