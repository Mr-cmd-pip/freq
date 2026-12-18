import { Link } from 'react-router-dom';
import type { ComponentType } from 'react';
import { RefreshCw, TriangleAlert } from 'lucide-react';

/** A quiet, dashed placeholder for "nothing here yet" sections. */
export const Empty = ({ children }: { children: React.ReactNode }) => <p className="rounded-lg border border-dashed border-line px-4 py-3 text-sm text-dim">{children}</p>;

/** A large, clickable "start here" tile. */
export function StartTile({ to, icon: Icon, title, children }: { to: string; icon: ComponentType<{ size?: number }>; title: string; children: React.ReactNode }) {
  return (
    <Link to={to} className="group flex flex-col gap-3 rounded-xl border border-line bg-surface p-5 transition-colors hover:border-accent/60 hover:bg-raised">
      <span className="text-accent-ink"><Icon size={26} /></span>
      <span className="font-display text-lg font-semibold">{title}</span>
      <span className="text-sm text-dim">{children}</span>
    </Link>
  );
}

/** Full-width empty state: icon, what is missing, why, and what to do next. */
export function EmptyState({ icon: Icon, title, children, action }: { icon: ComponentType<{ size?: number }>; title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-line px-6 py-12 text-center">
      <span className="mb-3 text-faint"><Icon size={28} /></span>
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      {children && <p className="mt-1 max-w-md text-sm text-dim">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Page-level failure with a way out: retry in place and/or go somewhere that works. */
export function ErrorState({ title = 'Something went wrong', message, onRetry, home = true }: { title?: string; message?: string | null; onRetry?: () => void; home?: boolean }) {
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
      <span className="mb-3 text-warn-ink"><TriangleAlert size={28} aria-hidden /></span>
      <h1 className="font-display text-2xl font-semibold">{title}</h1>
      {message && <p className="mt-2 text-sm text-dim">{message}</p>}
      <div className="mt-5 flex gap-3">
        {onRetry && <button onClick={onRetry} className="inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-4 font-semibold text-on-accent"><RefreshCw size={16} aria-hidden />Try again</button>}
        {home && <Link to="/" className="inline-flex h-10 items-center rounded-lg border border-field px-4 hover:bg-raised">Go home</Link>}
      </div>
    </div>
  );
}
