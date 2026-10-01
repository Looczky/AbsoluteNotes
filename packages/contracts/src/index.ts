import { z } from 'zod';
import { BODY_LIMIT, TITLE_LIMIT, type Entity } from '@absolute/domain';

const id = z.string().min(1).max(100);
const base = {
  id,
  title: z.string().max(TITLE_LIMIT),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  deleted: z.boolean(),
};
export const entitySchema = z.discriminatedUnion('kind', [
  z
    .object({
      ...base,
      kind: z.literal('note'),
      body: z.string().max(BODY_LIMIT),
      notebookId: id.nullable(),
      pinned: z.boolean(),
      trashed: z.boolean(),
      template: z.enum(['note', 'list']).optional(),
      tags: z.array(z.string().trim().min(1).max(50)).max(50).optional(),
    })
    .strict(),
  z
    .object({
      ...base,
      kind: z.literal('notebook'),
      title: z.string().trim().min(1).max(TITLE_LIMIT),
    })
    .strict(),
]) satisfies z.ZodType<Entity>;
export const versionedSchema = z.object({
  entity: entitySchema,
  revision: z.number().int().positive(),
});
export const mutationSchema = z
  .object({ id, baseRevision: z.number().int().nonnegative(), entity: entitySchema })
  .strict();
export const pushSchema = z.object({ generation: id, mutation: mutationSchema }).strict();
export const resultSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('accepted'), current: versionedSchema }),
  z.object({ status: z.literal('conflict'), current: versionedSchema.nullable() }),
]);
export const pageSchema = z.object({
  generation: id,
  changes: z.array(z.object({ cursor: z.number().int().positive(), value: versionedSchema })),
  nextCursor: z.number().int().nonnegative(),
  hasMore: z.boolean(),
});
export const snapshotSchema = z.object({
  generation: id,
  values: z.array(versionedSchema),
  cursor: z.number().int().nonnegative(),
});
export const loginSchema = z
  .object({
    password: z.string().min(1).max(1024),
    deviceName: z.string().trim().min(1).max(100),
    native: z.boolean().default(false),
  })
  .strict();
export const sessionSchema = z.object({
  workspaceId: id,
  generation: id,
  csrf: z.string(),
  token: z.string().optional(),
  expiresAt: z.string(),
  deviceName: z.string(),
});
export type SessionInfo = z.infer<typeof sessionSchema>;
export const workspaceSchema = z.object({ workspaceId: id, generation: id });
export const archiveSchema = z
  .object({
    format: z.literal('absolute-notes'),
    version: z.literal(1),
    exportedAt: z.iso.datetime(),
    entities: z.array(entitySchema).max(100_000),
  })
  .strict();
export type Archive = z.infer<typeof archiveSchema>;
