import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { ServiceError } from './sync';
const scryptAsync = promisify(scrypt);
export interface Session {
  hash: string;
  csrf: string;
  deviceName: string;
  expiresAt: string;
}
export interface SessionStore {
  save(session: Session): void;
  find(hash: string): Session | undefined;
  remove(hash: string): void;
}
export function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
export async function hashPassword(password: string): Promise<string> {
  if (password.length < 12 || password.length > 1024)
    throw new Error('Use a password between 12 and 1024 characters.');
  const salt = randomBytes(16).toString('hex');
  const key = (await scryptAsync(password, salt, 64)) as Buffer;
  return `scrypt:${salt}:${key.toString('hex')}`;
}
export function validPasswordHash(value: string): boolean {
  return /^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/.test(value);
}
export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  if (!validPasswordHash(encoded)) return false;
  const [, salt, key] = encoded.split(':');
  const actual = (await scryptAsync(password, salt!, 64)) as Buffer;
  return timingSafeEqual(actual, Buffer.from(key!, 'hex'));
}
export class Sessions {
  constructor(
    private readonly store: SessionStore,
    private readonly passwordHash: string,
    private readonly now = () => Date.now(),
  ) {}
  async login(password: string, deviceName: string): Promise<{ token: string; session: Session }> {
    if (!(await verifyPassword(password, this.passwordHash)))
      throw new ServiceError(401, 'authentication', 'Incorrect password.');
    const token = randomBytes(32).toString('base64url');
    const session = {
      hash: digest(token),
      csrf: randomBytes(32).toString('base64url'),
      deviceName,
      expiresAt: new Date(this.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    };
    this.store.save(session);
    return { token, session };
  }
  authenticate(token: string | undefined): Session {
    const session = token ? this.store.find(digest(token)) : undefined;
    if (!session || Date.parse(session.expiresAt) <= this.now())
      throw new ServiceError(401, 'authentication', 'Sign in to sync your notes.');
    return session;
  }
  logout(session: Session): void {
    this.store.remove(session.hash);
  }
}
