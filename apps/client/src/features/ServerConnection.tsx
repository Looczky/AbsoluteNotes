import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { HardDrive, X } from 'lucide-react';

export function ServerConnection({
  connect,
  initialUrl = '',
  onCancel,
}: {
  connect(url: string): Promise<void>;
  initialUrl?: string;
  onCancel(): void;
}) {
  const [url, setUrl] = useState(initialUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const native = Capacitor.isNativePlatform();
  return (
    <form
      className="modal small-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="connect-title"
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        setError('');
        void connect(url)
          .then(onCancel)
          .catch((cause) => setError(cause instanceof Error ? cause.message : 'Could not connect.'))
          .finally(() => setBusy(false));
      }}
    >
      <header>
        <h2 id="connect-title">Connect your server</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Close connection"
          onClick={onCancel}
        >
          <X size={20} />
        </button>
      </header>
      <p className="muted">Sync your notes across devices. No account or password needed.</p>
      {native ? (
        <label>
          Server address
          <input
            autoFocus
            type="text"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="192.168.1.25:4173"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            required
          />
        </label>
      ) : (
        <p>This website uses its own server: {location.origin}</p>
      )}
      {error && (
        <p className="error-box" role="alert">
          {error}
        </p>
      )}
      <button className="primary wide" type="submit" disabled={busy}>
        <HardDrive size={17} />
        {busy ? 'Connecting…' : 'Connect server'}
      </button>
      <button className="text-button wide" type="button" onClick={onCancel}>
        Keep using this device only
      </button>
    </form>
  );
}
