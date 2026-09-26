import type { Mutation } from '@absolute/domain';
import { SyncError, type SyncTransport } from '@absolute/client-core';
import { pageSchema, resultSchema, workspaceSchema, snapshotSchema } from '@absolute/contracts';

export class HttpTransport implements SyncTransport {
  private identity: string | null = null;
  constructor(readonly serverUrl: string) {}
  expectWorkspace(id: string): void {
    this.identity = id;
  }
  private async request(path: string, body?: unknown): Promise<unknown> {
    let response: Response;
    try {
      response = await fetch(`${this.serverUrl}/api/v1${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        credentials: 'omit',
        headers: {
          'Content-Type': 'application/json',
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new SyncError(
        'network',
        'Your server is unreachable. Changes are saved on this device.',
      );
    }
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new SyncError('invalid', 'The server returned an invalid response.');
    }
    if (!response.ok) {
      const error = data as { code?: string; message?: string };
      throw new SyncError(
        response.status === 401
          ? 'authentication'
          : error.code === 'reset_required'
            ? 'reset_required'
            : response.status >= 500 || response.status === 429
              ? 'network'
              : 'invalid',
        error.message ?? 'Sync failed. Your changes are retained.',
      );
    }
    return data;
  }
  async workspace() {
    const result = workspaceSchema.parse(await this.request('/workspace'));
    if (this.identity && result.workspaceId !== this.identity)
      throw new SyncError(
        'invalid',
        'This server now hosts a different workspace. Your existing notes have not been sent.',
      );
    return result;
  }
  async pull(cursor: number, generation: string) {
    // Verify workspace identity before sending pending notes.
    await this.workspace();
    return pageSchema.parse(
      await this.request(
        `/sync/changes?cursor=${cursor}&generation=${encodeURIComponent(generation)}`,
      ),
    );
  }
  async push(mutation: Mutation, generation: string) {
    return resultSchema.parse(await this.request('/sync/mutations', { mutation, generation }));
  }
  async snapshot() {
    return snapshotSchema.parse(await this.request('/sync/snapshot'));
  }
}
