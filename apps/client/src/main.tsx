import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { Capacitor } from '@capacitor/core';
import { bootstrap } from './bootstrap';
import { App } from './App';
import './styles.css';

if (!Capacitor.isNativePlatform() && 'serviceWorker' in navigator) registerSW({ immediate: true });
const root = createRoot(document.getElementById('root')!);
bootstrap()
  .then((application) => root.render(<App application={application} />))
  .catch((error) => {
    root.render(
      <main className="fatal">
        <h1>We couldn’t open your notebook.</h1>
        <p>{error instanceof Error ? error.message : 'Local storage is unavailable.'}</p>
        <p>
          Check your browser’s storage settings, then reload. Existing data has not been cleared.
        </p>
        <button onClick={() => location.reload()}>Try again</button>
      </main>,
    );
  });
