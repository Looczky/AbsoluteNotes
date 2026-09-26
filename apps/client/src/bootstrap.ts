import { Capacitor } from '@capacitor/core';
import { NotesService, SyncEngine, type LocalNoteStore } from '@absolute/client-core';
import { IndexedDbStore } from './adapters/indexeddb-store';
import { HttpTransport } from './adapters/http';
import { createId, normalizeServerUrl } from './connection';
export const runtime = { id: createId, now: () => new Date().toISOString() };
export interface Application {
  store: LocalNoteStore;
  notes: NotesService;
  transport: HttpTransport | null;
  sync: SyncEngine | null;
  autoConnect: boolean;
  connect(serverUrl: string): Promise<void>;
}
export async function bootstrap(): Promise<Application> {
  if (!Capacitor.isNativePlatform() && navigator.storage?.persist) {
    // Best effort: the UI still treats server backups/export as the recovery path.
    void navigator.storage.persist().catch(() => false);
  }
  const store = Capacitor.isNativePlatform()
    ? await (await import('./adapters/native-store')).createNativeStore()
    : new IndexedDbStore();
  const notes = new NotesService(store, runtime);
  const meta = await notes.meta();
  const app: Application = {
    store,
    notes,
    transport: null,
    sync: null,
    autoConnect: !Capacitor.isNativePlatform(),
    async connect(serverUrl) {
      const previous = await notes.meta();
      const normalized = Capacitor.isNativePlatform() ? normalizeServerUrl(serverUrl) : '';
      if (previous && previous.serverUrl !== normalized)
        throw new Error(
          'Use the original server for this workspace. Export notes before switching servers.',
        );
      const transport = new HttpTransport(normalized);
      if (previous) transport.expectWorkspace(previous.workspaceId);
      const session = await transport.workspace();
      await notes.bind({
        workspaceId: session.workspaceId,
        generation: session.generation,
        serverUrl: normalized,
      });
      transport.expectWorkspace(session.workspaceId);
      app.transport = transport;
      app.sync = new SyncEngine(store, transport, runtime);
    },
  };
  if (meta) {
    app.transport = new HttpTransport(meta.serverUrl);
    app.transport.expectWorkspace(meta.workspaceId);
    app.sync = new SyncEngine(store, app.transport, runtime);
  }
  return app;
}
