import { useEffect, useState } from 'react';
import { useSleep, FADE_S } from '../player/sleep';

const PRESETS = [15, 30, 45, 60];
/** Pick a stop time; shows what is armed and counts down. Plain buttons, no hidden state. */
export function SleepTimer() {
  const { endsAt, atTrackEnd, minutes, trackEnd, cancel } = useSleep();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!endsAt) return; const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, [endsAt]);
  const left = endsAt ? Math.max(0, Math.ceil((endsAt - now) / 1000)) : 0;
  return (
    <div role="group" aria-label="Sleep timer" className="text-sm">
      <p className="mb-2 text-dim" role="status">{endsAt ? `Stopping in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} (fades out over ${FADE_S} seconds).` : atTrackEnd ? 'Stopping when this track ends.' : 'Off'}</p>
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((m) => <button key={m} onClick={() => minutes(m)} className="h-8 rounded-lg border border-field px-3 hover:bg-hover">{m} min</button>)}
        <button onClick={trackEnd} className="h-8 rounded-lg border border-field px-3 hover:bg-hover">End of track</button>
        <button onClick={cancel} disabled={!endsAt && !atTrackEnd} className="h-8 rounded-lg border border-field px-3 hover:bg-hover disabled:opacity-40">Cancel</button>
      </div>
    </div>
  );
}
