import { toEvent, type Track } from '@freq/shared';
import { usePlayer } from '../player/store';
import { addEvent } from './store';

/**
 * Turns playback into listening events. Time is wall-clock time spent *playing* (paused time and seeking don't add up),
 * and the shared rules (packages/shared/src/insights.ts) decide whether a stretch counts as a play, a skip, or nothing.
 */
let cur: { track: Track; startedAt: number; acc: number; since: number | null } | null = null;

export function begin(track: Track) {
  wire();   // first listen: the player store exists by now
  flush();
  cur = { track, startedAt: Date.now(), acc: 0, since: usePlayer.getState().status === 'playing' ? performance.now() : null };
}
/** The listen in progress, as it would be recorded right now (not stored), so statistics include what is playing or paused at this moment. */
export function peek() {
  if (!cur) return null;
  return toEvent(cur.track, cur.startedAt, cur.acc + (cur.since != null ? performance.now() - cur.since : 0));
}
export function flush() {
  if (!cur) return;
  const c = cur; cur = null;
  const ms = c.acc + (c.since != null ? performance.now() - c.since : 0), e = toEvent(c.track, c.startedAt, ms);
  if (e) void addEvent(e);
}
let wired = false;
export function wire() {
  if (wired) return; wired = true;
  usePlayer.subscribe((s, prev) => {
    if (s.status === prev.status || !cur) return;
    const now = performance.now();
    if (s.status === 'playing') { if (cur.since == null) cur.since = now; }
    else if (cur.since != null) { cur.acc += now - cur.since; cur.since = null; if (s.status === 'idle') flush(); }
  });
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { /* keep timing: background playback is still listening */ } });
}
