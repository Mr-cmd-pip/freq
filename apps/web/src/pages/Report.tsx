import { useSearchParams } from 'react-router-dom';

const email = import.meta.env.VITE_REPORT_EMAIL as string | undefined;

export default function Report() {
  const track = useSearchParams()[0].get('track');
  return (
    <div className="max-w-xl">
      <h1 className="mb-3 text-3xl font-semibold tracking-tight">Report lyrics or content</h1>
      <p className="mb-3 text-dim">Lyrics are fetched from third-party sources (shown on each lyrics view) and cached only to display them during playback. If you hold rights to a work and want it removed, or you spotted wrong lyrics, tell us which track and why.</p>
      {track && <p className="mb-3 text-sm">Track: <code className="rounded bg-raised px-1">{track}</code></p>}
      {email
        ? <a className="rounded-full bg-accent px-5 py-2 font-semibold text-on-accent" href={`mailto:${email}?subject=${encodeURIComponent('Freq lyrics report')}&body=${encodeURIComponent(`Track: ${track ?? ''}\n\nReason:\n`)}`}>Email a report</a>
        : <p role="status" className="rounded-lg border border-warn-line bg-warn-bg p-3 text-sm text-warn-ink">No report contact is configured on this deployment. The operator must set <code>VITE_REPORT_EMAIL</code> (or <code>REPORT_URL</code> on the API) before launch.</p>}
    </div>
  );
}
