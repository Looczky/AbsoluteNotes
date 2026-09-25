import { useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowLeft,
  Bold,
  CheckSquare,
  ChevronDown,
  Code,
  Download,
  Eye,
  Heading2,
  Italic,
  Link,
  List,
  MoreHorizontal,
  Pin,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { displayTitle, wordCount, type Note, type Notebook } from '@absolute/domain';
import type { LocalRecord } from '@absolute/client-core';

export function Editor({
  record,
  notebooks,
  save,
  back,
  exportNote,
  resolve,
  saving,
  saveFailed,
}: {
  record: LocalRecord;
  notebooks: Notebook[];
  save(note: Note): void;
  back(): void;
  exportNote(note: Note): void;
  resolve(id: string, choice: 'local' | 'remote' | 'both'): void;
  saving: boolean;
  saveFailed: boolean;
}) {
  const note = record.draft as Note;
  const [preview, setPreview] = useState(false);
  const [menu, setMenu] = useState(false);
  const textarea = useRef<HTMLTextAreaElement>(null);
  function format(before: string, after = '') {
    const element = textarea.current;
    if (!element) return;
    const start = element.selectionStart;
    const end = element.selectionEnd;
    const selected = note.body.slice(start, end);
    save({
      ...note,
      body: note.body.slice(0, start) + before + selected + after + note.body.slice(end),
    });
    requestAnimationFrame(() => {
      element.focus();
      element.setSelectionRange(start + before.length, end + before.length);
    });
  }
  const updated = new Date(note.updatedAt).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  return (
    <section className="editor" aria-label="Note editor">
      <div className="editor-topbar">
        <button className="icon-button mobile-only" aria-label="Back to notes" onClick={back}>
          <ArrowLeft size={20} />
        </button>
        <div className="breadcrumb">
          Notes <span>/</span>{' '}
          <span>{notebooks.find((book) => book.id === note.notebookId)?.title ?? 'Unfiled'}</span>
        </div>
        <div className="editor-actions">
          <span className="save-state">
            {saveFailed
              ? 'Not saved · retry sync'
              : saving
                ? 'Saving…'
                : record.conflict
                  ? 'Conflict to review'
                  : record.dirty || record.pending
                    ? 'Saved on this device'
                    : 'Synced'}
          </span>
          <button
            className={`icon-button ${note.pinned ? 'is-active' : ''}`}
            aria-label={note.pinned ? 'Unpin note' : 'Pin note'}
            aria-pressed={note.pinned}
            onClick={() => save({ ...note, pinned: !note.pinned })}
          >
            <Pin size={17} />
          </button>
          <div className="menu-anchor">
            <button
              className="icon-button"
              aria-label="Note actions"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              <MoreHorizontal size={21} />
            </button>
            {menu && (
              <div className="dropdown">
                <button
                  onClick={() => {
                    exportNote(note);
                    setMenu(false);
                  }}
                >
                  <Download size={16} /> Export Markdown
                </button>
                <button
                  onClick={() => {
                    save({ ...note, trashed: !note.trashed });
                    setMenu(false);
                  }}
                >
                  {note.trashed ? <RotateCcw size={16} /> : <Trash2 size={16} />}
                  {note.trashed ? 'Restore note' : 'Move to trash'}
                </button>
                {note.trashed && (
                  <button
                    className="danger"
                    onClick={() => {
                      if (window.confirm('Permanently delete this note on all synced devices?')) {
                        save({ ...note, deleted: true });
                        back();
                      }
                    }}
                  >
                    <Trash2 size={16} /> Delete permanently
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      {record.conflict && (
        <div className="conflict-banner" role="alert">
          <div>
            <strong>Two versions, both safe.</strong>
            <p>This note changed on another device. Review the server version before choosing.</p>
            <details>
              <summary>Show server version</summary>
              <pre>
                {record.conflict.remote?.entity.kind === 'note'
                  ? `${record.conflict.remote.entity.title}\n\n${record.conflict.remote.entity.body}`
                  : 'This note no longer exists on the server.'}
              </pre>
            </details>
          </div>
          <div className="conflict-actions">
            <button onClick={() => resolve(note.id, 'both')}>Keep both</button>
            <button onClick={() => resolve(note.id, 'local')}>Use mine</button>
            <button onClick={() => resolve(note.id, 'remote')}>Use server</button>
          </div>
        </div>
      )}
      {note.trashed && (
        <div className="trash-banner">
          <Trash2 size={16} /> This note is in the trash.
          <button onClick={() => save({ ...note, trashed: false })}>Restore note</button>
        </div>
      )}
      <div className="editor-content">
        <input
          aria-label="Note title"
          className="note-title"
          placeholder="Untitled note"
          value={note.title}
          maxLength={200}
          onChange={(event) => save({ ...note, title: event.target.value })}
        />
        <div className="note-meta">
          <span>{updated}</span>
          <span className="meta-dot">·</span>
          <label className="notebook-select">
            <select
              aria-label="Note notebook"
              value={note.notebookId ?? ''}
              onChange={(event) => save({ ...note, notebookId: event.target.value || null })}
            >
              <option value="">Unfiled</option>
              {notebooks.map((book) => (
                <option key={book.id} value={book.id}>
                  {book.title}
                </option>
              ))}
            </select>
            <ChevronDown size={12} />
          </label>
        </div>
        <div className="format-toolbar">
          <div className="format-buttons">
            <button aria-label="Heading" disabled={preview} onClick={() => format('## ')}>
              <Heading2 size={18} />
            </button>
            <button aria-label="Bold" disabled={preview} onClick={() => format('**', '**')}>
              <Bold size={17} />
            </button>
            <button aria-label="Italic" disabled={preview} onClick={() => format('*', '*')}>
              <Italic size={17} />
            </button>
            <span className="toolbar-divider" />
            <button aria-label="Bullet list" disabled={preview} onClick={() => format('- ')}>
              <List size={18} />
            </button>
            <button aria-label="Checklist" disabled={preview} onClick={() => format('- [ ] ')}>
              <CheckSquare size={17} />
            </button>
            <button
              aria-label="Insert link"
              disabled={preview}
              onClick={() => format('[', '](https://)')}
            >
              <Link size={16} />
            </button>
            <button aria-label="Code" disabled={preview} onClick={() => format('`', '`')}>
              <Code size={18} />
            </button>
          </div>
          <button
            className={`preview-toggle ${preview ? 'selected' : ''}`}
            aria-pressed={preview}
            onClick={() => setPreview(!preview)}
          >
            <Eye size={15} />
            {preview ? 'Edit' : 'Preview'}
          </button>
        </div>
        {preview ? (
          <article className="markdown-preview">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              skipHtml
              components={{
                img: ({ alt }) => (
                  <span className="blocked-image">[Image: {alt || 'external content'}]</span>
                ),
                a: ({ href, children }) => (
                  <a href={href} target="_blank" rel="noopener noreferrer">
                    {children}
                  </a>
                ),
              }}
            >
              {note.body || '*Your note is a fresh page.*'}
            </ReactMarkdown>
          </article>
        ) : (
          <textarea
            ref={textarea}
            className="note-body"
            aria-label="Note content"
            placeholder="Start writing. Make yourself at home."
            value={note.body}
            spellCheck
            onChange={(event) => save({ ...note, body: event.target.value })}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && ['b', 'i'].includes(event.key)) {
                event.preventDefault();
                format(event.key === 'b' ? '**' : '*', event.key === 'b' ? '**' : '*');
              }
            }}
          />
        )}
      </div>
      <footer className="editor-footer">
        <span>
          {wordCount(note.body)} words <span>·</span> {note.body.length} characters
        </span>
        <span>
          Markdown <span className="keyboard-hint">supported</span>
        </span>
      </footer>
      <span className="sr-only">Editing {displayTitle(note)}</span>
    </section>
  );
}
