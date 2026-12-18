import type { ProviderError, Track } from '@freq/shared';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { TrackList } from '../components/TrackList';
import { PageHeader } from '../components/PageHeader';
import { ErrorBanner } from '../components/ui';
import { Link } from 'react-router-dom';
import { useAsync } from '../hooks';

type Quality = 'all' | 'playable' | 'full';

export default function Search() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const [text, setText] = useState(q);
  const [sources, setSources] = useState<string[]>([]);
  const [quality, setQuality] = useState<Quality>('all');
  const [res, setRes] = useState<{ key: string; items: Track[]; errors: ProviderError[]; error?: string }>({ key: '', items: [], errors: [] });
  const providersRes = useAsync(api.providers, 'providers'), providers = providersRes.data?.providers ?? [], noSources = !!providersRes.data && !providers.length;

  // Instant search: debounce keystrokes, cancel the in-flight request when a newer one starts.
  useEffect(() => {
    const id = setTimeout(() => setParams(text ? { q: text } : {}, { replace: true }), 250);
    return () => clearTimeout(id);
  }, [text, setParams]);
  const key = `${q}|${sources.join(',')}`;
  useEffect(() => {
    if (!q) return;
    const ctl = new AbortController();
    api.search(q, { providers: sources }, ctl.signal).then(
      (r) => setRes({ key, items: r.items, errors: r.errors }),
      (e: Error) => e.name !== 'AbortError' && setRes({ key, items: [], errors: [], error: e.message }));
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const state = q ? { ...res, loading: res.key !== key } : { items: [] as Track[], errors: [] as ProviderError[], error: undefined, loading: false };

  const shown = useMemo(() => state.items.filter((t) => quality === 'all' || (quality === 'playable' ? t.playback.kind !== 'none' : t.playback.kind === 'full' || t.playback.kind === 'spotify')), [state.items, quality]);
  const chip = (on: boolean) => `rounded-full border px-3 py-1 text-sm ${on ? 'border-accent bg-accent/15 text-accent-ink' : 'border-field text-dim hover:text-ink'}`;
  return (
    <div>
      <PageHeader eyebrow="Catalog" title="Search" />
      <input id="global-search" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Songs or artists" aria-label="Search songs or artists" autoFocus
        className="mb-3 w-full max-w-xl rounded-xl border border-line bg-surface px-4 py-3 outline-none focus:border-accent" />
      <div className="mb-5 flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
        {(['all', 'playable', 'full'] as const).map((k) => <button key={k} aria-pressed={quality === k} onClick={() => setQuality(k)} className={chip(quality === k)}>{{ all: 'All', playable: 'Playable', full: 'Full-length' }[k]}</button>)}
        <span className="mx-2 h-4 w-px bg-line" aria-hidden />
        {providers.map((p) => { const on = sources.includes(p.provider); return <button key={p.provider} aria-pressed={on} onClick={() => setSources((s) => (on ? s.filter((x) => x !== p.provider) : [...s, p.provider]))} className={chip(on)}>{p.label}</button>; })}
      </div>
      {noSources && <p role="status" className="mb-4 rounded-lg border border-dashed border-line px-4 py-3 text-sm text-dim">No music sources are connected right now. <Link className="text-accent-ink underline" to="/login">Sign in with Spotify</Link> to search its catalog, or <Link className="text-accent-ink underline" to="/local">play your own files</Link>.</p>}
      <ErrorBanner message={state.error} errors={state.errors} />
      {state.loading && <p role="status" className="text-dim">Searching…</p>}
      {!state.loading && q && !state.error && !noSources && <p className="mb-2 text-sm text-dim" role="status">{shown.length} result{shown.length === 1 ? '' : 's'}</p>}
      <TrackList tracks={shown} />
    </div>
  );
}
