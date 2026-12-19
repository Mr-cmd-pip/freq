/**
 * Anonymous crash reports: when the app throws, send the error message, the page path (no query string), and the app version to our own
 * /api/client-error, which writes one redacted log line. No cookies, no account id, no IP stored, no third-party service. Off switch in Settings.
 */
const KEY = 'freq.errors.report';
export const reportingOn = () => { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } };
export const setReporting = (v: boolean) => { try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* applies to this tab only */ } };

const seen = new Set<string>();
export function reportError(e: unknown, kind: 'error' | 'rejection' | 'boundary' = 'error') {
  if (!reportingOn() || seen.size >= 5) return;                              // at most 5 distinct reports per page load
  const err = e instanceof Error ? e : new Error(typeof e === 'string' ? e : 'non-error thrown');
  const message = err.message.slice(0, 300);
  if (seen.has(message) || /Failed to fetch|NetworkError|Load failed|AbortError/i.test(message)) return;   // connectivity noise isn't a bug
  seen.add(message);
  const body = JSON.stringify({ message, kind, route: location.pathname, build: document.querySelector<HTMLScriptElement>('script[type=module][src*="/assets/"]')?.src.split('/').pop()?.slice(0, 40) ?? '', stack: (err.stack ?? '').split('\n').slice(1, 3).join(' ').slice(0, 300) });
  try { void fetch('/api/client-error', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true, credentials: 'omit' }).catch(() => {}); } catch { /* reporting must never throw */ }
}
export function installErrorReporting() {
  addEventListener('error', (ev) => reportError(ev.error ?? ev.message, 'error'));
  addEventListener('unhandledrejection', (ev) => reportError(ev.reason, 'rejection'));
}
