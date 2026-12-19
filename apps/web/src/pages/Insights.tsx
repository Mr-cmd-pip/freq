import { buckets, RANGES, RULES, rangeStart, summarize, toCsv, type RangeId } from '@freq/shared';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { Spinner } from '../components/ui';
import { peek } from '../insights/recorder';
import { isEnabled, useInsights } from '../insights/store';
import { download } from '../guest/transfer';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const hrs = (ms: number) => (ms >= 3_600_000 ? `${(ms / 3_600_000).toFixed(ms >= 36_000_000 ? 0 : 1)} h` : `${Math.max(ms > 0 ? 1 : 0, Math.round(ms / 60_000))} min`);
const btn = 'inline-flex h-9 items-center rounded-lg border border-field px-3 text-sm hover:bg-hover disabled:opacity-40';
const H = ({ children }: { children: React.ReactNode }) => <h2 className="mb-3 mt-12 text-xl font-semibold">{children}</h2>;

/** Horizontal bars: rank, label, value. The numbers are always printed, so the bars are never the only carrier of meaning. */
function Ranking({ rows, label, unit }: { rows: Array<{ key: string; name: string; sub?: string; plays: number; ms: number }>; label: string; unit: 'plays' | 'time' }) {
  const max = Math.max(1, ...rows.map((r) => (unit === 'plays' ? r.plays : r.ms)));
  return (
    <ol aria-label={label} className="space-y-1.5">
      {rows.map((r, i) => (
        <li key={r.key} className="grid grid-cols-[1.5rem_1fr_auto] items-baseline gap-x-3 text-sm">
          <span className="text-right font-mono text-dim tabular-nums">{i + 1}</span>
          <span className="min-w-0"><span className="block truncate">{r.name}{r.sub && <span className="text-dim"> · {r.sub}</span>}</span>
            <span aria-hidden className="mt-1 block h-1 rounded-full bg-raised"><span className="block h-1 rounded-full bg-accent" style={{ width: `${((unit === 'plays' ? r.plays : r.ms) / max) * 100}%` }} /></span></span>
          <span className="font-mono text-dim tabular-nums">{r.plays} {r.plays === 1 ? 'play' : 'plays'} · {hrs(r.ms)}</span>
        </li>
      ))}
    </ol>
  );
}

function Columns({ values, labels, label, fmt }: { values: number[]; labels: string[]; label: string; fmt: (v: number) => string }) {
  const max = Math.max(1, ...values);
  return (
    <figure aria-label={label}>
      <div className="flex h-28 items-end gap-[3px]" role="img" aria-label={`${label}: ${values.map((v, i) => `${labels[i]} ${fmt(v)}`).join(', ')}`}>
        {values.map((v, i) => <div key={i} title={`${labels[i]}: ${fmt(v)}`} className={`min-w-0 flex-1 rounded-t ${v === max && v > 0 ? 'bg-accent' : 'bg-field'}`} style={{ height: `${Math.max(v > 0 ? 3 : 0, (v / max) * 100)}%` }} />)}
      </div>
      <div aria-hidden className="mt-1 flex gap-[3px] font-mono text-[11px] text-dim">{values.map((_, i) => <span key={i} className="min-w-0 flex-1 text-center">{labels[i]}</span>)}</div>
    </figure>
  );
}

const Thin = ({ need }: { need: number }) => <p className="rounded-lg border border-dashed border-line px-4 py-6 text-sm text-dim">Not enough listening yet to say anything true here. {need} more completed play{need === 1 ? '' : 's'} in this range and this section fills in.</p>;

