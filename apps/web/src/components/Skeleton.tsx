/** Layout-matching placeholder blocks. The pulse is static under prefers-reduced-motion (global rule). */
export const Skeleton = ({ className = '' }: { className?: string }) => <div aria-hidden className={`animate-pulse rounded-md bg-raised ${className}`} />;

export function PageSkeleton({ label = 'Loading', hero = false, rows = 6 }: { label?: string; hero?: boolean; rows?: number }) {
  return (
    <div role="status" aria-label={label} aria-busy="true">
      {hero && (
        <div className="mb-8 flex flex-col items-start gap-6 sm:flex-row sm:items-end">
          <Skeleton className="aspect-square w-56 !rounded-xl" />
          <div className="w-full max-w-md space-y-3"><Skeleton className="h-3 w-16" /><Skeleton className="h-10 w-3/4" /><Skeleton className="h-4 w-1/2" /><Skeleton className="mt-4 h-11 w-28 !rounded-full" /></div>
        </div>
      )}
      <ul className="space-y-1">{Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex items-center gap-3 px-2 py-2"><Skeleton className="size-11 shrink-0" /><div className="flex-1 space-y-2"><Skeleton className="h-3.5 w-1/3" /><Skeleton className="h-3 w-1/5" /></div><Skeleton className="h-3 w-8" /></li>
      ))}</ul>
      <span className="sr-only">{label}…</span>
    </div>
  );
}
