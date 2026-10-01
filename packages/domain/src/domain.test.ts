import { describe, expect, it } from 'vitest';
import {
  BODY_LIMIT,
  decideMutation,
  displayTitle,
  excerpt,
  newNote,
  newNotebook,
  retryDelay,
  sameEntity,
  validateEntity,
  wordCount,
} from './index';
const now = '2026-09-25T12:00:00.000Z';
describe('note rules', () => {
  it('preserves empty content, Unicode, Markdown and checklist text', () => {
    const note = newNote('note', now);
    expect(displayTitle(note)).toBe('Untitled note');
    note.body = '# Żółw 🐢\n- [ ] Bring café notes\n';
    expect(validateEntity(note)).toEqual(note);
    expect(displayTitle({ ...note, title: ' hello ' })).toBe('hello');
    expect(displayTitle(note)).toBe('Żółw 🐢');
    expect(displayTitle({ ...note, body: '\n- [x] Milk\n- [ ] Eggs' })).toBe('Milk');
    expect(displayTitle({ ...note, template: 'list', body: '- [ ] ' })).toBe('Untitled list');
    expect(excerpt(note)).toBe('Żółw 🐢 - Bring café notes');
    expect(wordCount('')).toBe(0);
    expect(wordCount(' a\n b  c ')).toBe(3);
  });
  it('validates identity, dates and size limits', () => {
    const note = newNote('note', now);
    for (const patch of [
      { id: '' },
      { id: 'a'.repeat(101) },
      { title: 'a'.repeat(201) },
      { createdAt: 'bad' },
      { updatedAt: 'bad' },
      { body: 'a'.repeat(BODY_LIMIT + 1) },
      { tags: [''] },
      { tags: ['a'.repeat(51)] },
      { tags: Array.from({ length: 51 }, (_, index) => String(index)) },
    ])
      expect(() => validateEntity({ ...note, ...patch })).toThrow();
    expect(() => validateEntity({ ...note, body: 'a'.repeat(BODY_LIMIT) })).not.toThrow();
    expect(() => validateEntity({ ...note, template: 'list', tags: ['Shopping'] })).not.toThrow();
    expect(() => newNotebook('book', '  ', now)).toThrow('name');
    expect(newNotebook('book', ' Work ', now).title).toBe('Work');
  });
  it('compares persisted fields independently of object key order', () => {
    const note = newNote('note', now);
    expect(sameEntity(note, { ...note })).toBe(true);
    expect(sameEntity(note, { ...note, template: 'note', tags: [] })).toBe(true);
    for (const patch of [
      { id: 'other' },
      { title: 'other' },
      { body: 'other' },
      { template: 'list' as const },
      { tags: ['Shopping'] },
      { notebookId: 'book' },
      { pinned: true },
      { trashed: true },
      { deleted: true },
      { createdAt: '2026-09-24T12:00:00.000Z' },
      { updatedAt: '2026-09-26T12:00:00.000Z' },
    ])
      expect(sameEntity(note, { ...note, ...patch })).toBe(false);
    const book = newNotebook('note', 'Work', now);
    expect(sameEntity(book, { ...book })).toBe(true);
    expect(sameEntity({ ...note, title: 'Work' }, book)).toBe(false);
  });
});
describe('revision policy', () => {
  const entity = newNote('note', now);
  it('accepts creation and updates against their base', () => {
    expect(decideMutation(null, { id: 'm1', baseRevision: 0, entity })).toEqual({
      status: 'accepted',
      current: { entity, revision: 1 },
    });
    expect(
      decideMutation({ entity, revision: 2 }, { id: 'm2', baseRevision: 2, entity }).status,
    ).toBe('accepted');
  });
  it('preserves stale edits and prevents accidental resurrection or identity changes', () => {
    expect(decideMutation(null, { id: 'm1', baseRevision: 1, entity }).status).toBe('conflict');
    const current = { entity, revision: 2 };
    expect(decideMutation(current, { id: 'm2', baseRevision: 1, entity }).status).toBe('conflict');
    expect(
      decideMutation(
        { ...current, entity: { ...entity, deleted: true } },
        { id: 'm3', baseRevision: 2, entity },
      ).status,
    ).toBe('conflict');
    expect(
      decideMutation(current, {
        id: 'm4',
        baseRevision: 2,
        entity: { ...entity, createdAt: '2026-09-26T12:00:00.000Z' },
      }).status,
    ).toBe('conflict');
    expect(
      decideMutation(current, {
        id: 'm5',
        baseRevision: 2,
        entity: newNotebook('note', 'book', now),
      }).status,
    ).toBe('conflict');
  });
  it('bounds exponential retries and jitter', () => {
    expect(retryDelay(0, 0)).toBe(750);
    expect(retryDelay(1, 1)).toBe(2000);
    expect(retryDelay(100, 9)).toBe(60000);
    expect(retryDelay(-1, -1)).toBe(750);
  });
});
