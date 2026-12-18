/** Freq's mark: a struck tone decaying — seven rounded bars. Original artwork (no third-party assets). */
const BARS = [80, 160, 260, 200, 130, 80, 50];

export function LogoMark({ size = 28, className = '' }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 290 260" height={size} width={size * (290 / 260)} className={className} aria-hidden focusable="false" fill="currentColor">
      {BARS.map((h, i) => <rect key={i} x={i * 44} y={130 - h / 2} width={26} height={h} rx={13} />)}
    </svg>
  );
}

/** Symbol + uppercase wordmark. The accessible name is just "Freq". */
export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 text-accent-ink ${className}`}>
      <LogoMark size={22} />
      <span className="font-display text-xl font-extrabold uppercase leading-none tracking-[0.14em] text-ink"><span className="sr-only">Freq</span><span aria-hidden>FREQ<span className="text-accent-ink">.</span></span></span>
    </span>
  );
}

export const TAGLINE = 'Feel every frequency.';
export const SUBTAGLINE = 'Music, in perfect sync.';
