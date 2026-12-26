import { useCallback, useEffect, useState } from 'react';

export interface Async<T> { data?: T; error?: string; loading: boolean; retry: () => void }

/** Загружает данные при появлении на экране и при смене `key`. */
export function useAsync<T>(key: string | null, load: () => Promise<T>): Async<T> {
  const [state, setState] = useState<{ key: string | null; data?: T; error?: string }>({ key: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (key === null) return;
    let live = true;
    load().then((data) => live && setState({ key, data }), (e: Error) => live && setState({ key, error: e.message || 'Не удалось загрузить' }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);
  const retry = useCallback(() => {
    setState({ key: null });
    setAttempt((a) => a + 1);
  }, []);
  const current = state.key === key;
  return { data: current ? state.data : undefined, error: current ? state.error : undefined, loading: key !== null && !current, retry };
}

export function useOnline() {
  const [online, set] = useState(navigator.onLine);
  useEffect(() => {
    const f = () => set(navigator.onLine);
    addEventListener('online', f);
    addEventListener('offline', f);
    return () => { removeEventListener('online', f); removeEventListener('offline', f); };
  }, []);
  return online;
}
