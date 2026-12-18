import type { Lyrics } from '@freq/shared';

const META = {
  word: { label: 'Word-synced', icon: '●', detail: 'Every word is timed by the source.' },
  estimated: { label: 'Line-synced', icon: '◐', detail: 'The source times whole lines; word timing is estimated from each line’s length.' },
  none: { label: 'Not synced', icon: '○', detail: 'Plain text with no timing, so it can’t follow the song.' },
} as const;

/** Says plainly how good the sync is. Never color-only: the label and the sentence carry the meaning. */
export function SyncBadge({ ly, offset }: { ly: Lyrics; offset: number }) {
  const m = META[ly.syncQuality];
  const tone = ly.syncQuality === 'word' ? 'bg-white/90 text-black' : ly.syncQuality === 'estimated' ? 'border border-white/60' : 'border border-dashed border-white/50';
  return (
    <div data-sync={ly.syncQuality} className="text-xs text-white/80">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${tone}`}><span aria-hidden>{m.icon}</span>{m.label}</span>
        <span>Source: {ly.source}</span>
      </p>
      <p className="mt-1">{m.detail}{offset !== 0 && ` Your timing adjustment: ${offset > 0 ? '+' : ''}${offset.toFixed(1)}s.`}</p>
    </div>
  );
}
