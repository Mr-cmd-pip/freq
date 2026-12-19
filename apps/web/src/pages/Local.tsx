import { useRef, useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { TrackList } from '../components/TrackList';
import { useLocal } from '../local/store';
import { ACCEPT } from '../local/names';

export default function LocalPage() {
  const { tracks, lyrics, notices, add, remove, dismiss } = useLocal();
  const input = useRef<HTMLInputElement>(null), [over, setOver] = useState(false), [busy, setBusy] = useState(false);
  const take = async (list: FileList | null) => { if (!list?.length) return; setBusy(true); try { await add([...list]); } finally { setBusy(false); } };
  return (
    <div className="max-w-3xl">
      <PageHeader title="Local files" subtitle={<>Play audio from your device with your own <code className="font-mono text-sm">.lrc</code> or <code className="font-mono text-sm">.ttml</code> lyrics. Files stay on this device and are never uploaded. Browsers can’t keep your files between visits, so add them again next time; titles, artists and cover art are read from the files, and lyrics you attached are remembered for the same file.</>} />
      <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files); }}
        className={`mb-6 rounded-xl border border-dashed p-8 text-center ${over ? 'border-accent bg-accent/10' : 'border-line bg-surface'}`}>
        <p className="mb-3 text-dim">Drop audio files here, with lyric files named the same (<span className="font-mono text-sm">Song.mp3</span> + <span className="font-mono text-sm">Song.lrc</span>)</p>
        <button onClick={() => input.current?.click()} disabled={busy} className="rounded-full bg-accent px-5 py-2 font-semibold text-on-accent disabled:opacity-60">{busy ? 'Reading files…' : 'Choose files'}</button>
        <input ref={input} type="file" multiple accept={ACCEPT} tabIndex={-1} aria-label="Choose audio and lyrics files" className="sr-only" onChange={(e) => { void take(e.target.files); e.target.value = ''; }} />
      </div>
      {!!notices.length && (
        <div role="status" className="mb-6 rounded-lg border border-line bg-surface p-3 text-sm">
          <ul className="space-y-1">{notices.map((n, i) => <li key={i}>{n}</li>)}</ul>
          <button onClick={dismiss} className="mt-2 text-dim underline hover:text-ink">Dismiss</button>
        </div>
      )}
      {tracks.length ? (
        <section aria-label="Your local tracks">
          <TrackList tracks={tracks} />
          <ul className="mt-3 flex flex-wrap gap-2 text-xs text-dim">{tracks.map((t) => (
            <li key={t.id} className="flex items-center gap-2 rounded-full border border-line px-3 py-1"><span>{t.title}: {lyrics[t.id] ? 'lyrics attached' : 'no lyrics yet'}</span>
              <button onClick={() => remove(t.id)} aria-label={`Remove ${t.title}`} className="hover:text-ink">✕</button></li>))}</ul>
        </section>
      ) : <p className="text-dim">No local tracks yet.</p>}
    </div>
  );
}
