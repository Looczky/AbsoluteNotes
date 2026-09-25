import { useRef, useState } from 'react';
import { Download, HardDrive, LogOut, Trash2, Upload, X } from 'lucide-react';
import { archiveSchema } from '@absolute/contracts';
import type { LocalRecord } from '@absolute/client-core';
import type { Entity } from '@absolute/domain';
import { saveFile } from '../adapters/files';
import type { Application } from '../bootstrap';

export function Settings({
  app,
  records,
  close,
  imported,
  signIn,
}: {
  app: Application;
  records: LocalRecord[];
  close(): void;
  imported(): Promise<void>;
  signIn(): void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function exportAll() {
    try {
      const entities: Entity[] = records
        .filter((record) => !record.draft.deleted)
        .map((record) => record.draft);
      // Include the remote side of conflicts as independent copies in exports.
      for (const record of records)
        if (record.conflict?.remote && !record.conflict.remote.entity.deleted)
          entities.push({
            ...record.conflict.remote.entity,
            id: crypto.randomUUID(),
            title: `${record.conflict.remote.entity.title.slice(0, 183)} (server copy)`,
          });
      const archive = {
        format: 'absolute-notes',
        version: 1,
        exportedAt: new Date().toISOString(),
        entities,
      };
      await saveFile(
        `absolute-notes-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify(archive, null, 2),
        'application/json',
      );
      setMessage('Archive exported. Keep it somewhere separate from this device.');
    } catch (error) {
      setMessage(String(error));
    }
  }
  async function importFile(selected: File) {
    setBusy(true);
    try {
      if (selected.size > 50 * 1024 * 1024)
        throw new Error('Archive is too large. The import limit is 50 MB.');
      const archive = archiveSchema.parse(JSON.parse(await selected.text()));
      const count = await app.notes.importEntities(archive.entities);
      await imported();
      setMessage(`Imported ${count} items as new copies.`);
    } catch (error) {
      setMessage(error instanceof Error ? `Import failed: ${error.message}` : 'Import failed.');
    } finally {
      setBusy(false);
      if (file.current) file.current.value = '';
    }
  }
  async function notebookAction(operation: () => Promise<void>) {
    try {
      await operation();
      await imported();
      setMessage('Notebook updated.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not update notebook.');
    }
  }
  return (
    <div className="modal-backdrop" onClick={close}>
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header>
          <div>
            <span className="eyebrow">YOUR WORKSPACE</span>
            <h2 id="settings-title">Settings & backups</h2>
          </div>
          <button className="icon-button" aria-label="Close settings" onClick={close}>
            <X size={20} />
          </button>
        </header>
        <div className="settings-server">
          <HardDrive size={22} />
          <div>
            <strong>Your private server</strong>
            <p>{app.transport?.serverUrl || location.origin}</p>
          </div>
          <span className="pill">Self-hosted</span>
        </div>
        <p className="muted">
          Your notes are saved on this device and synced to your server. Server backups run daily.
          An exported archive gives you an additional copy you control.
        </p>
        <div className="settings-row">
          <div>
            <strong>Export all notes</strong>
            <p>A complete JSON archive, including notebooks and conflict copies.</p>
          </div>
          <button
            onClick={() => {
              void exportAll();
            }}
          >
            <Download size={16} /> Export
          </button>
        </div>
        <div className="settings-row">
          <div>
            <strong>Import an archive</strong>
            <p>Imports as new copies, preserving your existing notes.</p>
          </div>
          <button disabled={busy} onClick={() => file.current?.click()}>
            <Upload size={16} />
            {busy ? 'Importing…' : 'Import'}
          </button>
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(event) => {
              const selected = event.target.files?.[0];
              if (selected) void importFile(selected);
            }}
          />
        </div>
        {message && (
          <p className="settings-message" role="status">
            {message}
          </p>
        )}
        <div className="notebook-settings">
          <h3>Notebooks</h3>
          {records
            .filter(
              (record) =>
                record.draft.kind === 'notebook' && (!record.draft.deleted || record.conflict),
            )
            .map((record) => (
              <div key={record.id} className="notebook-setting">
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    const title = String(new FormData(event.currentTarget).get('title') ?? '');
                    void notebookAction(() => app.notes.save({ ...record.draft, title }));
                  }}
                >
                  <input
                    name="title"
                    aria-label={`Rename notebook ${record.draft.title}`}
                    defaultValue={record.draft.title}
                    maxLength={200}
                    required
                  />
                  <button type="submit">Rename</button>
                  <button
                    type="button"
                    aria-label={`Delete notebook ${record.draft.title}`}
                    onClick={() => {
                      if (
                        window.confirm('Delete this empty notebook? Notes must be moved out first.')
                      )
                        void notebookAction(() => app.notes.removeNotebook(record.id));
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </form>
                {record.conflict && (
                  <div className="notebook-conflict">
                    <p>
                      Notebook conflict. Server version:{' '}
                      {record.conflict.remote?.entity.title ?? 'Deleted'}
                    </p>
                    <button
                      onClick={() => {
                        void notebookAction(() => app.notes.resolve(record.id, 'local'));
                      }}
                    >
                      Use mine
                    </button>
                    <button
                      onClick={() => {
                        void notebookAction(() => app.notes.resolve(record.id, 'remote'));
                      }}
                    >
                      Use server
                    </button>
                  </div>
                )}
              </div>
            ))}
          {!records.some((record) => record.draft.kind === 'notebook' && !record.draft.deleted) && (
            <p className="muted">Create a notebook from the sidebar.</p>
          )}
        </div>
        <div className="settings-row">
          <div>
            <strong>Server session</strong>
            <p>Signing out stops sync. Local notes remain on this device.</p>
          </div>
          <button
            onClick={() => {
              void app.transport
                ?.logout()
                .then(() => {
                  signIn();
                  close();
                })
                .catch((error) => setMessage(String(error)));
            }}
          >
            <LogOut size={16} /> Sign out
          </button>
        </div>
        <p className="settings-version">AbsoluteNotes · 0.1.0</p>
      </section>
    </div>
  );
}
