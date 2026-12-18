import { Link } from 'react-router-dom';
import type { ComponentType } from 'react';

/** A quiet, dashed placeholder for "nothing here yet" sections. */
export const Empty = ({ children }: { children: React.ReactNode }) => <p className="rounded-lg border border-dashed border-line px-4 py-3 text-sm text-dim">{children}</p>;

/** A large, clickable "start here" tile. */
export function StartTile({ to, icon: Icon, title, children }: { to: string; icon: ComponentType<{ size?: number }>; title: string; children: React.ReactNode }) {
  return (
    <Link to={to} className="group flex flex-col gap-3 rounded-xl border border-line bg-surface p-5 transition-colors hover:border-accent/60 hover:bg-raised">
      <span className="text-accent"><Icon size={26} /></span>
      <span className="font-display text-lg font-bold">{title}</span>
      <span className="text-sm text-dim">{children}</span>
    </Link>
  );
}
