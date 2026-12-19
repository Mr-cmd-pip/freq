import { buildReplay, chaptersOf, periodFor, periodsWithListening, sampleEvents, type ChapterId, type Replay as R, type ReplayKind } from '@freq/shared';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { Spinner } from '../components/ui';
import { useInsights } from '../insights/store';
import { defaultShare, drawCard, SIZES, type ShareOpts } from '../replay/card';
import { DISPLAY, SCOPE } from '../replay/identity';

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const Big = ({ children }: { children: React.ReactNode }) => <p className="font-display text-7xl font-bold tracking-tight tabular-nums sm:text-8xl" style={{ color: SCOPE.text }}>{children}</p>;
const Kick = ({ children }: { children: React.ReactNode }) => <p className="mb-4 font-mono text-sm tracking-wide" style={{ color: SCOPE.phosphor }}>{children}</p>;
const Sub = ({ children }: { children: React.ReactNode }) => <p className="mt-4 max-w-md text-lg" style={{ color: SCOPE.dim }}>{children}</p>;

function Ribbon({ hours }: { hours: number[] }) {
  const max = Math.max(1, ...hours);
  return <div role="img" aria-label="Your listening by hour of day" className="mt-8 flex h-24 items-end gap-1">{hours.map((v, i) => <div key={i} className="flex-1 rounded-sm" style={{ height: `${Math.max(4, (v / max) * 100)}%`, background: SCOPE.phosphor, opacity: v ? 1 : 0.2 }} />)}</div>;
}
const Rank = ({ rows }: { rows: Array<{ name: string; sub?: string; plays: number }> }) => (
  <ol className="mt-2 space-y-3">{rows.map((r, i) => <li key={r.name + i} className="flex items-baseline gap-4"><span className="w-6 font-mono" style={{ color: SCOPE.dim }}>{i + 1}</span><span className="min-w-0 flex-1 truncate text-2xl font-semibold sm:text-3xl">{r.name}{r.sub && <span className="ml-2 text-base font-normal" style={{ color: SCOPE.dim }}>{r.sub}</span>}</span><span className="font-mono text-sm" style={{ color: SCOPE.dim }}>{r.plays} plays</span></li>)}</ol>
);

function Chapter({ id, r }: { id: ChapterId; r: R }) {
  const what = r.period.kind === 'year' ? 'year' : 'month';
  switch (id) {
    case 'intro': return <><Kick>FREQ REPLAY</Kick><Big>{r.period.label}</Big><Sub>Your {what} in sound, counted from what you actually played on this device.</Sub></>;
    case 'minutes': return <><Kick>LISTENING TIME</Kick><Big>{r.minutes.toLocaleString()}</Big><Sub>minutes across {r.plays} plays on {r.activeDays} {r.activeDays === 1 ? 'day' : 'days'}, {r.distinctTracks} different tracks.</Sub><Ribbon hours={r.hours} /></>;
    case 'artists': return <><Kick>TOP ARTISTS</Kick><p className="text-4xl font-bold sm:text-5xl">{r.artists[0]!.name}</p><Sub>was your most played, with {r.artists[0]!.plays} plays.</Sub><Rank rows={r.artists.slice(0, 5)} /></>;
    case 'tracks': return <><Kick>TOP TRACKS</Kick><Rank rows={r.tracks.slice(0, 5).map((t) => ({ name: t.name, sub: t.artist, plays: t.plays }))} /></>;
    case 'genres': return <><Kick>GENRES</Kick><Rank rows={r.genres.map((g) => ({ name: cap(g.name), plays: g.plays }))} /><Sub>From {r.genrePlays} of {r.plays} plays. Sources without genre tags are left out, not guessed.</Sub></>;
    case 'habits': return <><Kick>HABITS</Kick><p className="text-4xl font-bold sm:text-5xl">{r.band.title}</p><Sub>{Math.round(r.band.share * 100)}% of your listening time fell in the {r.band.band}.{r.busiestWeekday ? ` ${r.busiestWeekday.name} was your busiest day of the week.` : ''}{r.longestStreak >= 2 ? ` Longest run: ${r.longestStreak} days.` : ''} You played {Math.round(r.finishedShare * 100)}% of tracks to the end.</Sub><Ribbon hours={r.hours} /></>;
    case 'milestones': return <><Kick>MILESTONES</Kick><ul className="space-y-4">{r.milestones.map((m) => <li key={m.id} className="text-2xl font-semibold sm:text-3xl">{m.text}</li>)}</ul></>;
    case 'outro': return <><Kick>THAT’S THE {what.toUpperCase()}</Kick><p className="text-4xl font-bold sm:text-5xl">See you next {what}.</p><Sub>Use Share image below to make a card, and choose exactly what is on it.</Sub></>;
  }
}

