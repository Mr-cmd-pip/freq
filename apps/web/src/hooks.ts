import { useEffect, useState } from 'react';

/** Tiny fetch hook: re-runs when `key` changes (or `retry()` is called). `loading` is derived (result key ≠ current key), so no setState in the effect body. */
export function useAsync<T>(fn: () => Promise<T>, key: string) {
  const [res, set] = useState<{ key: string; data?: T; error?: string }>({ key: '' }), [attempt, setAttempt] = useState(0);
  const k = `${key}#${attempt}`;
  useEffect(() => {
    let live = true;
    fn().then((data) => live && set({ key: k, data }), (e: Error) => live && set({ key: k, error: e.message }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k]);
  const retry = () => setAttempt((a) => a + 1);
  return res.key === k ? { data: res.data, error: res.error, loading: false, retry } : { data: undefined, error: undefined, loading: true, retry };
}
