import { Monitor, Moon, Sun } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { download } from '../guest/transfer';
import { PageHeader } from '../components/PageHeader';
import { SiteLinks } from '../components/SiteLinks';
import { SleepTimer } from '../components/SleepTimer';
import { OutputPicker } from '../components/OutputPicker';
import { usePlayer } from '../player/store';
import { SHORTCUTS } from '../player/shortcuts';
import { useDevicePlays } from '../player/devicePlays';
import { useRecent } from '../search/recent';
import { reportingOn, setReporting } from '../errorReport';
import { useSession } from '../session';
import { useTheme, type ThemePref } from '../theme';

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section aria-label={title} className="border-t border-line py-6 first:border-t-0"><h2 className="mb-3 font-display text-xl font-semibold">{title}</h2>{children}</section>
);
const btn = 'rounded-lg border border-field px-4 py-2 text-sm hover:bg-raised disabled:opacity-40';
const OFFSET = 'freq:ly-offset:';
const savedOffsets = () => Object.keys(localStorage).filter((k) => k.startsWith(OFFSET));

export default function Settings() {
  const nav = useNavigate(), user = useSession((s) => s.user), logout = useSession((s) => s.logout), spotify = useSession((s) => s.spotify);
  const { pref, set } = useTheme(), crossfade = usePlayer((s) => s.crossfade), setCrossfade = usePlayer((s) => s.setCrossfade);
  const [acct, setAcct] = useState<string | null>(null), recent = useRecent(), device = useDevicePlays(), [offsets, setOffsets] = useState(() => savedOffsets().length);
  const themes: Array<[ThemePref, string, typeof Sun]> = [['dark', 'Dark', Moon], ['light', 'Light', Sun], ['system', 'Match system', Monitor]];
  return (
    <div className="max-w-2xl">
      <PageHeader title="Settings" subtitle="Stored in this browser unless noted." />
      <Section title="Appearance">
        <div role="radiogroup" aria-label="Theme" className="flex flex-wrap gap-2">
          {themes.map(([v, label, I]) => (
            <button key={v} role="radio" aria-checked={pref === v} onClick={() => set(v)} className={`inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm ${pref === v ? 'border-accent bg-raised text-accent-ink' : 'border-field hover:bg-raised'}`}><I size={16} aria-hidden />{label}</button>
          ))}
        </div>
        <p className="mt-2 text-sm text-dim">The full-screen player always stays dark.</p>
      </Section>
      <Section title="Playback">
        <label className="flex items-center gap-3 text-sm">Crossfade
          <input type="range" min={0} max={12} step={1} value={crossfade} onChange={(e) => setCrossfade(Number(e.target.value))} aria-label="Crossfade seconds" className="w-48 accent-[var(--color-accent)]" />
          <span className="w-10 font-mono text-dim">{crossfade ? `${crossfade}s` : 'off'}</span></label>
        <p className="mt-2 text-sm text-dim">Applies to full-stream tracks. Spotify playback can’t be crossfaded.</p>
      </Section>
      <Section title="Sleep timer"><SleepTimer /></Section>
      <Section title="Audio output"><OutputPicker /></Section>
      <Section title="Lyrics">
        <p className="mb-3 text-sm text-dim">Per-track timing adjustments you’ve made in the lyrics view: {offsets}.</p>
        <button className={btn} disabled={!offsets} onClick={() => { savedOffsets().forEach((k) => localStorage.removeItem(k)); setOffsets(0); }}>Reset all timing adjustments</button>
      </Section>
      <Section title="Privacy">
        <p className="mb-3 text-sm text-dim">Recent searches kept on this device: {recent.items.length}.</p>
        <button className={btn} disabled={!recent.items.length} onClick={recent.clear}>Clear recent searches</button>
        <p className="mb-3 mt-6 text-sm text-dim">Tracks remembered on this device for the sidebar: {device.items.length}. They never leave this browser.</p>
        <button className={btn} disabled={!device.items.length} onClick={device.clear}>Clear device listening history</button>
        <label className="mt-6 flex items-center gap-2 text-sm"><input type="checkbox" defaultChecked={reportingOn()} onChange={(e) => setReporting(e.target.checked)} />Send anonymous crash reports</label>
        <p className="mt-1 text-sm text-dim">When Freq crashes, it can send the error message, the page path (no search text) and the app version to Freq’s own server, which writes one log line. No account, cookie, IP address or listening data is included, and no third-party service is used.</p>
        <p className="mb-3 mt-6 text-sm text-dim">Remove everything Freq keeps in this browser: library, listening history, local lyric files, settings{user ? ', and sign you out' : ''}. Your account on the server isn’t deleted.</p>
        <button className={btn} onClick={async () => { if (!confirm('Erase everything Freq stores on this device? This can’t be undone.')) return; if (user) await logout(); Object.keys(localStorage).filter((k) => /^freq/i.test(k)).forEach((k) => localStorage.removeItem(k)); sessionStorage.clear(); await new Promise<void>((r) => { const q = indexedDB.deleteDatabase('freq-insights'); q.onsuccess = q.onerror = q.onblocked = () => r(); }); location.assign('/'); }}>Erase everything on this device</button>
      </Section>
      <Section title="Where your data lives">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">What Freq stores, and where</caption>
          <thead className="text-dim"><tr><th scope="col" className="py-1 pr-4 font-normal">Data</th><th scope="col" className="py-1 font-normal">Where it is kept</th></tr></thead>
          <tbody className="divide-y divide-line">
            {([
              ['Liked songs, saved albums, playlists, recently played', user ? 'In your Freq account (Freq’s server). Spotify items are saved only as ids.' : 'Only in this browser, on this device. Not sent anywhere.'],
              ['Music files you add under Local files', 'Never stored. They play from your disk each visit. Tags and cover art are read inside your browser.'],
              ['Lyrics files you attach to local music', 'Their text is remembered on this device (matched by file name, size and date). Never uploaded.'],
              ['Playback and appearance preferences', 'On this device: volume, shuffle, repeat, crossfade, theme, lyrics style, lyric timing adjustments.'],
              ['Sign-in', 'Spotify sign-in only (PKCE, no secret in your browser). Freq never sees your Spotify password.'],
            ] as const).map(([k, v]) => <tr key={k}><th scope="row" className="py-2 pr-4 align-top font-normal">{k}</th><td className="py-2 text-dim">{v}</td></tr>)}
          </tbody>
        </table>
        <p className="mt-3 text-sm text-dim">Export, import or delete what’s on this device from <Link to="/library#data" className="text-accent-ink underline">Your Library</Link>.</p>
      </Section>
      <Section title="Account">
        {user ? <>
          <p className="mb-1">{user.displayName}</p>
          <p className="mb-3 text-sm text-dim">Spotify: {!spotify ? 'not configured on this server' : user.spotifyLinked ? 'connected' : 'not connected'}{spotify && !user.spotifyLinked && <> · <Link to="/library" className="text-accent-ink underline">connect from Your Library</Link></>}</p>
          <div className="flex flex-wrap gap-2">
            <button className={btn} onClick={() => { void logout().then(() => nav('/')); }}>Sign out</button>
            <button className={btn} onClick={async () => { try { download('freq-account-data.json', 'application/json', JSON.stringify(await api.exportAccount(), null, 2)); setAcct(null); } catch (e) { setAcct((e as Error).message); } }}>Download my account data</button>
            <button className={btn} onClick={async () => { if (!confirm('Permanently delete your Freq account and everything stored in it (library, playlists, history)? This can’t be undone. Data kept in this browser is not touched.')) return; try { await api.deleteAccount(); await logout(); nav('/'); } catch (e) { setAcct((e as Error).message); } }}>Delete my account</button>
          </div>
          <p role="status" className="mt-2 text-sm text-red-300">{acct}</p>
        </> : <p className="text-sm text-dim">You’re not signed in. <Link to="/login" className="text-accent-ink underline">Sign in</Link> to keep your library in an account instead of this device; you’ll be able to review and move what’s here.</p>}
      </Section>
      <Section title="Keyboard shortcuts">
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
          {SHORTCUTS.map(([k, d]) => <div key={k} className="contents"><dt><kbd className="rounded border border-line px-1.5 font-mono text-xs">{k}</kbd></dt><dd className="text-dim">{d}</dd></div>)}
        </dl>
      </Section>
      <Section title="About">
        <p className="text-sm text-dim">Audio and metadata come from the sources listed on <Link to="/credits" className="text-accent-ink underline">Credits</Link>. Lyrics have a report link in the player.</p>
      </Section>
      <SiteLinks />
    </div>
  );
}
