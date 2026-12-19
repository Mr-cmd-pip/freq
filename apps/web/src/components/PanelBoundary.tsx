import { reportError } from '../errorReport';
import { Component, type ReactNode } from 'react';

/**
 * Keeps a failure in a lazily loaded overlay (full-screen player, lyrics panel: a chunk that won't download, or a render crash; React.lazy remembers a failed import, so recovery is a reload) from
 * taking down the whole app. Playback lives in the store, not in these components, so the music keeps playing.
 */
export class PanelBoundary extends Component<{ label: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: Error) { reportError(e, 'boundary'); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="fixed bottom-24 right-4 z-[60] max-w-xs rounded-xl border border-line bg-raised p-4 text-sm shadow-lg">
        <p className="font-medium">{this.props.label} couldn’t load</p>
        <p className="mt-1 text-dim">Your music keeps playing. This is usually a dropped connection; reloading fetches it again (playback restarts).</p>
        <button onClick={() => location.reload()} className="mt-3 rounded-lg border border-field px-3 py-1.5 hover:bg-hover">Reload Freq</button>
      </div>
    );
  }
}
