import { useEffect, useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  BookOpen,
  Check,
  ChevronDown,
  CircleHelp,
  CloudOff,
  FileText,
  Folder,
  Menu,
  NotebookPen,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Settings as SettingsIcon,
  Trash2,
  X,
} from 'lucide-react';
import { displayTitle, excerpt, type Note, type Notebook } from '@absolute/domain';
import type { Application } from './bootstrap';
import { useNotes } from './features/use-notes';
import { Login } from './features/Login';
import { Editor } from './features/Editor';
import { Settings } from './features/Settings';
import { saveFile } from './adapters/files';

export function App({ application: app }: { application: Application }) {
  const state = useNotes(app);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  const [login, setLogin] = useState(false);
  const [sidebar, setSidebar] = useState(false);
  const [notebookDialog, setNotebookDialog] = useState(false);
  const [notebookName, setNotebookName] = useState('');
  const [sort, setSort] = useState<'updated' | 'title'>('updated');
  const [limit, setLimit] = useState(50);
  const notebooks = useMemo(
    () =>
      state.records
        .filter((record) => record.draft.kind === 'notebook' && !record.draft.deleted)
        .map((record) => record.draft as Notebook)
        .sort((a, b) => a.title.localeCompare(b.title)),
    [state.records],
  );
  const allNotes = state.records.filter(
    (record) => record.draft.kind === 'note' && (!record.draft.deleted || record.conflict),
  );
  const visible = allNotes
    .filter((record) => {
      const note = record.draft as Note;
      if (filter !== 'conflicts' && (filter === 'trash' ? !note.trashed : note.trashed))
        return false;
      if (filter === 'pinned' && !note.pinned) return false;
      if (filter.startsWith('book:') && note.notebookId !== filter.slice(5)) return false;
      if (filter === 'conflicts' && !record.conflict) return false;
      return `${note.title}\n${note.body}`.toLocaleLowerCase().includes(query.toLocaleLowerCase());
    })
    .sort((a, b) =>
      sort === 'title'
        ? displayTitle(a.draft).localeCompare(displayTitle(b.draft))
        : b.draft.updatedAt.localeCompare(a.draft.updatedAt) || a.id.localeCompare(b.id),
    );
  const selected = allNotes.find((record) => record.id === selectedId);
  const count = (predicate: (note: Note) => boolean) =>
    allNotes.filter((record) => predicate(record.draft as Note)).length;
  const conflicts = allNotes.filter((record) => record.conflict).length;
  const heading =
    filter === 'all'
      ? 'All notes'
      : filter === 'pinned'
        ? 'Pinned notes'
        : filter === 'trash'
          ? 'Trash'
          : filter === 'conflicts'
            ? 'Sync conflicts'
            : (notebooks.find((book) => `book:${book.id}` === filter)?.title ?? 'Notebook');
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let remove: (() => void) | undefined;
    let cancelled = false;
    void import('@capacitor/app').then(async ({ App: NativeApp }) => {
      const listener = await NativeApp.addListener('backButton', () => {
        if (selectedId) setSelectedId(null);
        else if (settings) setSettings(false);
        else if (sidebar) setSidebar(false);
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
  }, [selectedId, settings, sidebar]);
  function chooseFilter(value: string) {
    setFilter(value);
    setSelectedId(null);
    setSidebar(false);
    setLimit(50);
  }
  async function createNote() {
    const note = await state.action(() =>
      app.notes.createNote(filter.startsWith('book:') ? filter.slice(5) : null),
    );
    if (note) {
      if (['trash', 'pinned', 'conflicts'].includes(filter)) setFilter('all');
      setQuery('');
      setSelectedId(note.id);
    }
  }
  if (!state.ready)
    return (
      <div className="loading">
        <BookOpen size={28} />
        <p>Opening your notebook…</p>
      </div>
    );
  if (!state.connected) return <Login connect={state.connect} />;
  return (
    <div className={`workspace ${selected ? 'has-selection' : ''}`}>
      {sidebar && (
        <button
          className="sidebar-overlay"
          aria-label="Close navigation"
          onClick={() => setSidebar(false)}
        />
      )}
      <aside className={`sidebar ${sidebar ? 'open' : ''}`}>
        <a
          href="#"
          onClick={(event) => {
            event.preventDefault();
            chooseFilter('all');
          }}
          className="brand"
        >
          <span className="brand-icon">
            <BookOpen size={20} />
          </span>
          Absolute<span>Notes</span>
        </a>
        <div className="workspace-label">
          <span className="avatar">M</span>
          <div>
            <strong>My workspace</strong>
            <span>Just for you</span>
          </div>
          <LockIndicator />
        </div>
        <button
          className="primary new-note"
          onClick={() => {
            void createNote();
          }}
        >
          <Plus size={18} /> New note <kbd>＋</kbd>
        </button>
        <nav aria-label="Main navigation">
          <button className={filter === 'all' ? 'active' : ''} onClick={() => chooseFilter('all')}>
            <FileText size={18} />
            All notes<span>{count((note) => !note.trashed)}</span>
          </button>
          <button
            className={filter === 'pinned' ? 'active' : ''}
            onClick={() => chooseFilter('pinned')}
          >
            <Pin size={17} />
            Pinned<span>{count((note) => note.pinned && !note.trashed)}</span>
          </button>
          <button
            className={filter === 'trash' ? 'active' : ''}
            onClick={() => chooseFilter('trash')}
          >
            <Trash2 size={17} />
            Trash<span>{count((note) => note.trashed)}</span>
          </button>
          {conflicts > 0 && (
            <button
              className={filter === 'conflicts' ? 'active' : ''}
              onClick={() => chooseFilter('conflicts')}
            >
              <RefreshCw size={17} />
              Conflicts<span>{conflicts}</span>
            </button>
          )}
        </nav>
        <div className="section-label">
          <span>NOTEBOOKS</span>
          <button
            className="icon-button"
            aria-label="Add notebook"
            onClick={() => {
              setNotebookName('');
              setNotebookDialog(true);
            }}
          >
            <Plus size={16} />
          </button>
        </div>
        <nav aria-label="Notebooks" className="notebook-nav">
          {notebooks.map((book, index) => (
            <button
              key={book.id}
              className={filter === `book:${book.id}` ? 'active' : ''}
              onClick={() => chooseFilter(`book:${book.id}`)}
            >
              <span className={`notebook-dot color-${index % 4}`} />
              {book.title}
              <span>{count((note) => note.notebookId === book.id && !note.trashed)}</span>
            </button>
          ))}
          {!notebooks.length && (
            <button className="empty-notebooks" onClick={() => setNotebookDialog(true)}>
              <Folder size={16} /> Add your first notebook
            </button>
          )}
        </nav>
        <div className="sidebar-bottom">
          <div className="local-message">
            <span className="status-dot" />
            <span>
              Your space. Your notes.<small>Always available offline.</small>
            </span>
          </div>
          <button className="settings-link" onClick={() => setSettings(true)}>
            <SettingsIcon size={17} />
            Settings & backups
          </button>
          <span className="version">
            ABSOLUTENOTES <span>v0.1</span>
          </span>
        </div>
      </aside>
      <main className="notes-panel">
        <header className="list-header">
          <div>
            <button
              className="icon-button mobile-only"
              aria-label="Open navigation"
              onClick={() => setSidebar(true)}
            >
              <Menu size={21} />
            </button>
            <span className="eyebrow">YOUR NOTEBOOK</span>
            <h1>{heading}</h1>
            <p>
              {visible.length} {visible.length === 1 ? 'note' : 'notes'} <span>·</span> A place for
              everything on your mind.
            </p>
          </div>
          <button
            className="icon-button add-note-small"
            aria-label="Create note"
            onClick={() => {
              void createNote();
            }}
          >
            <Plus size={22} />
          </button>
        </header>
        <div className="list-tools">
          <label className="search-field">
            <Search size={17} />
            <input
              aria-label="Search notes"
              placeholder="Search your notes…"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setLimit(50);
              }}
            />
            {query && (
              <button
                className="icon-button"
                aria-label="Clear search"
                onClick={() => setQuery('')}
              >
                <X size={14} />
              </button>
            )}
          </label>
          <div className="list-sort">
            <span>{filter === 'trash' ? 'DELETED NOTES' : 'YOUR NOTES'}</span>
            <label>
              <select
                aria-label="Sort notes"
                value={sort}
                onChange={(event) => setSort(event.target.value as 'updated' | 'title')}
              >
                <option value="updated">Last edited</option>
                <option value="title">Title A–Z</option>
              </select>
              <ChevronDown size={12} />
            </label>
          </div>
        </div>
        <div className="note-list" aria-label="Notes">
          {visible.slice(0, limit).map((record) => {
            const note = record.draft as Note;
            return (
              <button
                key={note.id}
                className={`note-card ${selectedId === note.id ? 'selected' : ''}`}
                onClick={() => setSelectedId(note.id)}
              >
                <div className="note-card-heading">
                  <h2>{displayTitle(note)}</h2>
                  {note.pinned && <Pin size={13} />}
                </div>
                <p>{excerpt(note) || 'A fresh page, ready for your thoughts.'}</p>
                <div className="note-card-meta">
                  <time>
                    {new Date(note.updatedAt).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                    })}
                  </time>
                  {note.notebookId && (
                    <span className="notebook-chip">
                      {notebooks.find((book) => book.id === note.notebookId)?.title ?? 'Notebook'}
                    </span>
                  )}
                  {record.conflict && <span className="conflict-dot" title="Sync conflict" />}
                </div>
              </button>
            );
          })}
          {visible.length > limit && (
            <button className="load-more" onClick={() => setLimit(limit + 50)}>
              Show more notes
            </button>
          )}
          {!visible.length && (
            <div className="empty-list">
              <NotebookPen size={30} />
              <h3>
                {query
                  ? 'No notes found'
                  : filter === 'trash'
                    ? 'Nothing in the trash'
                    : 'A fresh start'}
              </h3>
              <p>
                {query
                  ? 'Try another word or phrase.'
                  : filter === 'trash'
                    ? 'Notes you delete will appear here.'
                    : 'Your next idea starts with a note.'}
              </p>
              {!query && filter !== 'trash' && (
                <button
                  onClick={() => {
                    void createNote();
                  }}
                >
                  <Plus size={15} /> Write your first note
                </button>
              )}
            </div>
          )}
        </div>
        <footer className="sync-footer">
          <button
            onClick={() => {
              if (state.needsLogin) setLogin(true);
              else void state.sync();
            }}
            title="Sync now"
          >
            {state.status.startsWith('Offline') ? (
              <CloudOff size={14} />
            ) : state.status === 'Syncing…' ? (
              <RefreshCw size={14} className="spin" />
            ) : (
              <Check size={14} />
            )}
            <span>{state.status}</span>
          </button>
        </footer>
      </main>
      {selected ? (
        <Editor
          key={selected.id}
          record={selected}
          notebooks={notebooks}
          save={state.save}
          back={() => setSelectedId(null)}
          saving={state.saving}
          saveFailed={state.saveFailed}
          resolve={(id, choice) => {
            void state.action(() => app.notes.resolve(id, choice));
          }}
          exportNote={(note) => {
            void saveFile(
              `${
                displayTitle(note)
                  .replace(/[^\p{L}\p{N}\s_-]/gu, '')
                  .slice(0, 80) || 'note'
              }.md`,
              `# ${displayTitle(note)}\n\n${note.body}`,
              'text/markdown',
            ).catch((error) => state.setError(String(error)));
          }}
        />
      ) : (
        <section className="welcome-pane">
          <div className="welcome-art">
            <span className="welcome-lines" />
            <BookOpen size={42} strokeWidth={1.2} />
          </div>
          <span className="eyebrow">ROOM TO THINK</span>
          <h2>
            A little less noise.
            <br />A little more clarity.
          </h2>
          <p>
            Pick a note to settle into,
            <br />
            or start with a fresh page.
          </p>
          <button
            className="text-button"
            onClick={() => {
              void createNote();
            }}
          >
            <Plus size={16} /> Create a note
          </button>
          <div className="welcome-tip">
            <CircleHelp size={14} />
            Markdown, checklists, and a clear mind.
          </div>
        </section>
      )}
      {state.error && (
        <div className="toast" role="alert">
          <span>{state.error}</span>
          <button aria-label="Dismiss message" onClick={() => state.setError('')}>
            <X size={16} />
          </button>
        </div>
      )}
      {state.needsLogin && !login && (
        <button className="reconnect-pill" onClick={() => setLogin(true)}>
          Sign in to resume sync
        </button>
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
          signIn={() => setLogin(true)}
        />
      )}
      {login && (
        <div className="modal-backdrop">
          <Login
            reconnect
            connect={state.connect}
            initialUrl={app.transport?.serverUrl}
            onCancel={() => setLogin(false)}
          />
        </div>
      )}
      {notebookDialog && (
        <div className="modal-backdrop" onClick={() => setNotebookDialog(false)}>
          <form
            className="modal small-modal"
            onClick={(event) => event.stopPropagation()}
            onSubmit={(event) => {
              event.preventDefault();
              void state
                .action(() => app.notes.createNotebook(notebookName))
                .then((book) => {
                  if (book) {
                    setNotebookDialog(false);
                    chooseFilter(`book:${book.id}`);
                  }
                });
            }}
          >
            <header>
              <h2>A new notebook</h2>
              <button
                type="button"
                className="icon-button"
                aria-label="Cancel notebook"
                onClick={() => setNotebookDialog(false)}
              >
                <X size={20} />
              </button>
            </header>
            <p className="muted">A home for thoughts that belong together.</p>
            <label>
              Notebook name
              <input
                autoFocus
                value={notebookName}
                onChange={(event) => setNotebookName(event.target.value)}
                maxLength={200}
                placeholder="e.g. Everyday ideas"
                required
              />
            </label>
            <button className="primary wide" type="submit">
              <Plus size={16} />
              Create notebook
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
function LockIndicator() {
  return (
    <span className="private-badge" title="Private workspace">
      <span />
    </span>
  );
}
