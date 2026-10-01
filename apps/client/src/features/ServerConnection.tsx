import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { HardDrive, X } from 'lucide-react';
import { errorMessage } from '../polish';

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
          .catch((cause) =>
            setError(
              errorMessage(cause, 'Nie udało się połączyć z serwerem. Sprawdź adres i połączenie.'),
            ),
          )
          .finally(() => setBusy(false));
      }}
    >
      <header>
        <h2 id="connect-title">Połącz swój serwer</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Zamknij połączenie"
          onClick={onCancel}
        >
          <X size={20} />
        </button>
      </header>
      <p className="muted">Synchronizuj notatki między urządzeniami. Bez konta i hasła.</p>
      {native ? (
        <label>
          Adres serwera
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
        <p>Ta strona korzysta z własnego serwera: {location.origin}</p>
      )}
      {error && (
        <p className="error-box" role="alert">
          {error}
        </p>
      )}
      <button className="primary wide" type="submit" disabled={busy}>
        <HardDrive size={17} />
        {busy ? 'Łączenie…' : 'Połącz z serwerem'}
      </button>
      <button className="text-button wide" type="button" onClick={onCancel}>
        Korzystaj tylko z tego urządzenia
      </button>
    </form>
  );
}
