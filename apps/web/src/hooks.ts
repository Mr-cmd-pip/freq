import { useEffect, useState } from 'react';

/** Tiny fetch hook: re-runs when `key` changes. `loading` is derived (result key ≠ current key), so no setState in the effect body. */
export function useAsync<T>(fn: () => Promise<T>, key: string) {
  const [res, set] = useState<{ key: string; data?: T; error?: string }>({ key: '' });
  useEffect(() => {
    let live = true;
    fn().then((data) => live && set({ key, data }), (e: Error) => live && set({ key, error: e.message }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return res.key === key ? { data: res.data, error: res.error, loading: false } : { data: undefined, error: undefined, loading: true };
}
