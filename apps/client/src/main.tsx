import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { Capacitor } from '@capacitor/core';
import { bootstrap } from './bootstrap';
import { App } from './App';
import { errorMessage } from './polish';
import './styles.css';

if (!Capacitor.isNativePlatform() && 'serviceWorker' in navigator) registerSW({ immediate: true });
const root = createRoot(document.getElementById('root')!);
bootstrap()
  .then((application) => root.render(<App application={application} />))
  .catch((error) => {
    root.render(
      <main className="fatal">
        <h1>Nie udało się otworzyć notatek.</h1>
        <p>{errorMessage(error, 'Pamięć urządzenia jest niedostępna.')}</p>
        <p>
          Sprawdź ustawienia pamięci przeglądarki i odśwież stronę. Twoje dane nie zostały usunięte.
        </p>
        <button onClick={() => location.reload()}>Spróbuj ponownie</button>
      </main>,
    );
  });
