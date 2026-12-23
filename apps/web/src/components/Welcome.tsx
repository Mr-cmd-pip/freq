import { X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

const KEY = 'freq.welcomed';
const seen = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return true; } };

/** First visit only: what Freq is, what it isn't, and the two quickest ways in. Dismissal is remembered on this device. */
export function Welcome({ after }: { after?: React.ReactNode }) {
  const [open, setOpen] = useState(() => !seen());
  if (!open) return after;
  const close = () => { try { localStorage.setItem(KEY, '1'); } catch { /* shown again next visit */ } setOpen(false); };
  return (
    <section aria-label="Welcome to Freq" className="relative mb-6 max-w-2xl rounded-xl border border-line bg-surface p-5">
      <button onClick={close} aria-label="Dismiss welcome" className="absolute right-2 top-2 grid size-8 place-items-center rounded-full text-dim hover:bg-raised hover:text-ink"><X size={16} aria-hidden /></button>
      <h2 className="text-lg font-semibold">Welcome to Freq</h2>
      <p className="mt-1 text-sm text-dim">An independent music discovery and lyrics platform: independent music played in full, with lyrics that follow along. It isn’t a replacement for an unrestricted mainstream streaming service, so don’t expect the major-label catalog. Connect Spotify Premium if you want your own Spotify library here.</p>
      <ul className="mt-3 space-y-1 text-sm text-dim"><li>No account needed: liked songs and playlists stay in this browser.</li><li>Nothing is tracked for ads or analytics. <Link to="/privacy" onClick={close} className="text-accent-ink underline">What’s stored</Link></li></ul>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link to="/experience" onClick={close} className="inline-flex h-10 items-center rounded-lg bg-accent px-4 font-semibold text-on-accent">Try the lyrics demo</Link>
        <Link to="/search" onClick={close} className="inline-flex h-10 items-center rounded-lg border border-field px-4 hover:bg-raised">Search music</Link>
        <Link to="/about" onClick={close} className="inline-flex h-10 items-center rounded-lg px-3 text-sm text-dim hover:text-ink">About Freq</Link>
      </div>
    </section>
  );
}
