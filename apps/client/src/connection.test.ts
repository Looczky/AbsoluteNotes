import { describe, expect, it, vi, afterEach } from 'vitest';
import { createId, normalizeServerUrl } from './connection';
afterEach(() => vi.unstubAllGlobals());
describe('simple local connections', () => {
  it('accepts bare LAN addresses, HTTP and HTTPS', () => {
    expect(normalizeServerUrl(' 192.168.1.25:4173 ')).toBe('http://192.168.1.25:4173');
    expect(normalizeServerUrl('http://192.168.1.25:4173/')).toBe('http://192.168.1.25:4173');
    expect(normalizeServerUrl('https://notes.home.arpa/')).toBe('https://notes.home.arpa');
  });
  it('rejects credentials, paths and unsupported schemes', () => {
    for (const value of [
      '',
      'ftp://notes.test',
      'http://name:pass@notes.test',
      'http://notes.test/path',
      'http://notes.test/?q=1',
      'http://notes.test/#x',
      'http://[',
    ])
      expect(() => normalizeServerUrl(value)).toThrow();
  });
  it('creates distinct UUIDs without requiring secure-context randomUUID', () => {
    const getRandomValues = crypto.getRandomValues.bind(crypto);
    vi.stubGlobal('crypto', { getRandomValues });
    const ids = new Set(Array.from({ length: 100 }, createId));
    expect(ids.size).toBe(100);
    expect(
      [...ids].every((id) =>
        /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(id),
      ),
    ).toBe(true);
  });
});
