/** Consistent page opening: an optional quiet eyebrow, the page title (the only h1), an optional line of context. */
export function PageHeader({ eyebrow, title, subtitle, children }: { eyebrow?: string; title: string; subtitle?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="mb-8 pt-4">
      {eyebrow && <p className="mb-2 text-xs text-dim">{eyebrow}</p>}
      <h1 className="text-4xl font-semibold tracking-tight">{title}</h1>
      {subtitle && <p className="mt-2 max-w-2xl text-dim">{subtitle}</p>}
      {children}
    </header>
  );
}
