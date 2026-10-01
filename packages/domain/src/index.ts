export const TITLE_LIMIT = 200;
export const BODY_LIMIT = 1_000_000;

interface EntityBase {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  deleted: boolean;
}
export interface Note extends EntityBase {
  kind: 'note';
  body: string;
  notebookId: string | null;
  pinned: boolean;
  trashed: boolean;
  template?: 'note' | 'list';
  tags?: string[];
}
export interface Notebook extends EntityBase {
  kind: 'notebook';
}
export type Entity = Note | Notebook;
export interface VersionedEntity {
  entity: Entity;
  revision: number;
}
export interface Mutation {
  id: string;
  baseRevision: number;
  entity: Entity;
}
export type MutationResult =
  | { status: 'accepted'; current: VersionedEntity }
  | { status: 'conflict'; current: VersionedEntity | null };
export interface Change {
  cursor: number;
  value: VersionedEntity;
}
export interface ChangePage {
  generation: string;
  changes: Change[];
  nextCursor: number;
  hasMore: boolean;
}
export interface Snapshot {
  generation: string;
  values: VersionedEntity[];
  cursor: number;
}

export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DomainError';
  }
}

export function validateEntity(entity: Entity): Entity {
  if (!entity.id || entity.id.length > 100) throw new DomainError('Invalid note or notebook ID.');
  if (entity.title.length > TITLE_LIMIT)
    throw new DomainError(`Titles can contain up to ${TITLE_LIMIT} characters.`);
  if (
    !Number.isFinite(Date.parse(entity.createdAt)) ||
    !Number.isFinite(Date.parse(entity.updatedAt))
  )
    throw new DomainError('Invalid date.');
  if (entity.kind === 'notebook' && !entity.title.trim())
    throw new DomainError('Give your notebook a name.');
  if (entity.kind === 'note' && entity.body.length > BODY_LIMIT)
    throw new DomainError('This note is too large. Split it into smaller notes.');
  if (entity.kind === 'note') {
    if (entity.template !== undefined && !['note', 'list'].includes(entity.template))
      throw new DomainError('Choose a note or list template.');
    if (
      entity.tags &&
      (entity.tags.length > 50 || entity.tags.some((tag) => !tag.trim() || tag.length > 50))
    )
      throw new DomainError('Use up to 50 tags, each between 1 and 50 characters.');
  }
  return entity;
}

export function newNote(id: string, now: string, notebookId: string | null = null): Note {
  return {
    id,
    kind: 'note',
    title: '',
    body: '',
    notebookId,
    pinned: false,
    trashed: false,
    deleted: false,
    createdAt: now,
    updatedAt: now,
  };
}

export function newNotebook(id: string, title: string, now: string): Notebook {
  const entity: Notebook = {
    id,
    kind: 'notebook',
    title: title.trim(),
    deleted: false,
    createdAt: now,
    updatedAt: now,
  };
  validateEntity(entity);
  return entity;
}

export function displayTitle(
  entity: Entity,
  fallback = { note: 'Untitled note', list: 'Untitled list' },
): string {
  if (entity.title.trim()) return entity.title.trim();
  if (entity.kind === 'note') {
    const firstLine = entity.body
      .split('\n')
      .map((line) =>
        line.replace(/^\s*(?:[-*+]\s+\[[ xX]\]\s*|[-*+]\s+|\d+\.\s+|#{1,6}\s+|>\s*)/, '').trim(),
      )
      .find(Boolean);
    if (firstLine) return firstLine;
    if (entity.template === 'list') return fallback.list;
  }
  return fallback.note;
}
export function excerpt(note: Note): string {
  return note.body
    .replace(/[#*_`>[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}
export function wordCount(body: string): number {
  return body.trim() ? body.trim().split(/\s+/u).length : 0;
}
export function sameEntity(a: Entity, b: Entity): boolean {
  return (
    a.id === b.id &&
    a.kind === b.kind &&
    a.title === b.title &&
    a.deleted === b.deleted &&
    a.createdAt === b.createdAt &&
    a.updatedAt === b.updatedAt &&
    (a.kind !== 'note' ||
      (b.kind === 'note' &&
        a.body === b.body &&
        a.notebookId === b.notebookId &&
        a.pinned === b.pinned &&
        a.trashed === b.trashed &&
        (a.template ?? 'note') === (b.template ?? 'note') &&
        JSON.stringify(a.tags ?? []) === JSON.stringify(b.tags ?? [])))
  );
}

export function decideMutation(
  current: VersionedEntity | null,
  mutation: Mutation,
): MutationResult {
  validateEntity(mutation.entity);
  if (
    mutation.baseRevision !== (current?.revision ?? 0) ||
    current?.entity.deleted ||
    (current &&
      (current.entity.kind !== mutation.entity.kind ||
        current.entity.createdAt !== mutation.entity.createdAt))
  ) {
    return { status: 'conflict', current };
  }
  return {
    status: 'accepted',
    current: { entity: mutation.entity, revision: (current?.revision ?? 0) + 1 },
  };
}

export function retryDelay(attempt: number, random: number): number {
  return Math.round(
    Math.min(60_000, 1000 * 2 ** Math.min(6, Math.max(0, attempt))) *
      (0.75 + Math.min(1, Math.max(0, random)) / 4),
  );
}
