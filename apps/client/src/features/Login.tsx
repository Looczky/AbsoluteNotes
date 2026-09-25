import { useState, type FormEvent } from 'react';
import { Capacitor } from '@capacitor/core';
import { ArrowRight, BookOpen, HardDrive, LockKeyhole, RefreshCw } from 'lucide-react';
export function Login({
  connect,
  reconnect = false,
  initialUrl = '',
  onCancel,
}: {
  connect(url: string, password: string): Promise<void>;
  reconnect?: boolean;
  initialUrl?: string;
  onCancel?: () => void;
}) {
  const [url, setUrl] = useState(initialUrl);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await connect(url, password);
      onCancel?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not connect.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={reconnect ? 'login reconnect' : 'login'}>
      <div className="login-intro">
        <div className="brand">
          <span className="brand-icon">
            <BookOpen size={21} />
          </span>
          Absolute<span>Notes</span>
        </div>
        <span className="eyebrow">A LITTLE SPACE FOR YOUR MIND</span>
        <h1>
          Your thoughts.
          <br />
          Your own space.
        </h1>
        <p>A quiet notebook for ideas, everyday lists, and things worth keeping.</p>
        <div className="paper-scene" aria-hidden="true">
          <div className="paper-back" />
          <div className="paper-front">
            <span className="paper-date">A fresh page</span>
            <span className="paper-title">
              Make room
              <br />
              for a little clarity.
            </span>
            <div className="paper-rule" />
            <div className="paper-rule" />
            <div className="paper-rule short" />
            <span className="paper-flower">✳</span>
          </div>
        </div>
        <div className="privacy-line">
          <LockKeyhole size={14} /> Stored on your devices. Synced to your server.
        </div>
      </div>
      <div className="login-form-panel">
        <form
          onSubmit={(event) => {
            void submit(event);
          }}
        >
          <div className="small-icon">
            <HardDrive size={24} />
          </div>
          <h2>{reconnect ? 'Welcome back' : 'Open your notebook'}</h2>
          <p>
            {reconnect
              ? 'Sign in again to resume syncing. Your local notes are still here.'
              : 'Connect to your private server to get started.'}
          </p>
          {Capacitor.isNativePlatform() && (
            <label>
              Server address
              <input
                type="url"
                autoComplete="url"
                placeholder="https://notes.home.arpa"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                required
              />
            </label>
          )}
          <label>
            Workspace password
            <input
              type="password"
              autoComplete="current-password"
              placeholder="Your server password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              autoFocus
            />
          </label>
          {error && (
            <div role="alert" className="error-box">
              {error}
            </div>
          )}
          <button className="primary wide" type="submit" disabled={busy}>
            {busy ? <RefreshCw size={17} className="spin" /> : <ArrowRight size={17} />}
            {busy ? 'Connecting…' : 'Open my notes'}
          </button>
          {onCancel && (
            <button type="button" className="text-button wide" onClick={onCancel}>
              Continue offline
            </button>
          )}
          <p className="form-footnote">
            One workspace. No registration.
            <br />
            Your notes stay within the server you control.
          </p>
        </form>
      </div>
    </div>
  );
}
