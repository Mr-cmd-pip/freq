import { Maximize2, Pause, Play } from 'lucide-react';
import { DEMO_MOMENTS, DEMO_TRACK, isDemo } from '../experience/fixture';
import { LyricsContent } from '../lyrics/LyricsContent';
import { PageHeader } from '../components/PageHeader';
import { usePlayer } from '../player/store';
import { useUi } from '../player/ui';

/** Guest-accessible showcase of Freq's synced-lyrics experience. Everything here is a synthetic fixture and says so. */
export default function Experience() {
  const track = usePlayer((s) => s.queue[s.index]?.track), status = usePlayer((s) => s.status);
  const { playTracks, togglePlay, seek } = usePlayer.getState(), setLyricsView = useUi((s) => s.setLyricsView);
  const mine = isDemo(track), playing = mine && status === 'playing';
  const start = () => { if (mine) togglePlay(); else playTracks([DEMO_TRACK], 0); };
  const jump = (at: number) => { if (!mine) playTracks([DEMO_TRACK], 0); window.setTimeout(() => seek(at), mine ? 0 : 400); };
  return (
    <div>
      <PageHeader eyebrow="Experience Freq" title="Lyrics that follow the song" subtitle="A short demo of synced lyrics: line by line, word by word, with duets, backing vocals and instrumental breaks. No account needed." />
      <p data-testid="synthetic-notice" className="mb-6 max-w-2xl rounded-lg border border-line bg-surface p-3 text-sm text-dim">
        <strong className="font-medium text-ink">Synthetic demo.</strong> The music is a generated chord pattern and the words were written for this demo. It is not a real recording and not real song lyrics. Provenance and licence (CC0): <a className="underline" href="/experience/ATTRIBUTION.md">attribution</a>.
      </p>
      <div className="grid gap-6 main-lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <section aria-label="Demo controls" className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <button onClick={start} className="inline-flex h-11 items-center gap-2 rounded-lg bg-accent px-5 font-semibold text-on-accent">
              {playing ? <Pause size={18} aria-hidden /> : <Play size={18} aria-hidden />}{playing ? 'Pause demo' : mine ? 'Resume demo' : 'Play demo'}
            </button>
            <button onClick={() => { if (!mine) playTracks([DEMO_TRACK], 0); setLyricsView(true); }} className="inline-flex h-11 items-center gap-2 rounded-lg border border-field px-4 hover:bg-hover">
              <Maximize2 size={16} aria-hidden />Full screen
            </button>
          </div>
          <div>
            <h2 className="mb-2 text-sm font-medium text-dim">Jump to</h2>
            <ul className="space-y-1">
              {DEMO_MOMENTS.map((m) => (
                <li key={m.at}><button onClick={() => jump(m.at)} className="w-full rounded-lg px-3 py-2 text-left hover:bg-hover">
                  <span className="block text-sm font-medium">{m.label} <span className="font-normal tabular-nums text-faint">· {Math.floor(m.at / 60)}:{String(m.at % 60).padStart(2, '0')}</span></span>
                  <span className="block text-xs text-dim">{m.note}</span>
                </button></li>
              ))}
            </ul>
          </div>
        </section>
        <section aria-label="Demo lyrics" data-theme="dark" className="ly-immersive relative h-[28rem] min-h-0 overflow-hidden rounded-2xl border border-line bg-bg text-ink">
          {mine
            ? <div className="h-full px-4 pt-3"><LyricsContent track={DEMO_TRACK} flush /></div>
            : <div className="grid h-full place-items-center p-6 text-center"><div><p className="font-display text-lg font-semibold">Press play to start</p><p className="mt-1 text-sm text-dim">The lyrics will follow the music here.</p></div></div>}
        </section>
      </div>
    </div>
  );
}
