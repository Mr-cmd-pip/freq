import { Check, Share2 } from 'lucide-react';
import { useState } from 'react';

/** Native share sheet where the browser has one, otherwise copy the page link. */
export function ShareButton({ title }: { title: string }) {
  const [done, setDone] = useState(false);
  const share = async () => {
    const url = location.href;
    try {
      if (navigator.share) await navigator.share({ title, url });
      else { await navigator.clipboard.writeText(url); setDone(true); setTimeout(() => setDone(false), 2000); }
    } catch { /* cancelled, or clipboard blocked: nothing to recover */ }
  };
  return (
    <button onClick={() => void share()} className="inline-flex h-11 items-center gap-2 rounded-lg border border-field px-4 hover:bg-raised">
      {done ? <Check size={16} aria-hidden /> : <Share2 size={16} aria-hidden />}<span>{done ? 'Link copied' : 'Share'}</span><span role="status" className="sr-only">{done ? 'Link copied to clipboard' : ''}</span>
    </button>
  );
}
