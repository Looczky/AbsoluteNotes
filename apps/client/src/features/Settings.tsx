import { useRef, useState } from 'react';
import { Download, HardDrive, Trash2, Upload, X } from 'lucide-react';
import { archiveSchema } from '@absolute/contracts';
import type { LocalRecord } from '@absolute/client-core';
import type { Entity } from '@absolute/domain';
import { saveFile } from '../adapters/files';
import { runtime, type Application } from '../bootstrap';
import { counted, errorMessage } from '../polish';

export function Settings({
  app,
  records,
  close,
  imported,
  connectServer,
}: {
  app: Application;
  records: LocalRecord[];
  close(): void;
  imported(): Promise<void>;
  connectServer(): void;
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
            id: runtime.id(),
            title: `${record.conflict.remote.entity.title.slice(0, 183)} (kopia z serwera)`,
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
      setMessage('Wyeksportowano kopię zapasową. Zachowaj ją poza tym urządzeniem.');
    } catch (error) {
      setMessage(
        errorMessage(error, 'Nie udało się wyeksportować kopii zapasowej. Spróbuj ponownie.'),
      );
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
      setMessage(
        `Zaimportowano ${counted(count, 'element', 'elementy', 'elementów')} jako nowe kopie.`,
      );
    } catch (error) {
      setMessage(
        `Import nie powiódł się. ${errorMessage(error, 'Wybierz prawidłową kopię zapasową AbsoluteNotes w formacie JSON.')}`,
      );
    } finally {
      setBusy(false);
      if (file.current) file.current.value = '';
    }
  }
  async function notebookAction(operation: () => Promise<void>) {
    try {
      await operation();
      await imported();
      setMessage('Zaktualizowano notatnik.');
    } catch (error) {
      setMessage(errorMessage(error, 'Nie udało się zaktualizować notatnika.'));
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
            <span className="eyebrow">TWOJE NOTATKI</span>
            <h2 id="settings-title">Ustawienia i kopie zapasowe</h2>
          </div>
          <button className="icon-button" aria-label="Zamknij ustawienia" onClick={close}>
            <X size={20} />
          </button>
        </header>
        <div className="settings-server">
          <HardDrive size={22} />
          <div>
            <strong>{app.sync ? 'Twój serwer' : 'Na tym urządzeniu'}</strong>
            <p>
              {app.transport
                ? app.transport.serverUrl || location.origin
                : 'Synchronizacja jest opcjonalna'}
            </p>
          </div>
          <span className="pill">{app.sync ? 'Połączono' : 'Lokalnie'}</span>
        </div>
        <p className="muted">
          Notatki są zapisywane na tym urządzeniu. Połącz się z serwerem, aby synchronizować je
          między urządzeniami. Możesz też wyeksportować kopię zapasową.
        </p>
        <div className="settings-row">
          <div>
            <strong>Eksportuj wszystkie notatki</strong>
            <p>
              Pełna kopia w formacie JSON, z notatnikami i obiema wersjami notatek w razie
              konfliktu.
            </p>
          </div>
          <button
            onClick={() => {
              void exportAll();
            }}
          >
            <Download size={16} /> Eksportuj
          </button>
        </div>
        <div className="settings-row">
          <div>
            <strong>Importuj kopię zapasową</strong>
            <p>Dodaje nowe kopie, zachowując obecne notatki.</p>
          </div>
          <button disabled={busy} onClick={() => file.current?.click()}>
            <Upload size={16} />
            {busy ? 'Importowanie…' : 'Importuj'}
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
        {records.some(
          (record) =>
            record.draft.kind === 'notebook' && (!record.draft.deleted || record.conflict),
        ) && (
          <div className="notebook-settings">
            <h3>Notatniki</h3>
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
                      aria-label={`Zmień nazwę notatnika ${record.draft.title}`}
                      defaultValue={record.draft.title}
                      maxLength={200}
                      required
                    />
                    <button type="submit">Zmień nazwę</button>
                    <button
                      type="button"
                      aria-label={`Usuń notatnik ${record.draft.title}`}
                      onClick={() => {
                        if (
                          window.confirm(
                            'Usunąć ten pusty notatnik? Najpierw przenieś z niego wszystkie notatki.',
                          )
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
                        Konflikt notatnika. Wersja z serwera:{' '}
                        {record.conflict.remote?.entity.title ?? 'Usunięto'}
                      </p>
                      <button
                        onClick={() => {
                          void notebookAction(() => app.notes.resolve(record.id, 'local'));
                        }}
                      >
                        Zachowaj moją
                      </button>
                      <button
                        onClick={() => {
                          void notebookAction(() => app.notes.resolve(record.id, 'remote'));
                        }}
                      >
                        Użyj wersji z serwera
                      </button>
                    </div>
                  )}
                </div>
              ))}
          </div>
        )}
        <div className="settings-row">
          <div>
            <strong>Serwer synchronizacji</strong>
            <p>Bez konta i hasła. Wpisz adres swojego serwera.</p>
          </div>
          <button
            onClick={() => {
              connectServer();
              close();
            }}
          >
            <HardDrive size={16} /> {app.sync ? 'Adres serwera' : 'Połącz z serwerem'}
          </button>
        </div>
        <p className="settings-version">AbsoluteNotes · 0.2.0</p>
      </section>
    </div>
  );
}
