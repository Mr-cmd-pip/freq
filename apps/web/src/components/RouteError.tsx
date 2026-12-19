import { useRouteError } from 'react-router-dom';
import { useEffect } from 'react';
import { reportError } from '../errorReport';
import { ErrorState } from './EmptyState';

const CHUNK = /Importing a module script failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Unable to preload CSS/i;
const KEY = 'freq.chunk-reload';

/** Shown inside the app shell when a page fails to load or crashes. A page file that no longer exists (an old tab after a deploy) is fixed by one automatic reload; anything else gets a clear message and a retry. */
export function RouteError() {
  const e = useRouteError(), msg = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
  useEffect(() => { if (!CHUNK.test(msg)) reportError(e, 'boundary'); }, [e, msg]);
  if (CHUNK.test(msg)) {
    let tried = false; try { tried = sessionStorage.getItem(KEY) === location.pathname; if (!tried) sessionStorage.setItem(KEY, location.pathname); } catch { /* storage unavailable: just show the message */ }
    if (!tried) { location.reload(); return <p role="status" className="py-16 text-center text-dim">Updating Freq…</p>; }
    return <ErrorState title="Couldn’t load this page" message="A new version of Freq may have been released, or the connection dropped. Reload to continue." onRetry={() => { try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } location.reload(); }} />;
  }
  return <ErrorState title="This page hit a problem" message="Nothing you saved was lost. Try again, or go back home." onRetry={() => location.reload()} />;
}
