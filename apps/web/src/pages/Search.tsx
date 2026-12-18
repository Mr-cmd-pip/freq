import { queueClass, type Album, type ArtistCard as ArtistCardT, type ProviderError, type ProviderStatus, type Track } from '@freq/shared';
import { Clock, Play, Search as SearchIcon, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { AlbumCard, ArtistCard } from '../components/cards';
import { EmptyState } from '../components/EmptyState';
import { PageHeader } from '../components/PageHeader';
import { PageSkeleton } from '../components/Skeleton';
import { showAlbum, TrackList } from '../components/TrackList';
import { useArtworkColors } from '../components/ArtBackdrop';
import { Art, ErrorBanner, SpotifyIcon } from '../components/ui';
import { useAsync } from '../hooks';
import { usePlayer } from '../player/store';
import { GENRES, useRecent } from '../search/recent';

type Kind = 'track' | 'album' | 'artist';
type Quality = 'all' | 'playable' | 'full';
type Entry = { key: string; tracks: Track[]; albums: Array<Omit<Album, 'tracks'>>; artists: ArtistCardT[]; errors: ProviderError[]; health?: ProviderStatus[]; error?: string };
const TABS: Array<[Kind, string]> = [['track', 'Songs'], ['album', 'Albums'], ['artist', 'Artists']];

/** The best match, full width: cover-derived wash, the title large, one play affordance. Always dark so its text keeps contrast. */
function TopResult({ track: t, onPlay }: { track: Track; onPlay: () => void }) {
  const [c1, c2] = useArtworkColors(t.artworkUrl, t.id), base = '#101012', off = t.playback.kind === 'none';
  const Wrap = off ? 'div' : 'button';   // a result we cannot play must not look or act playable
  return (
    <Wrap onClick={off ? undefined : onPlay} data-theme="dark" style={{ background: `linear-gradient(110deg, color-mix(in srgb, ${c1} 34%, ${base}), color-mix(in srgb, ${c2} 18%, ${base}) 70%, ${base})` }}
      className="group flex w-full items-center gap-5 rounded-2xl border border-line p-4 text-left text-ink sm:gap-6 sm:p-5">
      <Art url={t.artworkUrl} size={112} className="!rounded-xl shadow-xl shadow-black/40" />
      <span className="min-w-0 flex-1">
        {!off && <span className="sr-only">Play top result: </span>}
        <span title={t.title} className="line-clamp-2 block font-display text-2xl font-semibold tracking-tight sm:text-3xl">{t.title}</span>
        <span className="mt-1 block truncate text-white/70">{t.artists.map((a) => a.name).join(', ')}{showAlbum(t) ? ` · ${t.album!.title}` : ''}</span>
      </span>
      {off ? <span className="shrink-0 rounded border border-white/20 px-2 py-1 text-xs text-white/70">{t.playback.kind === 'none' ? t.playback.reason : ''}</span>
        : <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-full bg-accent text-on-accent transition-transform duration-150 group-hover:scale-105"><Play size={20} fill="currentColor" /></span>}
    </Wrap>
  );
}

export default function Search() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '', kind = (['track', 'album', 'artist'].includes(params.get('type') ?? '') ? params.get('type') : 'track') as Kind;
  const [text, setText] = useState(q);
  const [sources, setSources] = useState<string[]>([]);
  const [quality, setQuality] = useState<Quality>('all');
  const [res, setRes] = useState<Entry>({ key: '', tracks: [], albums: [], artists: [], errors: [] });
  const providersRes = useAsync(api.providers, 'providers'), providers = providersRes.data?.providers ?? [], noSources = !!providersRes.data && !providers.length;
  const recent = useRecent(), input = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null), play = usePlayer((s) => s.playTracks);

  const setQuery = (next: { q?: string; type?: Kind }) => {
    const nq = next.q ?? q, nt = next.type ?? kind;
    setParams({ ...(nq ? { q: nq } : {}), ...(nt !== 'track' ? { type: nt } : {}) }, { replace: true });
  };
  // Instant search: debounce keystrokes; the query lives in the URL so it can be shared and survives reloads.
  useEffect(() => {
    const id = setTimeout(() => { if (text !== q) setQuery({ q: text }); }, 250);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const key = `${kind}|${q}|${sources.join(',')}`;
  useEffect(() => {
    if (!q) return;
    const ctl = new AbortController(), ok = (r: Partial<Entry>) => { setRes({ key, tracks: [], albums: [], artists: [], errors: [], ...r }); if (!r.error && q.length >= 2) useRecent.getState().add(q); };
    const fail = (e: Error) => e.name !== 'AbortError' && setRes({ key, tracks: [], albums: [], artists: [], errors: [], error: e.message });
    if (kind === 'track') api.search(q, { providers: sources }, ctl.signal).then((r) => ok({ tracks: r.items, errors: r.errors, health: r.providers }), fail);
    else if (kind === 'album') api.searchKind(q, 'album', ctl.signal).then((r) => ok({ albums: r.items, errors: r.errors }), fail);
    else api.searchKind(q, 'artist', ctl.signal).then((r) => ok({ artists: r.items, errors: r.errors }), fail);
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const loading = !!q && res.key !== key, st = q && !loading ? res : { ...res, tracks: [], albums: [], artists: [], errors: [], error: undefined };

  const shown = useMemo(() => st.tracks.filter((t) => quality === 'all' || (quality === 'playable' ? t.playback.kind !== 'none' : t.playback.kind === 'full' || t.playback.kind === 'spotify')), [st.tracks, quality]);
  const count = kind === 'track' ? shown.length : kind === 'album' ? st.albums.length : st.artists.length;
  // Spotify results are a separate list (never interleaved with, or queued together with, other sources); the top result comes from the main list when it has any.
  const isSp = (t: Track) => queueClass(t.provider) === 'spotify', mainList = shown.filter((t) => !isSp(t)), spList = shown.filter(isSp), topPool = mainList.length ? mainList : spList;
  const top = kind === 'track' ? topPool.find((t) => t.playback.kind !== 'none') ?? topPool[0] : undefined;

  // Keyboard: ArrowDown from the field enters the results; Up/Down move between rows; Up from the first row returns to the field.
  const rows = () => [...(box.current?.querySelectorAll<HTMLElement>('[data-row-play]') ?? [])];
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const r = rows(), i = r.indexOf(document.activeElement as HTMLElement);
    if (e.target === input.current) { if (e.key === 'ArrowDown' && r[0]) { e.preventDefault(); r[0].focus(); } return; }
    if (i < 0) return;
    e.preventDefault();
    if (e.key === 'ArrowDown') r[Math.min(i + 1, r.length - 1)]!.focus(); else if (i === 0) input.current?.focus(); else r[i - 1]!.focus();
  };

  const chip = (on: boolean) => `rounded-md border px-3 py-1 text-sm ${on ? 'border-accent bg-accent/15 text-accent-ink' : 'border-field text-dim hover:text-ink'}`;
  return (
    <div onKeyDown={onKey} ref={box}>
      <PageHeader title="Search" />
      <div className="relative mb-4 max-w-xl">
        <SearchIcon aria-hidden size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-dim" />
        <input ref={input} id="global-search" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Songs, albums or artists" aria-label="Search songs, albums or artists" autoFocus
          className="w-full rounded-xl border border-field bg-surface py-3 pl-11 pr-4 outline-none focus:border-accent" />
      </div>
      <div role="tablist" aria-label="Result type" className="mb-3 flex gap-1 border-b border-line">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={kind === k} onClick={() => setQuery({ type: k })} className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${kind === k ? 'border-accent text-ink' : 'border-transparent text-dim hover:text-ink'}`}>{label}</button>
        ))}
      </div>
      <div className="mb-5 flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
        {kind === 'track' && <>
          {(['all', 'playable', 'full'] as const).map((k) => <button key={k} aria-pressed={quality === k} onClick={() => setQuality(k)} className={chip(quality === k)}>{{ all: 'All', playable: 'Playable', full: 'Full-length' }[k]}</button>)}
          <span className="mx-2 h-4 w-px bg-line" aria-hidden />
          {providers.map((p) => { const on = sources.includes(p.provider); return <button key={p.provider} aria-pressed={on} onClick={() => setSources((s) => (on ? s.filter((x) => x !== p.provider) : [...s, p.provider]))} className={chip(on)}>{p.label}{(() => { const h = st.health?.find((x) => x.provider === p.provider); return h && (h.state === 'down' || h.state === 'degraded') ? <><span aria-hidden className={`ml-2 inline-block size-1.5 rounded-full ${h.state === 'down' ? 'bg-red-400' : 'bg-amber-300'}`} /><span className="sr-only"> ({h.state === 'down' ? 'unavailable right now' : 'having trouble'})</span></> : null; })()}</button>; })}
        </>}
        {kind !== 'track' && <p className="text-sm text-dim">Searching {providers.length ? providers.map((p) => p.label).join(', ') : 'no sources'}.</p>}
      </div>
      {noSources && <p role="status" className="mb-4 rounded-lg border border-dashed border-line px-4 py-3 text-sm text-dim">No music sources are connected right now. <Link className="text-accent-ink underline" to="/login">Sign in with Spotify</Link> to search its catalog, or <Link className="text-accent-ink underline" to="/local">play your own files</Link>.</p>}
      <ErrorBanner message={st.error} errors={st.errors} />

      {!q && (
        <div>
          {!!recent.items.length && (
            <section aria-label="Recent searches" className="mb-8">
              <div className="mb-2 flex items-center justify-between"><h2 className="text-xl font-semibold tracking-tight">Recent searches</h2><button onClick={recent.clear} className="text-sm text-dim underline hover:text-ink">Clear history</button></div>
              <ul className="flex flex-wrap gap-2">{recent.items.map((r) => (
                <li key={r} className="flex items-center rounded-md border border-field text-sm">
                  <button onClick={() => { setText(r); setQuery({ q: r }); }} className="flex items-center gap-2 py-1 pl-3 pr-2 hover:text-accent-ink"><Clock size={14} aria-hidden className="text-dim" />{r}</button>
                  <button onClick={() => recent.remove(r)} aria-label={`Remove ${r} from recent searches`} className="grid size-7 place-items-center text-dim hover:text-ink"><X size={14} aria-hidden /></button>
                </li>))}</ul>
            </section>
          )}
          <section aria-label="Browse genres"><h2 className="mb-2 text-xl font-semibold tracking-tight">Browse genres</h2>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">{GENRES.map(([label, gq, hue]) => (
              <li key={gq}><button onClick={() => { setText(gq); setQuery({ q: gq }); }} className="flex h-14 w-full items-center gap-3 rounded-lg border border-line bg-surface px-4 text-left text-sm font-medium hover:bg-raised"><span aria-hidden className="size-2.5 rounded-full" style={{ background: `hsl(${hue} 70% 62%)` }} />{label}</button></li>))}</ul>
          </section>
        </div>
      )}
      {loading && <PageSkeleton label="Searching" rows={6} />}
      {!loading && q && !st.error && !noSources && <p className="mb-3 text-sm text-dim" role="status">{count} result{count === 1 ? '' : 's'}</p>}
      {!loading && q && !st.error && !noSources && count === 0 && (
        <EmptyState icon={SearchIcon} title={`Nothing found for “${q}”`} action={<button onClick={() => { setText(''); setQuery({ q: '' }); input.current?.focus(); }} className="rounded-lg border border-field px-4 py-2 hover:bg-raised">Clear search</button>}>
          Check the spelling, try a shorter or more general search, or switch to another result type.
        </EmptyState>
      )}
      {!loading && top && (
        <section aria-label="Top result" className="mb-6">
          <h2 className="mb-2 text-xl font-semibold tracking-tight">Top result</h2>
          <TopResult track={top} onPlay={() => play(topPool, topPool.indexOf(top))} />
        </section>
      )}
      {!loading && kind === 'track' && mainList.length > 0 && <TrackList tracks={mainList} />}
      {!loading && kind === 'track' && spList.length > 0 && (
        <section aria-label="Spotify results" className={mainList.length ? 'mt-8 border-t border-line pt-4' : ''}>
          <h2 className="mb-1 flex items-center gap-2 text-sm font-medium text-dim"><SpotifyIcon size={21} decorative />On Spotify <span className="font-normal">· plays separately, with your Premium account</span></h2>
          <TrackList tracks={spList} />
        </section>
      )}
      {!loading && kind === 'album' && !!st.albums.length && <div className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-4">{st.albums.map((a) => <AlbumCard key={a.id} a={a} className="w-full" />)}</div>}
      {!loading && kind === 'artist' && !!st.artists.length && <div className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-4">{st.artists.map((a) => <ArtistCard key={a.id} a={a} className="w-full" />)}</div>}
    </div>
  );
}
