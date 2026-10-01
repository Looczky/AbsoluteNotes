import { useEffect, useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  ArrowLeft,
  Check,
  CheckSquare,
  FileText,
  ListChecks,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  Settings as SettingsIcon,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { type Note, type Notebook } from '@absolute/domain';
import type { Application } from './bootstrap';
import { useNotes } from './features/use-notes';
import { ServerConnection } from './features/ServerConnection';
import { Editor } from './features/Editor';
import { Settings } from './features/Settings';
import { Menu, Modal } from './features/Overlays';
import { NoteRow } from './features/NoteRow';
import { saveFile } from './adapters/files';
import { noteTitle, counted, errorMessage } from './polish';

export function App({ application: app }: { application: Application }) {
  const state = useNotes(app);
  const [filter, setFilter] = useState<'all' | 'trash' | 'conflicts'>('all');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [freshId, setFreshId] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const [tagDialog, setTagDialog] = useState(false);
  const [tagBrowser, setTagBrowser] = useState(false);
  const [tagFilter, setTagFilter] = useState('');
  const [tagName, setTagName] = useState('');
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(100);
  const notebooks = useMemo(
    () =>
      state.records
        .filter((record) => record.draft.kind === 'notebook' && !record.draft.deleted)
        .map((record) => record.draft as Notebook),
    [state.records],
  );
  const allNotes = state.records.filter(
    (record) => record.draft.kind === 'note' && (!record.draft.deleted || record.conflict),
  );
  const visible = allNotes
    .filter((record) => {
      const note = record.draft as Note;
      if (
        filter === 'conflicts'
          ? !record.conflict
          : filter === 'trash'
            ? !note.trashed
            : note.trashed
      )
        return false;
      if (tagFilter && !note.tags?.includes(tagFilter)) return false;
      return `${note.title}\n${note.body}`.toLocaleLowerCase().includes(query.toLocaleLowerCase());
    })
    .sort((a, b) => b.draft.updatedAt.localeCompare(a.draft.updatedAt) || a.id.localeCompare(b.id));
  const selected = allNotes.find((record) => record.id === selectedId);
  const selectedIds = selection.filter((id) => visible.some((record) => record.id === id));
  const tags = [...new Set(allNotes.flatMap((record) => (record.draft as Note).tags ?? []))].sort(
    (a, b) => a.localeCompare(b, 'pl-PL'),
  );
  const commonTags = tags.filter(
    (tag) =>
      selectedIds.length > 0 &&
      selectedIds.every((id) =>
        (allNotes.find((record) => record.id === id)?.draft as Note | undefined)?.tags?.includes(
          tag,
        ),
      ),
  );
  const conflicts = allNotes.some((record) => record.conflict);
  const heading =
    filter === 'trash'
      ? 'Kosz'
      : filter === 'conflicts'
        ? 'Konflikty synchronizacji'
        : tagFilter || 'Notatki';
  function finishSelection() {
    setSelecting(false);
    setSelection([]);
  }
  function resetView() {
    setFilter('all');
    setTagFilter('');
    setQuery('');
    setSearching(false);
    finishSelection();
  }
  function toggleSelection(id: string) {
    setSelecting(true);
    setSelection((previous) =>
      previous.includes(id) ? previous.filter((value) => value !== id) : [...previous, id],
    );
  }
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let remove: (() => void) | undefined;
    let cancelled = false;
    void import('@capacitor/app').then(async ({ App: NativeApp }) => {
      const listener = await NativeApp.addListener('backButton', () => {
        // Native back should dismiss the topmost optional action first.
        const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
        if (dialog) dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
        else if (connecting) setConnecting(false);
        else if (settings) setSettings(false);
        else if (selectedId) setSelectedId(null);
        else if (selecting) finishSelection();
        else if (searching || filter !== 'all' || tagFilter) resetView();
        else void NativeApp.minimizeApp();
      });
      if (cancelled) await listener.remove();
      else
        remove = () => {
          void listener.remove();
        };
    });
    return () => {
      cancelled = true;
      remove?.();
    };
  }, [selectedId, settings, connecting, selecting, searching, filter, tagFilter]);
  async function createNote(template: 'note' | 'list') {
    setBusy(true);
    const note = await state.action(() => app.notes.createNote(null, template));
    setBusy(false);
    if (note) {
      resetView();
      setFreshId(note.id);
      setSelectedId(note.id);
    }
  }
  async function tagSelected(tag: string, remove = false) {
    setBusy(true);
    const success = await state.action(async () => {
      await app.notes.tagNotes(selectedIds, tag, remove);
      return true;
    });
    setBusy(false);
    if (success && !remove) {
      setTagDialog(false);
      setTagName('');
      finishSelection();
    }
  }
  if (!state.ready) return <div className="loading">Otwieranie notatek…</div>;
  return (
    <div className="workspace">
      {selected ? (
        <Editor
          key={selected.id}
          record={selected}
          notebooks={notebooks}
          save={state.save}
          autoFocus={freshId === selected.id}
          back={() => {
            setSelectedId(null);
            setFreshId(null);
          }}
          saving={state.saving}
          saveFailed={state.saveFailed}
          resolve={(id, choice) => {
            void state.action(() => app.notes.resolve(id, choice));
          }}
          exportNote={(note) => {
            void saveFile(
              `${
                noteTitle(note)
                  .replace(/[^\p{L}\p{N}\s_-]/gu, '')
                  .slice(0, 80) || 'notatka'
              }.md`,
              `${note.title ? `# ${note.title}\n\n` : ''}${note.body}`,
              'text/markdown',
            ).catch((error) =>
              state.setError(
                errorMessage(error, 'Nie udało się wyeksportować notatki. Spróbuj ponownie.'),
              ),
            );
          }}
        />
      ) : (
        <main className="notes-panel">
          <header className="list-header">
            {selecting ? (
              <>
                <button
                  className="icon-button"
                  aria-label="Anuluj zaznaczanie"
                  onClick={finishSelection}
                >
                  <X size={21} />
                </button>
                <h1 className="selection-heading">Wybrano: {selectedIds.length}</h1>
                <button
                  className="text-button"
                  onClick={() =>
                    setSelection(
                      selectedIds.length === visible.length
                        ? []
                        : visible.map((record) => record.id),
                    )
                  }
                >
                  {selectedIds.length === visible.length
                    ? 'Odznacz wszystkie'
                    : 'Zaznacz wszystkie'}
                </button>
                <button
                  className="icon-button"
                  aria-label="Dodaj tag"
                  disabled={!selectedIds.length}
                  onClick={() => {
                    setTagName('');
                    setTagDialog(true);
                  }}
                >
                  <Tag size={20} />
                </button>
              </>
            ) : (
              <>
                {(filter !== 'all' || tagFilter) && (
                  <button
                    className="icon-button"
                    aria-label="Wszystkie notatki"
                    onClick={resetView}
                  >
                    <ArrowLeft size={21} />
                  </button>
                )}
                <h1>{heading}</h1>
                <div className="header-actions">
                  <button
                    className="icon-button"
                    aria-label="Szukaj notatek"
                    aria-expanded={searching}
                    onClick={() => {
                      setSearching(!searching);
                      setQuery('');
                    }}
                  >
                    <Search size={20} />
                  </button>
                  <Menu
                    label="Nowa"
                    primary
                    trigger={
                      <>
                        <Plus size={18} />
                        <span>Nowa</span>
                      </>
                    }
                  >
                    {(close) => (
                      <>
                        <button
                          disabled={busy}
                          onClick={() => {
                            close();
                            void createNote('list');
                          }}
                        >
                          <ListChecks size={19} /> Lista
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => {
                            close();
                            void createNote('note');
                          }}
                        >
                          <FileText size={18} /> Notatka
                        </button>
                      </>
                    )}
                  </Menu>
                  <Menu label="Więcej opcji" trigger={<MoreHorizontal size={22} />}>
                    {(close) => (
                      <>
                        <button
                          onClick={() => {
                            close();
                            setSelecting(true);
                          }}
                        >
                          <CheckSquare size={17} /> Zaznacz notatki
                        </button>
                        <button
                          onClick={() => {
                            close();
                            setTagBrowser(true);
                          }}
                        >
                          <Tag size={17} /> Tagi
                        </button>
                        <button
                          onClick={() => {
                            close();
                            setFilter('trash');
                            setTagFilter('');
                            setQuery('');
                          }}
                        >
                          <Trash2 size={17} /> Kosz
                        </button>
                        {conflicts && (
                          <button
                            onClick={() => {
                              close();
                              setFilter('conflicts');
                              setTagFilter('');
                            }}
                          >
                            <RefreshCw size={17} /> Konflikty synchronizacji
                          </button>
                        )}
                        <button
                          onClick={() => {
                            close();
                            setSettings(true);
                          }}
                        >
                          <SettingsIcon size={17} /> Ustawienia i kopie zapasowe
                        </button>
                        <div className="menu-divider" />
                        <button
                          title="Synchronizuj teraz"
                          onClick={() => {
                            close();
                            if (!state.connected && !state.saveFailed) setConnecting(true);
                            else void state.sync();
                          }}
                        >
                          <RefreshCw size={17} /> Synchronizuj teraz
                        </button>
                        <p className="menu-status">{state.status}</p>
                      </>
                    )}
                  </Menu>
                </div>
              </>
            )}
          </header>
          {searching && (
            <label className="search-field">
              <Search size={18} />
              <input
                autoFocus
                aria-label="Szukaj notatek"
                placeholder="Szukaj notatek…"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setLimit(100);
                }}
              />
              <button
                className="icon-button"
                aria-label="Zamknij wyszukiwanie"
                onClick={() => {
                  setQuery('');
                  setSearching(false);
                }}
              >
                <X size={18} />
              </button>
            </label>
          )}
          {selecting && (
            <p className="selection-hint">Zaznacz notatki dotknięciem, a następnie dodaj tag.</p>
          )}
          <div className="note-list" aria-label="Notatki">
            {visible.slice(0, limit).map((record, index) => (
              <NoteRow
                key={record.id}
                note={record.draft as Note}
                tone={index % 3}
                selecting={selecting}
                checked={selectedIds.includes(record.id)}
                open={() => {
                  setFreshId(null);
                  setSelectedId(record.id);
                }}
                select={() => toggleSelection(record.id)}
              />
            ))}
            {visible.length > limit && (
              <button className="load-more" onClick={() => setLimit(limit + 100)}>
                Pokaż więcej
              </button>
            )}
            {!visible.length && (
              <div className="empty-list">
                <p>
                  {query
                    ? 'Nie znaleziono notatek.'
                    : filter === 'trash'
                      ? 'Kosz jest pusty.'
                      : tagFilter
                        ? 'Brak notatek z tym tagiem.'
                        : 'Miejsce na to, co masz w głowie.'}
                </p>
                {!query && filter === 'all' && !tagFilter && (
                  <span>Wybierz „Nowa”, aby utworzyć notatkę lub listę.</span>
                )}
              </div>
            )}
          </div>
        </main>
      )}
      {state.error && (
        <div className="toast" role="alert">
          <span>{state.error}</span>
          {state.saveFailed && (
            <button
              onClick={() => {
                void state.sync();
              }}
            >
              Ponów zapis
            </button>
          )}
          <button aria-label="Zamknij komunikat" onClick={() => state.setError('')}>
            <X size={16} />
          </button>
        </div>
      )}
      {settings && (
        <Settings
          app={app}
          records={state.records}
          close={() => setSettings(false)}
          imported={async () => {
            await state.refresh();
            await state.sync();
          }}
          connectServer={() => setConnecting(true)}
        />
      )}
      {connecting && (
        <div className="modal-backdrop">
          <ServerConnection
            connect={state.connect}
            initialUrl={app.transport?.serverUrl}
            onCancel={() => setConnecting(false)}
          />
        </div>
      )}
      {tagDialog && (
        <Modal title="Dodaj tag" close={() => setTagDialog(false)}>
          {state.error && (
            <p className="error-box" role="alert">
              {state.error}
            </p>
          )}
          <p className="muted">
            Dla{' '}
            {counted(
              selectedIds.length,
              'zaznaczonej notatki',
              'zaznaczonych notatek',
              'zaznaczonych notatek',
            )}
            .
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void tagSelected(tagName);
            }}
          >
            <label>
              Nazwa tagu
              <input
                autoFocus
                value={tagName}
                maxLength={50}
                onChange={(event) => setTagName(event.target.value)}
                placeholder="np. Zakupy"
                required
              />
            </label>
            <button
              className="primary wide"
              disabled={busy || !tagName.trim() || !selectedIds.length}
            >
              Dodaj tag
            </button>
          </form>
          {!!tags.length && (
            <div className="tag-options">
              {tags.map((tag) => (
                <button
                  disabled={busy}
                  key={tag}
                  onClick={() => {
                    void tagSelected(tag);
                  }}
                >
                  {commonTags.includes(tag) && <Check size={14} />}
                  {tag}
                </button>
              ))}
            </div>
          )}
          {!!commonTags.length && (
            <div className="shared-tags">
              <p className="muted">Na wszystkich zaznaczonych notatkach</p>
              {commonTags.map((tag) => (
                <button
                  key={tag}
                  disabled={busy}
                  aria-label={`Usuń tag ${tag}`}
                  onClick={() => {
                    void tagSelected(tag, true);
                  }}
                >
                  {tag}
                  <X size={14} />
                </button>
              ))}
            </div>
          )}
        </Modal>
      )}
      {tagBrowser && (
        <Modal title="Tagi" close={() => setTagBrowser(false)}>
          <p className="muted">
            Przytrzymaj notatkę przez 3 sekundy, aby zaznaczyć notatki i dodać tag. Możesz też
            wybrać Więcej opcji → Zaznacz notatki.
          </p>
          <div className="tag-options">
            {tags.map((tag) => (
              <button
                key={tag}
                onClick={() => {
                  setTagFilter(tag);
                  setFilter('all');
                  setTagBrowser(false);
                  setQuery('');
                }}
              >
                {tag}
              </button>
            ))}
          </div>
          {!tags.length && <p className="muted">Nie ma jeszcze tagów.</p>}
        </Modal>
      )}
    </div>
  );
}
