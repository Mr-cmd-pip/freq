import type { Track } from '@freq/shared';
import { useEffect, useState } from 'react';
import { useLocal } from '../local/store';
import type { TrackLyrics } from './useTrackLyrics';

/** True once `on` has stayed true for `ms` (so "Finding lyrics…" can admit it is taking long instead of spinning forever). */
function useSlow(on: boolean, ms: number) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(() => setSlow(true), ms);
    return () => { clearTimeout(t); setSlow(false); };
  }, [on, ms]);
  return on && slow;
}

const btn = 'rounded-full border border-white/40 px-3 py-1.5 text-sm hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white';

/**
 * Every "no synced lyrics on screen" condition, each with a plain explanation and a way forward:
 * loading (with a slow notice), provider failure (retry), provider-restricted, instrumental, nothing found (retry / own file), no track.
 * Never claims lyrics exist that don't, and never spins indefinitely.
 */
export function LyricsStatus({ track, data, px = 'px-5', onBack }: { track: Track | undefined; data: TrackLyrics; px?: string; onBack?: () => void }) {
  const { lyrics: ly, loading, error, instrumental, isLocal, restricted, retry } = data;
  const slow = useSlow(loading, 8000), [err, setErr] = useState<string | null>(null);
  if (!track) return <p className={`${px} py-10 text-white/70`}>Play a track to see its lyrics.</p>;
  if (ly) return null;
  const back = onBack && <button onClick={onBack} className={btn}>Back to artwork</button>;
  const attach = (
    <label className={`${btn} inline-block cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-white`}>Use my own lyrics file
      <input type="file" accept=".lrc,.ttml,.xml,.txt" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setErr(await useLocal.getState().attach(track.id, f)); }} />
    </label>
  );
  const box = (title: string, body: string, actions: React.ReactNode, role: 'status' | 'alert' = 'status') => (
    <div role={role} data-lyrics-state={title} className={`${px} py-8`}>
      <p className="font-display text-lg font-semibold">{title}</p>
      <p className="mt-1 max-w-prose text-sm text-white/75">{body}</p>
      <div className="mt-4 flex flex-wrap gap-2">{actions}</div>
      {err && <p role="alert" className="mt-2 text-sm text-amber-200">{err}</p>}
    </div>
  );
  if (restricted) return box('Lyrics aren’t shown for Spotify tracks', restricted, back);
  if (loading) return slow
    ? box('Still looking for lyrics', 'The lyrics source is slow right now. You can keep listening; they will appear if they arrive.', <button onClick={retry} className={btn}>Try again</button>)
    : <p role="status" className={`${px} py-10 text-white/70`}>Finding lyrics…</p>;
  if (error) return box('Couldn’t load lyrics', `${error}. Your music is unaffected.`, <><button onClick={retry} className={btn}>Try again</button>{attach}{back}</>, 'alert');
  if (instrumental) return box('Instrumental', 'This track has no vocals, so there is nothing to sync.', back);
  if (isLocal) return box('No lyrics attached to this file yet', 'Add a .lrc, .ttml or .txt file. It stays on this device.', <>{attach}{back}</>);
  return box('No lyrics found for this track', 'Freq looks in LRCLIB (community lyrics), and many independent releases aren’t there. Nothing is made up. If the title is unusual the match may also simply have failed.', <><button onClick={retry} className={btn}>Look again</button>{attach}{back}</>);
}
