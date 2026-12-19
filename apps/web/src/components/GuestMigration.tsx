import { useEffect, useMemo, useRef, useState } from 'react';
import { isEmpty } from '../guest/store';
import { migrate, planMigration } from '../guest/transfer';
import { clearAll } from '../guest/store';
import { useLibrary } from '../library';
import { useSession } from '../session';

/**
 * After signing in, offers to move what was kept on this device into the account. The person reviews every item first;
 * items the account already has are flagged and unticked; nothing is moved or deleted until they press a button.
 */
export function GuestMigration() {
  const user = useSession((s) => s.user), loaded = useLibrary((s) => s.loaded), lib = useLibrary();
  const [dismissed, setDismissed] = useState(false), [busy, setBusy] = useState(false), [result, setResult] = useState<string | null>(null);
  const plan = useMemo(() => (user && loaded ? planMigration({ likeIds: lib.likeIds, albumIds: lib.albumIds, playlistNames: lib.playlists.map((p) => p.name) }) : null), [user, loaded, lib.likeIds, lib.albumIds, lib.playlists]);
  const [flipped, setFlipped] = useState<Set<string>>(new Set()), first = useRef<HTMLButtonElement>(null);
  const keyOf = { like: (id: string) => `l:${id}`, album: (id: string) => `a:${id}`, pl: (id: number) => `p:${id}` };
  // default selection = everything the account doesn't already have; `flipped` holds the person's changes to that default
  const defaults = useMemo(() => new Set(plan ? [...plan.likes.filter((x) => !x.dup).map((x) => keyOf.like(x.track.id)), ...plan.albums.filter((x) => !x.dup).map((x) => keyOf.album(x.id)), ...plan.playlists.map((x) => keyOf.pl(x.id))] : []), [plan]);   // eslint-disable-line react-hooks/exhaustive-deps
  const pick = useMemo(() => { const s = new Set(defaults); flipped.forEach((k) => (s.has(k) ? s.delete(k) : s.add(k))); return s; }, [defaults, flipped]);
  useEffect(() => { if (plan && !dismissed) first.current?.focus(); }, [!!plan, dismissed]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!user || !plan || dismissed || (isEmpty() && !result)) return null;
  const toggle = (k: string) => setFlipped((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const row = (k: string, label: string, dup: boolean, note?: string) => (
    <li key={k}><label className="flex items-center gap-2 py-0.5 text-sm"><input type="checkbox" checked={pick.has(k)} onChange={() => toggle(k)} /><span className="min-w-0 truncate">{label}</span>{note && <span className="shrink-0 text-xs text-dim">{note}</span>}{dup && <span className="shrink-0 rounded border border-line px-1 text-xs text-dim">already in your account</span>}</label></li>
  );
  const go = async () => {
    setBusy(true);
    const r = await migrate({ likes: [...pick].filter((k) => k.startsWith('l:')).map((k) => k.slice(2)), albums: [...pick].filter((k) => k.startsWith('a:')).map((k) => k.slice(2)), playlists: [...pick].filter((k) => k.startsWith('p:')).map((k) => Number(k.slice(2))) });
    await useLibrary.getState().load();
    setBusy(false); setFlipped(new Set()); setResult(`Moved ${r.moved} item${r.moved === 1 ? '' : 's'} to your account.${r.failed.length ? ` ${r.failed.length} couldn’t be moved and stay on this device: ${r.failed.slice(0, 3).join(', ')}.` : ''}`);
  };
  return (
    <div role="dialog" aria-modal="true" aria-label="Move your on-device library to your account" className="fixed inset-0 z-[60] grid place-items-center bg-scrim p-4" onKeyDown={(e) => e.key === 'Escape' && setDismissed(true)}>
      <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl border border-line bg-surface p-5">
        {result ? <><h2 className="font-semibold">Done</h2><p role="status" className="mt-2 text-sm">{result}</p><button ref={first} className="mt-4 w-full rounded-lg bg-raised py-2" onClick={() => setDismissed(true)}>Close</button></> : <>
          <h2 className="font-semibold">Bring your on-device library into your account?</h2>
          <p className="mt-1 text-sm text-dim">Before you signed in you kept these on this device. Choose what to copy to your account; copied items are then removed from this device. Recently played isn’t moved.</p>
          {!!plan.likes.length && <><h3 className="mt-3 text-sm font-medium">Liked songs ({plan.likes.length})</h3><ul className="max-h-40 overflow-y-auto">{plan.likes.map((x) => row(keyOf.like(x.track.id), `${x.track.title} · ${x.track.artists[0]?.name ?? ''}`, x.dup))}</ul></>}
          {!!plan.albums.length && <><h3 className="mt-3 text-sm font-medium">Saved albums ({plan.albums.length})</h3><ul>{plan.albums.map((x) => row(keyOf.album(x.id), x.title, x.dup))}</ul></>}
          {!!plan.playlists.length && <><h3 className="mt-3 text-sm font-medium">Playlists ({plan.playlists.length})</h3><ul>{plan.playlists.map((x) => row(keyOf.pl(x.id), x.name, false, `${x.count} tracks${x.dup ? ' · a playlist with this name exists, this one is added separately' : ''}`))}</ul></>}
          <div className="mt-4 flex flex-wrap gap-2">
            <button ref={first} disabled={busy || !pick.size} onClick={() => void go()} className="rounded-lg bg-accent px-4 py-2 font-semibold text-on-accent disabled:opacity-40">{busy ? 'Moving…' : `Move ${pick.size} selected`}</button>
            <button disabled={busy} onClick={() => setDismissed(true)} className="rounded-lg border border-field px-4 py-2">Keep on this device for now</button>
            <button disabled={busy} onClick={() => { if (confirm('Delete the on-device copy without moving it?')) { clearAll(); setDismissed(true); } }} className="rounded-lg px-3 py-2 text-sm text-dim underline">Delete device copy</button>
          </div>
        </>}
      </div>
    </div>
  );
}
