import { Capacitor } from '@capacitor/core';
import { NotesService, SyncEngine, type LocalNoteStore } from '@absolute/client-core';
import { IndexedDbStore } from './adapters/indexeddb-store';
import { HttpTransport } from './adapters/http';
export const runtime = { id: () => crypto.randomUUID(), now: () => new Date().toISOString() };
export interface Application {
  store: LocalNoteStore;
  notes: NotesService;
  transport: HttpTransport | null;
  sync: SyncEngine | null;
  connect(serverUrl: string, password: string): Promise<void>;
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
    async connect(serverUrl, password) {
      const previous = await notes.meta();
      const normalized = Capacitor.isNativePlatform() ? normalizeServerUrl(serverUrl) : '';
      if (previous && previous.serverUrl !== normalized)
        throw new Error(
          'Use the original server for this workspace. Export notes before switching servers.',
        );
      const transport = new HttpTransport(normalized);
      if (previous) transport.expectWorkspace(previous.workspaceId);
      await transport.initialize();
      const session = await transport.login(password);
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
    await app.transport.initialize();
    app.sync = new SyncEngine(store, app.transport, runtime);
  }
  return app;
}
export function normalizeServerUrl(input: string): string {
  const url = new URL(input);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new Error('Enter an HTTPS server origin, for example https://notes.home.arpa.');
  return url.origin;
}
