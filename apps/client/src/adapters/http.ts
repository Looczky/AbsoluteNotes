import { Capacitor, registerPlugin } from '@capacitor/core';
import type { Mutation } from '@absolute/domain';
import { SyncError, type SyncTransport } from '@absolute/client-core';
import {
  pageSchema,
  resultSchema,
  sessionSchema,
  snapshotSchema,
  type SessionInfo,
} from '@absolute/contracts';

interface SecureSessionPlugin {
  get(): Promise<{ token?: string }>;
  set(options: { token: string }): Promise<void>;
  clear(): Promise<void>;
}
const SecureSession = registerPlugin<SecureSessionPlugin>('SecureSession');
export class HttpTransport implements SyncTransport {
  private csrf = '';
  private token = '';
  private identity: string | null = null;
  constructor(
    readonly serverUrl: string,
    private readonly native = Capacitor.isNativePlatform(),
  ) {}
  async initialize(): Promise<void> {
    if (this.native) this.token = (await SecureSession.get()).token ?? '';
  }
  expectWorkspace(id: string): void {
    this.identity = id;
  }
  private async request(path: string, body?: unknown): Promise<unknown> {
    let response: Response;
    try {
      response = await fetch(`${this.serverUrl}/api/v1${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        credentials: this.native ? 'omit' : 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
          ...(this.csrf ? { 'X-CSRF-Token': this.csrf } : {}),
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
  private acceptSession(value: unknown): SessionInfo {
    const result = sessionSchema.parse(value);
    if (this.identity && result.workspaceId !== this.identity)
      throw new SyncError(
        'invalid',
        'This server now hosts a different workspace. Your existing notes have not been sent.',
      );
    this.csrf = result.csrf;
    return result;
  }
  async session(): Promise<SessionInfo> {
    return this.acceptSession(await this.request('/auth/session'));
  }
  async login(password: string): Promise<SessionInfo> {
    const result = this.acceptSession(
      await this.request('/auth/login', {
        password,
        deviceName: this.native ? 'Android' : 'Web browser',
        native: this.native,
      }),
    );
    if (result.token) {
      await SecureSession.set({ token: result.token });
      this.token = result.token;
    }
    return result;
  }
  async logout(): Promise<void> {
    await this.request('/auth/logout', {});
    this.csrf = '';
    this.token = '';
    if (this.native) await SecureSession.clear();
  }
  async pull(cursor: number, generation: string) {
    // A session check also verifies workspace identity before sending pending notes.
    await this.session();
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
