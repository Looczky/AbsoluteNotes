import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { retryDelay, type Entity } from '@absolute/domain';
import { SyncError, type LocalRecord } from '@absolute/client-core';
import type { Application } from '../bootstrap';
import { errorMessage } from '../polish';

export function useNotes(app: Application) {
  const [records, setRecords] = useState<LocalRecord[]>([]);
  const [ready, setReady] = useState(false);
  const [connected, setConnected] = useState(Boolean(app.sync));
  const [status, setStatus] = useState('Zapisano na tym urządzeniu');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const failedSaves = useRef(new Map<string, Entity>());
  const writes = useRef(Promise.resolve());
  const pending = useRef(0);
  const retry = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const active = useRef(true);
  const refresh = useCallback(async () => {
    const next = await app.notes.list();
    if (active.current && pending.current === 0 && failedSaves.current.size === 0) setRecords(next);
  }, [app]);
  const syncRef = useRef<() => Promise<void>>(async () => undefined);
  const schedule = useCallback((delay = 800) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void syncRef.current();
    }, delay);
  }, []);
  const sync = useCallback(async () => {
    if (!active.current) return;
    // Retries share the same queue as typing, so an old failed draft cannot
    // overwrite a newer save that arrives while storage is recovering.
    writes.current = writes.current.then(async () => {
      if (!failedSaves.current.size) return;
      try {
        for (const [id, entity] of failedSaves.current) {
          await app.notes.save(entity);
          failedSaves.current.delete(id);
        }
        setSaveFailed(false);
        setError('');
      } catch {
        setStatus('Błąd zapisu · dotknij, aby ponowić');
      }
    });
    await writes.current;
    if (failedSaves.current.size) return;
    if (!app.sync && !app.autoConnect) {
      setStatus('Zapisano na tym urządzeniu');
      return;
    }
    setStatus('Synchronizacja…');
    try {
      if (!app.sync) {
        await app.connect('');
        setConnected(true);
      }
      await app.sync!.sync();
      retry.current = 0;
      const next = await app.notes.list();
      const unsynced = next.some((record) => record.dirty || record.pending);
      setStatus(
        next.some((record) => record.conflict)
          ? 'Sprawdź konflikty synchronizacji'
          : unsynced
            ? 'Zmiany czekają na synchronizację'
            : 'Wszystko zsynchronizowane',
      );
      await refresh();
      schedule(unsynced ? 800 : 30_000);
    } catch (cause) {
      if (!active.current) return;
      if (cause instanceof SyncError && cause.code === 'authentication') {
        setStatus('Serwer wymaga aktualizacji');
        setError('Ten serwer nadal wymaga logowania. Zaktualizuj go do wersji bez hasła.');
      } else if (cause instanceof SyncError && cause.code === 'network') {
        setStatus('Brak połączenia · zapisano na urządzeniu');
        schedule(retryDelay(retry.current++, Math.random()));
      } else {
        setStatus('Synchronizacja wymaga uwagi');
        setError(
          errorMessage(
            cause,
            'Synchronizacja nie powiodła się. Lokalne notatki zostały zachowane.',
          ),
        );
      }
      await refresh();
    }
  }, [app, refresh, schedule]);
  syncRef.current = sync;
  useEffect(() => {
    active.current = true;
    void refresh()
      .then(() => {
        setReady(true);
        if (app.sync || app.autoConnect) schedule(100);
      })
      .catch((cause) => {
        setReady(true);
        setError(errorMessage(cause, 'Nie udało się odczytać notatek z pamięci urządzenia.'));
      });
    const online = () => schedule(100);
    const visible = () => {
      if (document.visibilityState === 'visible') {
        void refresh();
        online();
      }
    };
    window.addEventListener('online', online);
    document.addEventListener('visibilitychange', visible);
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (pending.current || failedSaves.current.size) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    let removeNative: (() => void) | undefined;
    if (Capacitor.isNativePlatform())
      void import('@capacitor/app').then(async ({ App }) => {
        const handle = await App.addListener('appStateChange', ({ isActive }) => {
          if (isActive) online();
        });
        if (!active.current) await handle.remove();
        else
          removeNative = () => {
            void handle.remove();
          };
      });
    return () => {
      active.current = false;
      if (timer.current) clearTimeout(timer.current);
      window.removeEventListener('online', online);
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('visibilitychange', visible);
      removeNative?.();
    };
  }, [app, refresh, schedule]);

  const action = useCallback(
    async <T>(operation: () => Promise<T>): Promise<T | undefined> => {
      try {
        await writes.current;
        if (failedSaves.current.size)
          throw new Error(
            'Some edits could not be saved. Retry sync or export your notes before continuing.',
          );
        const result = await operation();
        await refresh();
        setError('');
        schedule();
        return result;
      } catch (cause) {
        setError(errorMessage(cause, 'Nie udało się zapisać zmiany.'));
        return undefined;
      }
    },
    [refresh, schedule],
  );
  const save = useCallback(
    (entity: Entity) => {
      setRecords((previous) =>
        previous.map((record) =>
          record.id === entity.id ? { ...record, draft: entity, dirty: true } : record,
        ),
      );
      pending.current++;
      setSaving(true);
      writes.current = writes.current.then(async () => {
        try {
          await app.notes.save(entity);
          failedSaves.current.delete(entity.id);
          if (!failedSaves.current.size) {
            setSaveFailed(false);
            setError('');
          }
        } catch (cause) {
          failedSaves.current.set(entity.id, entity);
          setSaveFailed(true);
          setStatus('Błąd zapisu · dotknij, aby ponowić');
          setError(
            `Nie udało się zapisać zmian. ${errorMessage(cause, 'Wystąpił błąd pamięci urządzenia.')} Nie zamykaj tej strony. Wyeksportuj lub skopiuj tekst.`,
          );
        } finally {
          pending.current--;
          if (pending.current === 0) {
            setSaving(false);
            schedule();
          }
        }
      });
    },
    [app, schedule],
  );
  const connect = useCallback(
    async (serverUrl: string) => {
      await app.connect(serverUrl);
      setConnected(true);
      schedule(0);
    },
    [app, schedule],
  );
  return {
    records,
    ready,
    connected,
    status,
    error,
    saving,
    saveFailed,
    save,
    action,
    refresh,
    sync,
    connect,
    setError,
  };
}
