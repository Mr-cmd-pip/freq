import type { Track } from '@freq/shared';
import { useState } from 'react';
import { useLocal } from '../local/store';
import { usePlayer } from '../player/store';
import { LyricsView } from './LyricsView';
import { SyncBadge } from './SyncBadge';
import { useOffset, useTrackLyrics, type TrackLyrics } from './useTrackLyrics';

/** Everything below the header of a lyrics surface (side panel or immersive view): sync indicator, lyrics, timing offset, report link. */
export function LyricsContent(props: { track: Track | undefined; quiet?: boolean; flush?: boolean; data?: TrackLyrics }) {
  return props.data ? <Body {...props} data={props.data} /> : <WithHook {...props} />;
}
function WithHook(props: { track: Track | undefined; quiet?: boolean; flush?: boolean }) { return <Body {...props} data={useTrackLyrics(props.track)} />; }

function Body({ track, quiet = false, flush = false, data }: { track: Track | undefined; quiet?: boolean; flush?: boolean; data: TrackLyrics }) {
  const { lyrics: ly, loading, error, instrumental, reportUrl, isLocal } = data;
  const seek = usePlayer((s) => s.seek), [offset, setOffset] = useOffset(track?.id), [attachErr, setAttachErr] = useState<string | null>(null);
  const synced = !!ly && ly.type !== 'static';
  const px = flush ? 'px-0' : 'px-5';   // the immersive view sits inside a padded page already
  const fade = `transition-[opacity,visibility] duration-500 ${quiet ? 'invisible opacity-0' : ''}`;   // hidden in distraction-free mode, also from the a11y tree
  return (
    <div className="relative z-10 flex h-full min-h-0 flex-1 flex-col">
      {ly && <div className={`${px} pb-2 ${fade}`}><SyncBadge ly={ly} offset={offset} /></div>}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col">
        {!track && <p className={`${px} py-10 text-white/70`}>Play a track to see its lyrics.</p>}
        {track && loading && <p role="status" className={`${px} py-10 text-white/70`}>Finding lyrics…</p>}
        {track && !loading && error && <p role="alert" className={`${px} py-10 text-amber-200`}>Couldn’t load lyrics: {error}</p>}
        {track && !loading && !error && !ly && <p role="status" className={`${px} py-10 text-white/70`}>{isLocal ? 'No lyrics attached to this file yet.' : instrumental ? 'Instrumental — no lyrics.' : 'No lyrics found for this track.'}</p>}
        {track && isLocal && (
          <div className={`${px} pb-4 ${fade}`}>
            <label className="inline-block cursor-pointer rounded-full border border-white/40 px-3 py-1.5 text-sm hover:bg-white/10 focus-within:outline focus-within:outline-2 focus-within:outline-white">{ly ? 'Replace lyrics file' : 'Add a .lrc / .ttml / .txt file'}
              <input type="file" accept=".lrc,.ttml,.xml,.txt" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setAttachErr(await useLocal.getState().attach(track.id, f)); }} />
            </label>
            {attachErr && <p role="alert" className="mt-2 text-sm text-amber-200">{attachErr}</p>}
          </div>
        )}
        {ly && <LyricsView key={track!.id} lyrics={ly} offset={offset} onSeek={seek} />}
      </div>
      <footer className={`relative z-10 flex flex-wrap items-center gap-x-4 gap-y-1 ${px} py-2 text-xs text-white/70 ${fade}`}>
        {synced && (
          <span className="flex items-center gap-1" role="group" aria-label="Lyrics timing offset">
            Timing
            <button onClick={() => setOffset(offset - 0.1)} aria-label="−0.1s: show lyrics later" className="rounded border border-white/30 px-2 py-0.5 hover:bg-white/10">−0.1s</button>
            <output aria-live="polite" className="w-14 text-center tabular-nums">{offset > 0 ? '+' : ''}{offset.toFixed(1)}s</output>
            <button onClick={() => setOffset(offset + 0.1)} aria-label="+0.1s: show lyrics earlier" className="rounded border border-white/30 px-2 py-0.5 hover:bg-white/10">+0.1s</button>
            {offset !== 0 && <button onClick={() => setOffset(0)} className="underline">reset</button>}
          </span>
        )}
        {track && ly && !isLocal && <a className="ml-auto underline" href={reportUrl ?? '/report'} target="_blank" rel="noreferrer">Report lyrics / DMCA</a>}
      </footer>
    </div>
  );
}
