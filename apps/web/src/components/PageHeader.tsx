/** Consistent page opening: a small mono eyebrow, the page title (the only h1), an optional line of context. */
export function PageHeader({ eyebrow, title, subtitle, children }: { eyebrow: string; title: string; subtitle?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="mb-8">
      <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.18em] text-dim">{eyebrow}</p>
      <h1 className="text-4xl font-extrabold tracking-tight">{title}</h1>
      {subtitle && <p className="mt-2 max-w-2xl text-dim">{subtitle}</p>}
      {children}
    </header>
  );
}
