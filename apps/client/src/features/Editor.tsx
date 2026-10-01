import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ArrowLeft, Download, Eye, Info, MoreHorizontal, RotateCcw, Trash2, X } from 'lucide-react';
import { wordCount, type Note, type Notebook } from '@absolute/domain';
import type { LocalRecord } from '@absolute/client-core';
import { Checklist } from './Checklist';
import { noteTitle, counted } from '../polish';
import { Menu, Modal } from './Overlays';

export function Editor({
  record,
  notebooks,
  save,
  back,
  exportNote,
  resolve,
  saving,
  saveFailed,
  autoFocus,
}: {
  record: LocalRecord;
  notebooks: Notebook[];
  save(note: Note): void;
  back(): void;
  exportNote(note: Note): void;
  resolve(id: string, choice: 'local' | 'remote' | 'both'): void;
  saving: boolean;
  saveFailed: boolean;
  autoFocus: boolean;
}) {
  const note = record.draft as Note;
  const [preview, setPreview] = useState(false);
  const [details, setDetails] = useState(false);
  const [tag, setTag] = useState('');
  const [tagError, setTagError] = useState('');
  const isList = note.template === 'list';
  return (
    <section className="editor" aria-label="Edytor notatki">
      <header className="editor-topbar">
        <button className="text-button back-button" aria-label="Powrót do notatek" onClick={back}>
          <ArrowLeft size={20} /> Notatki
        </button>
        <div className="editor-actions">
          <span className={`save-state ${saveFailed ? 'danger' : ''}`} role="status">
            {saveFailed ? 'Nie zapisano' : saving ? 'Zapisywanie…' : 'Zapisano'}
          </span>
          {preview && (
            <button className="text-button" onClick={() => setPreview(false)}>
              Edytuj
            </button>
          )}
          <Menu label="Opcje notatki" trigger={<MoreHorizontal size={22} />}>
            {(close) => (
              <>
                <button
                  onClick={() => {
                    close();
                    setDetails(true);
                  }}
                >
                  <Info size={17} /> Szczegóły
                </button>
                {!isList && (
                  <button
                    onClick={() => {
                      close();
                      setPreview(!preview);
                    }}
                  >
                    <Eye size={17} />
                    {preview ? 'Edytuj' : 'Podgląd'}
                  </button>
                )}
                <button
                  onClick={() => {
                    close();
                    exportNote(note);
                  }}
                >
                  <Download size={17} /> Eksportuj Markdown
                </button>
                <button
                  onClick={() => {
                    close();
                    save({ ...note, trashed: !note.trashed });
                  }}
                >
                  {note.trashed ? <RotateCcw size={17} /> : <Trash2 size={17} />}
                  {note.trashed ? 'Przywróć notatkę' : 'Przenieś do kosza'}
                </button>
                {note.trashed && (
                  <button
                    className="danger"
                    onClick={() => {
                      if (
                        window.confirm(
                          'Trwale usunąć tę notatkę ze wszystkich zsynchronizowanych urządzeń?',
                        )
                      ) {
                        save({ ...note, deleted: true });
                        back();
                      }
                    }}
                  >
                    <Trash2 size={17} /> Usuń na zawsze
                  </button>
                )}
              </>
            )}
          </Menu>
        </div>
      </header>
      {record.conflict && (
        <div className="conflict-banner" role="alert">
          <strong>Ta notatka ma dwie wersje.</strong>
          <p>Sprawdź drugą wersję, zanim wybierzesz.</p>
          <details>
            <summary>Pokaż wersję z serwera</summary>
            <pre>
              {record.conflict.remote?.entity.kind === 'note'
                ? `${record.conflict.remote.entity.title}\n\n${record.conflict.remote.entity.body}`
                : 'Ta notatka nie istnieje już na serwerze.'}
            </pre>
          </details>
          <div className="conflict-actions">
            <button onClick={() => resolve(note.id, 'both')}>Zachowaj obie</button>
            <button onClick={() => resolve(note.id, 'local')}>Zachowaj moją</button>
            <button onClick={() => resolve(note.id, 'remote')}>Użyj wersji z serwera</button>
          </div>
        </div>
      )}
      {note.trashed && (
        <div className="trash-banner">
          <span>Ta notatka jest w koszu.</span>
          <button onClick={() => save({ ...note, trashed: false })}>Przywróć notatkę</button>
        </div>
      )}
      <div className="editor-content">
        <input
          aria-label="Tytuł notatki"
          className="note-title"
          placeholder="Tytuł (opcjonalnie)"
          value={note.title}
          maxLength={200}
          onChange={(event) => save({ ...note, title: event.target.value })}
        />
        <p className="note-created">
          Napisano:{' '}
          <time dateTime={note.createdAt}>
            {new Date(note.createdAt).toLocaleString('pl-PL', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </time>
        </p>
        {isList ? (
          <Checklist
            body={note.body}
            autoFocus={autoFocus}
            change={(body) => save({ ...note, body })}
          />
        ) : preview ? (
          <article className="markdown-preview">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              skipHtml
              components={{
                img: ({ alt }) => (
                  <span className="blocked-image">[Obraz: {alt || 'treść zewnętrzna'}]</span>
                ),
                a: ({ href, children }) => (
                  <a href={href} target="_blank" rel="noopener noreferrer">
                    {children}
                  </a>
                ),
              }}
            >
              {note.body || '*Jeszcze nic tu nie ma.*'}
            </ReactMarkdown>
          </article>
        ) : (
          <textarea
            autoFocus={autoFocus}
            className="note-body"
            aria-label="Treść notatki"
            placeholder="Napisz coś…"
            value={note.body}
            spellCheck
            onChange={(event) => save({ ...note, body: event.target.value })}
          />
        )}
      </div>
      {details && (
        <Modal title="Szczegóły" close={() => setDetails(false)}>
          <dl className="note-details">
            <dt>Utworzono</dt>
            <dd>{new Date(note.createdAt).toLocaleString('pl-PL')}</dd>
            <dt>Zmieniono</dt>
            <dd>{new Date(note.updatedAt).toLocaleString('pl-PL')}</dd>
            <dt>Długość</dt>
            <dd>
              {counted(wordCount(note.body), 'słowo', 'słowa', 'słów')} ·{' '}
              {counted(note.body.length, 'znak', 'znaki', 'znaków')}
            </dd>
            <dt>Zapisano</dt>
            <dd>
              {saveFailed
                ? 'Błąd zapisu'
                : saving
                  ? 'Zapisywanie…'
                  : record.conflict
                    ? 'Konflikt do sprawdzenia'
                    : record.dirty || record.pending
                      ? 'Na tym urządzeniu'
                      : 'Zsynchronizowano'}
            </dd>
          </dl>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const name = tag.trim();
              if (!name) return;
              const tags = note.tags ?? [];
              if (tags.some((value) => value.toLocaleLowerCase() === name.toLocaleLowerCase())) {
                setTag('');
                return;
              }
              if (tags.length >= 50) {
                setTagError('Możesz dodać maksymalnie 50 tagów do jednej notatki.');
                return;
              }
              save({ ...note, tags: [...tags, name] });
              setTag('');
              setTagError('');
            }}
          >
            <label>
              Dodaj tag
              <input
                value={tag}
                maxLength={50}
                placeholder="Nazwa tagu"
                onChange={(event) => setTag(event.target.value)}
              />
            </label>
            <button className="wide" disabled={!tag.trim()}>
              Dodaj tag
            </button>
          </form>
          {tagError && (
            <p className="error-box" role="alert">
              {tagError}
            </p>
          )}
          {!!note.tags?.length && (
            <div className="tag-options">
              {note.tags.map((value) => (
                <button
                  key={value}
                  aria-label={`Usuń tag ${value}`}
                  onClick={() =>
                    save({ ...note, tags: note.tags!.filter((item) => item !== value) })
                  }
                >
                  {value}
                  <X size={14} />
                </button>
              ))}
            </div>
          )}
          {!!notebooks.length && (
            <label className="legacy-notebook">
              Notatnik
              <select
                aria-label="Notatnik tej notatki"
                value={note.notebookId ?? ''}
                onChange={(event) => save({ ...note, notebookId: event.target.value || null })}
              >
                <option value="">Brak</option>
                {notebooks.map((book) => (
                  <option key={book.id} value={book.id}>
                    {book.title}
                  </option>
                ))}
              </select>
            </label>
          )}
        </Modal>
      )}
      <span className="sr-only">Edycja: {noteTitle(note)}</span>
    </section>
  );
}
