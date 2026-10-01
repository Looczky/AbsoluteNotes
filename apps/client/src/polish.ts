import { displayTitle, type Entity } from '@absolute/domain';

export function noteTitle(entity: Entity): string {
  return displayTitle(entity, { note: 'Notatka bez tytułu', list: 'Lista bez tytułu' });
}

const plurals = new Intl.PluralRules('pl-PL');
export function counted(count: number, one: string, few: string, many: string): string {
  const form = plurals.select(count);
  return `${count} ${form === 'one' ? one : form === 'few' ? few : many}`;
}

// Translate errors at the presentation boundary; storage and sync keep their contracts.
const errors: Record<string, string> = {
  'Invalid note or notebook ID.': 'Nieprawidłowy identyfikator notatki lub notatnika.',
  'Titles can contain up to 200 characters.': 'Tytuł może mieć maksymalnie 200 znaków.',
  'Invalid date.': 'Nieprawidłowa data.',
  'Give your notebook a name.': 'Nadaj nazwę notatnikowi.',
  'This note is too large. Split it into smaller notes.':
    'Ta notatka jest za duża. Podziel ją na mniejsze notatki.',
  'Choose a note or list template.': 'Wybierz szablon notatki lub listy.',
  'Use up to 50 tags, each between 1 and 50 characters.':
    'Możesz dodać maksymalnie 50 tagów, każdy o długości od 1 do 50 znaków.',
  'Use a tag between 1 and 50 characters.': 'Tag musi mieć od 1 do 50 znaków.',
  'One of these notes no longer exists.': 'Jedna z zaznaczonych notatek już nie istnieje.',
  'This item no longer exists.': 'Ten element już nie istnieje.',
  'Item identity cannot be changed.':
    'Nie można zmienić identyfikatora ani daty utworzenia elementu.',
  'Notebook not found.': 'Nie znaleziono notatnika.',
  'Move all notes, including trashed notes, out of this notebook first.':
    'Najpierw przenieś wszystkie notatki z tego notatnika, również te z kosza.',
  'This conflict has already been resolved.': 'Ten konflikt został już rozwiązany.',
  'The archive contains duplicate IDs.': 'Kopia zapasowa zawiera powtarzające się identyfikatory.',
  'Choose an existing notebook.': 'Wybierz istniejący notatnik.',
  'This device belongs to another workspace. Export your notes and use a separate browser profile or app installation.':
    'To urządzenie jest przypisane do innego zbioru notatek. Wyeksportuj notatki i użyj osobnego profilu przeglądarki lub instalacji aplikacji.',
  'Use the original server for this workspace. Export notes before switching servers.':
    'Użyj dotychczasowego serwera. Przed zmianą serwera wyeksportuj notatki.',
  'This server now hosts a different workspace. Your existing notes have not been sent.':
    'Ten serwer zawiera teraz inny zbiór notatek. Twoje notatki nie zostały wysłane.',
  'Your server is unreachable. Changes are saved on this device.':
    'Nie można połączyć się z serwerem. Zmiany zapisano na tym urządzeniu.',
  'The server returned an invalid response.': 'Serwer zwrócił nieprawidłową odpowiedź.',
  'Invalid sync response.': 'Nieprawidłowa odpowiedź synchronizacji.',
  'Sync failed. Your changes are retained.':
    'Synchronizacja nie powiodła się. Twoje zmiany zostały zachowane.',
  'Connect to your server first.': 'Najpierw połącz się ze swoim serwerem.',
  'Enter your server address.': 'Wpisz adres swojego serwera.',
  'Enter a server address, for example 192.168.1.25:4173.':
    'Wpisz adres serwera, np. 192.168.1.25:4173.',
  'Enter just the server address, without a path or credentials.':
    'Wpisz sam adres serwera, bez ścieżki, loginu i hasła.',
  'Some edits could not be saved. Retry sync or export your notes before continuing.':
    'Nie udało się zapisać części zmian. Przed kontynuowaniem ponów synchronizację lub wyeksportuj notatki.',
  'Local database is newer than this app. Upgrade the app.':
    'Lokalna baza danych jest nowsza niż aplikacja. Zaktualizuj aplikację.',
  'Archive is too large. The import limit is 50 MB.':
    'Kopia zapasowa jest za duża. Limit importu wynosi 50 MB.',
  'The notebook is missing or deleted. Move the note to another notebook.':
    'Notatnik nie istnieje lub został usunięty. Przenieś notatkę do innego notatnika.',
  'Move all notes out of this notebook before deleting it.':
    'Przed usunięciem notatnika przenieś z niego wszystkie notatki.',
  'The server was restored. Refresh your synchronized baseline.':
    'Serwer został przywrócony z kopii zapasowej. Ponów synchronizację.',
  'Sync cursor is ahead of the server.':
    'Stan synchronizacji różni się od stanu serwera. Ponów synchronizację.',
  'Invalid request token. Refresh and try again.': 'Odśwież stronę i spróbuj ponownie.',
  'Origin is not allowed.': 'Serwer nie zezwala na połączenie z tej strony.',
  'Mutation ID was reused with different content.':
    'Wykryto niespójne dane synchronizacji. Twoje lokalne zmiany zostały zachowane.',
};

export function errorMessage(
  cause: unknown,
  fallback = 'Nie udało się wykonać operacji. Spróbuj ponownie.',
): string {
  if (cause instanceof Error) {
    if (cause.name === 'QuotaExceededError')
      return 'Brak miejsca na urządzeniu. Zwolnij miejsce i ponów zapis.';
    return errors[cause.message] ?? fallback;
  }
  return fallback;
}