export default function Insights() {
  const { events: stored, loaded, error, enabled, load, setEnabled, clear } = useInsights();
  const [range, setRange] = useState<RangeId>('30d'), [msg, setMsg] = useState<string | null>(null), [now] = useState(() => Date.now()), [live] = useState(() => (isEnabled() ? peek() : null));
  const events = useMemo(() => (live ? [...stored, live] : stored), [stored, live]);
  useEffect(() => { void load(); }, [load]);
  const s = useMemo(() => summarize(events, rangeStart(range, now), now + 1), [events, range, now]);
  const weeks = useMemo(() => buckets(events, 'week', now, 8), [events, now]), months = useMemo(() => buckets(events, 'month', now, 6), [events, now]);
  if (!loaded) return <Spinner />;
  const rangeLabel = RANGES.find(([r]) => r === range)![1].toLowerCase();
  const since = events.length ? new Date(Math.min(...events.map((e) => e.t))).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }) : null;

  return (
    <div className="max-w-4xl">
      <PageHeader eyebrow="Freq Insights" title="Your listening" subtitle={since ? `Counted on this device since ${since}. It stays here: it isn’t uploaded and isn’t tied to an account.` : 'What you play on this device, counted here and nowhere else.'} />
      {error && <p role="alert" className="mb-4 text-sm text-red-300">{error}</p>}

      <div role="group" aria-label="Time range" className="mb-8 flex flex-wrap gap-2">
        {RANGES.map(([id, label]) => <button key={id} aria-pressed={range === id} onClick={() => setRange(id)} className={`h-9 rounded-lg border px-3 text-sm ${range === id ? 'border-accent bg-raised text-ink' : 'border-field text-dim hover:text-ink'}`}>{label}</button>)}
      </div>

      {!s.plays ? (
        <div className="rounded-xl border border-line bg-surface p-6" data-testid="insights-empty">
          <p className="font-medium">{events.length ? `Nothing counted ${rangeLabel}.` : 'No listening counted yet.'}</p>
          <p className="mt-2 max-w-xl text-sm text-dim">{events.length ? 'Pick a longer range, or play something.' : 'Play a few tracks and they’ll appear here. A play counts after 30 seconds (or half of a short track). Skips under 5 seconds are ignored.'} <Link to="/search" className="text-accent-ink underline">Find something to play</Link></p>
        </div>
      ) : <>
        <dl className="grid grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-4" data-testid="insights-totals">
          {([['Listening time', hrs(s.ms)], ['Tracks played', String(s.plays)], ['Different tracks', String(s.distinctTracks)], ['Skipped', String(s.skips)]] as const).map(([k, v]) => (
            <div key={k}><dt className="text-sm text-dim">{k}</dt><dd className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{v}</dd></div>
          ))}
        </dl>

        <H>Favorite artists</H>
        {s.enough ? <Ranking label="Favorite artists" unit="plays" rows={s.artists.slice(0, 8).map((a) => ({ key: a.name, name: a.name, plays: a.plays, ms: a.ms }))} /> : <Thin need={s.playsNeeded} />}
        <div className="grid gap-x-12 md:grid-cols-2">
          <div><H>Most-played tracks</H>{s.enough ? <Ranking label="Most-played tracks" unit="plays" rows={s.tracks.slice(0, 8).map((t) => ({ key: t.id, name: t.name, sub: t.artist, plays: t.plays, ms: t.ms }))} /> : <Thin need={s.playsNeeded} />}</div>
          <div><H>Most-played albums</H>{s.enough ? (s.albums.length ? <Ranking label="Most-played albums" unit="plays" rows={s.albums.slice(0, 8).map((a) => ({ key: a.name + a.artist, name: a.name, sub: a.artist, plays: a.plays, ms: a.ms }))} /> : <p className="text-sm text-dim">The tracks you played here don’t carry album information.</p>) : <Thin need={s.playsNeeded} />}</div>
        </div>

        <H>When you listen</H>
        {s.enough ? <div className="grid gap-8 md:grid-cols-2">
          <div><p className="mb-2 text-sm text-dim">By hour of day (local time)</p><Columns label="Listening by hour" values={s.hours} labels={s.hours.map((_, h) => String(h))} fmt={hrs} /></div>
          <div><p className="mb-2 text-sm text-dim">By day of week</p><Columns label="Listening by weekday" values={[1, 2, 3, 4, 5, 6, 0].map((d) => s.weekdays[d]!)} labels={[1, 2, 3, 4, 5, 6, 0].map((d) => DAYS[d]!)} fmt={hrs} /></div>
          {s.days.length > 1 && <div className="md:col-span-2"><p className="mb-2 text-sm text-dim">By day{s.days.length > 60 ? ' (most recent 60 days with listening)' : ''}</p><Columns label="Listening by day" values={s.days.slice(-60).map((d) => d.ms)} labels={s.days.slice(-60).map((d) => d.day.slice(8))} fmt={hrs} /></div>}
        </div> : <Thin need={s.playsNeeded} />}

        <H>Genres</H>
        {s.genres.length && s.enough ? <>
          <Ranking label="Genres" unit="plays" rows={s.genres.map((g) => ({ key: g.name, name: g.name[0]!.toUpperCase() + g.name.slice(1), plays: g.plays, ms: g.ms }))} />
          <p className="mt-2 text-xs text-dim">Based on {s.genrePlays} of {s.plays} plays. The rest came from sources that don’t tag genres, so they’re left out rather than guessed.</p>
        </> : <p className="text-sm text-dim">{s.plays ? 'Genre information is only available for some sources (currently Jamendo), and none of the plays in this range carry it yet.' : ''}</p>}
      </>}

      <H>Weekly and monthly</H>
      <div className="grid gap-x-12 gap-y-8 md:grid-cols-2">
        {([['Last 8 weeks', weeks], ['Last 6 months', months]] as const).map(([cap, rows]) => (
          <table key={cap} className="w-full text-left text-sm">
            <caption className="mb-2 text-left text-sm text-dim">{cap}</caption>
            <thead className="sr-only"><tr><th scope="col">Period</th><th scope="col">Plays</th><th scope="col">Time</th><th scope="col">Top artist</th></tr></thead>
            <tbody className="divide-y divide-line">
              {[...rows].reverse().map((b) => <tr key={b.from} className={b.plays ? '' : 'text-dim'}><th scope="row" className="py-1.5 pr-3 font-normal">{b.label}</th><td className="py-1.5 pr-3 font-mono tabular-nums">{b.plays ? `${b.plays} plays` : '—'}</td><td className="py-1.5 pr-3 font-mono tabular-nums">{b.plays ? hrs(b.ms) : ''}</td><td className="truncate py-1.5 text-dim">{b.topArtist ?? ''}</td></tr>)}
            </tbody>
          </table>
        ))}
      </div>

      <p className="mt-10 text-sm text-dim">Looking for a recap of a month or a year? <Link to="/replay" className="text-accent-ink underline">Open Freq Replay</Link>.</p>

      <H>Rules and your data</H>
      <ul className="max-w-2xl list-disc space-y-1 pl-5 text-sm text-dim">
        <li>A <strong className="font-medium text-ink">play</strong> is at least {RULES.playMs / 1000} seconds of listening, or half of a shorter track. Between {RULES.discardBelowMs / 1000} seconds and that is a <strong className="font-medium text-ink">skip</strong> (counted as a skip, not as listening time). Under {RULES.discardBelowMs / 1000} seconds isn’t recorded.</li>
        <li>Time is what you actually spent playing: pauses and seeking don’t add to it.</li>
        <li>Not recorded at all: Spotify (its terms don’t allow statistics from its content), clips of {RULES.previewMaxMs / 1000} seconds or less, and the Experience demo.</li>
        <li>Stored only in this browser. Signing in doesn’t upload it, and other devices have their own.</li>
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="mr-2 inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />Record my listening on this device</label>
        <button className={btn} disabled={!events.length} onClick={() => download('freq-listening.json', 'application/json', JSON.stringify({ app: 'freq', kind: 'listening-history', exportedAt: new Date().toISOString(), events }, null, 2))}>Export JSON</button>
        <button className={btn} disabled={!events.length} onClick={() => download('freq-listening.csv', 'text/csv', toCsv(events))}>Export CSV</button>
        <button className={btn} disabled={!events.length} onClick={() => { if (confirm('Delete all listening history from this device? This can’t be undone.')) void clear().then(() => setMsg('Your listening history was deleted from this device.')); }}>Clear history</button>
      </div>
      <p role="status" className="mt-2 text-sm">{msg}</p>
    </div>
  );
}
