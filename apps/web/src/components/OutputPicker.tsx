import { useEffect, useState } from 'react';
import { canChooseOutput, setOutput } from '../player/store';

/** Choose where Freq's own player sends sound, where the browser allows it. Device names appear only after the browser has granted audio permission; otherwise they're numbered. */
export function OutputPicker() {
  const [devs, setDevs] = useState<MediaDeviceInfo[]>([]), [sel, setSel] = useState(() => { try { return localStorage.getItem('freq.output') ?? ''; } catch { return ''; } }), [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!canChooseOutput || !navigator.mediaDevices?.enumerateDevices) return;
    const load = () => navigator.mediaDevices.enumerateDevices().then((d) => setDevs(d.filter((x) => x.kind === 'audiooutput')), () => {});
    void load(); navigator.mediaDevices.addEventListener?.('devicechange', load);
    return () => navigator.mediaDevices.removeEventListener?.('devicechange', load);
  }, []);
  if (!canChooseOutput) return <p className="text-sm text-dim">This browser doesn’t let websites choose an audio output; Freq uses your system’s default. (Chromium-based browsers support this.)</p>;
  return (
    <div className="text-sm">
      <label className="flex items-center gap-3">Output device
        <select value={sel} onChange={async (e) => { const id = e.target.value; try { await setOutput(id); setSel(id); setMsg(null); } catch (er) { setMsg(`Couldn’t switch: ${(er as Error).message}`); } }} className="h-9 rounded-lg border border-field bg-bg px-2">
          <option value="">System default</option>
          {devs.filter((d) => d.deviceId && d.deviceId !== 'default').map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Output ${i + 1}`}</option>)}
        </select></label>
      <p className="mt-2 text-dim">Applies to Freq’s own player. Spotify playback always follows your system’s default output.</p>
      <p role="status" className="mt-1 text-red-300">{msg}</p>
    </div>
  );
}