function SharePanel({ r, sample }: { r: R; sample: boolean }) {
  const [o, setO] = useState<ShareOpts>({ ...defaultShare, sample }), cv = useRef<HTMLCanvasElement>(null), [w, h] = SIZES[o.format];
  const opts = { ...o, sample };
  useEffect(() => {
    let live = true;
    void Promise.all([document.fonts.load('700 100px "Geist Variable"'), document.fonts.load('400 30px "Geist Variable"')]).catch(() => {}).then(() => { const c = cv.current?.getContext('2d'); if (live && c) drawCard(c, r, opts, w, h); });
    return () => { live = false; };
  }, [r, o, sample, w, h]);   // eslint-disable-line react-hooks/exhaustive-deps
  const tog = (k: keyof ShareOpts, label: string) => <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!o[k]} onChange={(e) => setO({ ...o, [k]: e.target.checked })} />{label}</label>;
  return (
    <section aria-label="Share image" className="mt-10 grid gap-6 md:grid-cols-[1fr_16rem]">
      <div>
        <h2 className="text-xl font-semibold">Share image</h2>
        <p className="mt-1 max-w-md text-sm text-dim">The picture is made in your browser and saved to your device; nothing is uploaded. It shows only what is ticked, never your name or account.{sample ? ' Sample data is stamped on it.' : ''}</p>
        <fieldset className="mt-4 grid gap-2"><legend className="mb-1 text-sm text-dim">Include</legend>
          {tog('minutes', 'Listening minutes and plays')}{tog('artists', 'Top artists')}{tog('tracks', 'Top tracks')}{tog('genres', 'Genres (when available)')}{tog('habits', 'Listening habit')}{tog('milestones', 'First milestone')}
          {tog('includeLocal', 'Include names from my own local files')}
        </fieldset>
        <div role="radiogroup" aria-label="Image shape" className="mt-4 flex gap-2">
          {(['story', 'square'] as const).map((f) => <button key={f} role="radio" aria-checked={o.format === f} onClick={() => setO({ ...o, format: f })} className={`h-9 rounded-lg border px-3 text-sm ${o.format === f ? 'border-accent bg-raised' : 'border-field text-dim'}`}>{f === 'story' ? 'Story 9:16' : 'Square 1:1'}</button>)}
        </div>
        <button className="mt-4 h-10 rounded-lg bg-accent px-4 font-semibold text-on-accent" onClick={() => cv.current?.toBlob((b) => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `freq-replay-${r.period.key}${sample ? '-sample' : ''}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); })}>Download PNG</button>
      </div>
      <canvas ref={cv} width={w} height={h} aria-label="Preview of the share image" role="img" className="w-full max-w-64 rounded-lg border border-line" data-testid="share-preview" />
    </section>
  );
}

export default function Replay() {
  const { events, loaded, load } = useInsights();
  const [kind, setKind] = useState<ReplayKind>('month'), [pick, setPick] = useState<string | null>(null), [demo, setDemo] = useState(false), [step, setStep] = useState(0), [now] = useState(() => Date.now());
  const reduce = useReducedMotion();
  useEffect(() => { void load(); }, [load]);
  const source = useMemo(() => (demo ? sampleEvents(now) : events), [demo, events, now]);
  const periods = useMemo(() => { const p = periodsWithListening(source, kind); return p.length ? p : [periodFor(kind, now)]; }, [source, kind, now]);
  const period = periods.find((p) => p.key === pick) ?? periods[0]!;
  const result = useMemo(() => buildReplay(source, period), [source, period]);
  const chapters = result.ok ? chaptersOf(result.replay) : [];
  const s = Math.min(step, Math.max(0, chapters.length - 1));
  useEffect(() => {
    const k = (e: KeyboardEvent) => { const t = e.target as HTMLElement; if (t.closest('input,select,textarea')) return; if (e.key === 'ArrowRight') setStep((x) => Math.min(x + 1, chapters.length - 1)); if (e.key === 'ArrowLeft') setStep((x) => Math.max(0, x - 1)); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [chapters.length]);
  if (!loaded) return <Spinner />;

  return (
    <div className="max-w-3xl">
      <PageHeader eyebrow="Freq Replay" title="Your month and year in sound" subtitle="A recap built only from listening counted on this device. Nothing is estimated or filled in." />
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Recap length" className="flex rounded-lg border border-field p-0.5">
          {(['month', 'year'] as const).map((k) => <button key={k} aria-pressed={kind === k} onClick={() => { setKind(k); setPick(null); setStep(0); }} className={`h-8 rounded-md px-3 text-sm ${kind === k ? 'bg-raised text-ink' : 'text-dim'}`}>{cap(k)}</button>)}
        </div>
        <label className="flex items-center gap-2 text-sm text-dim">Period
          <select value={period.key} onChange={(e) => { setPick(e.target.value); setStep(0); }} className="h-9 rounded-lg border border-field bg-bg px-2 text-ink">{periods.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</select></label>
        <label className="ml-auto flex items-center gap-2 text-sm"><input type="checkbox" checked={demo} onChange={(e) => { setDemo(e.target.checked); setPick(null); setStep(0); }} />Preview with sample data</label>
      </div>

      {!result.ok ? (
        <div className="rounded-xl border border-line bg-surface p-6" data-testid="replay-thin">
          <p className="font-medium">Not enough listening in {period.label} for a recap.</p>
          <p className="mt-2 max-w-xl text-sm text-dim">{result.plays} counted play{result.plays === 1 ? '' : 's'} so far; Replay needs {result.needed}. Nothing is made up to fill the gap. Keep listening, pick another period, or <button className="text-accent-ink underline" onClick={() => setDemo(true)}>preview with clearly-labelled sample data</button>. Listening is counted under <Link to="/insights" className="text-accent-ink underline">Insights</Link>.</p>
        </div>
      ) : <>
        {demo && <p role="note" className="mb-3 inline-block rounded px-2 py-1 font-mono text-xs font-bold" style={{ background: SCOPE.phosphor, color: SCOPE.ink }}>SAMPLE DATA, NOT YOUR LISTENING</p>}
        <div role="region" aria-roledescription="carousel" aria-label={`Replay ${result.replay.period.label}`} className="relative overflow-hidden rounded-2xl p-8 sm:p-12" style={{ background: SCOPE.ink, border: `1px solid ${SCOPE.line}`, minHeight: '26rem', fontFamily: DISPLAY, color: SCOPE.text, backgroundImage: `linear-gradient(${SCOPE.line} 1px, transparent 1px), linear-gradient(90deg, ${SCOPE.line} 1px, transparent 1px)`, backgroundSize: '48px 48px' }}>
          <AnimatePresence mode="wait">
            <motion.div key={chapters[s]} aria-live="polite" data-testid="replay-chapter" data-chapter={chapters[s]} initial={reduce ? false : { opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={reduce ? { opacity: 0 } : { opacity: 0, y: -16 }} transition={{ duration: reduce ? 0 : 0.35 }}>
              <Chapter id={chapters[s]!} r={result.replay} />
            </motion.div>
          </AnimatePresence>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <button aria-label="Previous chapter" disabled={s === 0} onClick={() => setStep(s - 1)} className="grid size-10 place-items-center rounded-full border border-field disabled:opacity-30"><ChevronLeft size={18} aria-hidden /></button>
          <ol aria-label="Chapters" className="flex flex-1 gap-1.5">{chapters.map((c, i) => <li key={c} className="flex-1"><button aria-label={`Chapter ${i + 1}: ${cap(c)}`} aria-current={i === s} onClick={() => setStep(i)} className="h-2 w-full rounded-full" style={{ background: i <= s ? SCOPE.phosphor : 'var(--color-field)' }}></button></li>)}</ol>
          <button aria-label="Next chapter" disabled={s === chapters.length - 1} onClick={() => setStep(s + 1)} className="grid size-10 place-items-center rounded-full border border-field disabled:opacity-30"><ChevronRight size={18} aria-hidden /></button>
        </div>
        <SharePanel r={result.replay} sample={demo} />
      </>}
    </div>
  );
}
