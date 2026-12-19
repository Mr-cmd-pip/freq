import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { CHANGELOG } from '../content/changelog';
import { FAQ, LIMITS } from '../content/faq';
import { PageHeader } from '../components/PageHeader';
import { SiteLinks } from '../components/SiteLinks';

const email = import.meta.env.VITE_REPORT_EMAIL as string | undefined;
const A = ({ to, children }: { to: string; children: React.ReactNode }) => <Link to={to} className="text-accent-ink underline">{children}</Link>;
const H = ({ children }: { children: React.ReactNode }) => <h2 className="mb-2 mt-10 text-xl font-semibold">{children}</h2>;
const P = ({ children }: { children: React.ReactNode }) => <p className="mb-3 text-dim [&_strong]:font-medium [&_strong]:text-ink">{children}</p>;
const UL = ({ items }: { items: React.ReactNode[] }) => <ul className="mb-3 list-disc space-y-1.5 pl-5 text-dim">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>;

function Doc({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  useEffect(() => { const prev = document.title; document.title = `${title} · Freq`; return () => { document.title = prev; }; }, [title]);
  return <article className="max-w-2xl pb-8"><PageHeader title={title} subtitle={subtitle} />{children}<SiteLinks /></article>;
}

export function About() {
  return (
    <Doc title="About Freq" subtitle="An independent music discovery and lyrics platform.">
      <P>Freq is for finding music you might not meet elsewhere and reading the words as they are sung. Search independent music, play it in full, and follow lyrics word by word in a full-screen view.</P>
      <P><strong>What Freq is not.</strong> It is not a replacement for an unrestricted mainstream streaming service. It doesn’t carry the major-label catalog. If you have Spotify Premium you can connect it and play your own Spotify library inside Freq, through Spotify’s player.</P>
      <H>Try it without signing up</H>
      <P>The <A to="/experience">lyrics demo</A> plays an original piece with word-timed lyrics, no account needed. Then search for music, or add your own files under <A to="/local">Local files</A>.</P>
      <H>What you can do</H>
      <UL items={['Search and play independent, full-length music, each track showing its source and licence.', 'Read synced lyrics, with line-by-line or word-by-word highlighting, in several looks.', 'Keep liked songs, playlists and recently played in your browser, or in an account.', 'Time lyrics to your own music in Studio.', 'See your listening in Insights and monthly or yearly Replay, counted on your device.']} />
      <P>More detail is in <A to="/help">Help and FAQ</A>. What is stored and where is on the <A to="/privacy">Privacy</A> page. Sources and licences are on <A to="/credits">Credits</A>.</P>
    </Doc>
  );
}

export function Help() {
  return (
    <Doc title="Help and FAQ" subtitle="How the features work, and what to expect.">
      <H>Getting started</H>
      <UL items={[<>Search from the bar at the top (press <kbd className="rounded border border-line px-1 font-mono text-xs">/</kbd> or <kbd className="rounded border border-line px-1 font-mono text-xs">⌘K</kbd>), or browse genres on Home.</>, 'Click a track to play it. The player bar has queue, lyrics and full-screen controls.', <>Press <kbd className="rounded border border-line px-1 font-mono text-xs">?</kbd> for keyboard shortcuts; they are also listed in <A to="/settings">Settings</A>.</>]} />
      <H>Features</H>
      <UL items={[
        <><strong>Lyrics.</strong> Open Lyrics in the player. Click a line to jump to it. Appearance presets and timing adjustment are in the lyrics view. Missing lyrics are explained, with a way to attach your own file.</>,
        <><strong>Library.</strong> Like songs, make playlists, save albums. Signed out, they stay in your browser; signed in, in your account. After you sign in, Freq offers to move what is on this device, with a review step.</>,
        <><strong>Local files.</strong> Play your own audio. Title, artist, album and cover art are read from the file. Name a lyrics file like the audio file to pair them.</>,
        <><strong>Playlists in and out.</strong> Export as M3U8 or JSON from a playlist; import from Your Library. Files list titles and ids, never audio.</>,
        <><strong>Studio.</strong> <A to="/studio">Time lyrics</A> to your own music and export LRC, enhanced LRC or TTML.</>,
        <><strong>Insights and Replay.</strong> <A to="/insights">Insights</A> counts plays, skips and time on this device; <A to="/replay">Replay</A> turns a month or year into a recap with a share image where you choose what appears.</>,
        <><strong>Sleep timer, pinning, output device.</strong> In the queue panel, on a playlist page, and in Settings.</>,
        <><strong>Spotify.</strong> Sign in with Spotify to play your Spotify library (Premium required).</>,
      ]} />
      <H>Frequently asked questions</H>
      <div className="divide-y divide-line">{FAQ.map(([q, a]) => <details key={q} className="group py-3"><summary className="cursor-pointer font-medium marker:text-dim">{q}</summary><p className="mt-2 text-dim">{a}</p></details>)}</div>
      <H>Known limitations</H>
      <UL items={LIMITS} />
      <P>Something wrong or missing? <A to="/feedback">Tell us</A>.</P>
    </Doc>
  );
}

export function Privacy() {
  return (
    <Doc title="Privacy" subtitle="What Freq stores, where, and what you can do about it. This page describes how the app works today.">
      <H>No tracking</H>
      <P>Freq has no advertising, no analytics service and no third-party tracking scripts. It sets no tracking cookies.</P>
      <H>On your device</H>
      <UL items={['Signed out: liked songs, playlists, saved albums and recently played (browser storage).', 'Always on your device: listening statistics for Insights and Replay (never uploaded), remembered lyric files for your local music, theme, player and layout settings, recent searches.', 'Music files you add under Local files are played from your disk and never uploaded or stored by Freq.', 'Spotify content is never saved to your device’s library, statistics or exports.']} />
      <P>Settings → Privacy → <strong>Erase everything on this device</strong> removes all of it from this browser.</P>
      <H>If you sign in</H>
      <P>Signing in uses Spotify’s authorization (no password goes to Freq). Freq’s server then stores: your Spotify user id and display name, an encrypted refresh token so Spotify features keep working, a hashed session token, and your library (likes, saved albums, playlists, history). Spotify items are stored as ids only; their details are fetched from Spotify when needed. Listening statistics are not part of the account and stay on your device.</P>
      <P>In Settings you can <strong>download your account data</strong> and <strong>delete your account</strong>, which permanently removes all of the above from Freq’s server.</P>
      <H>What other services see</H>
      <UL items={['Searches and lyric look-ups are made by Freq’s server on your behalf (to music and lyrics sources such as Jamendo, LRCLIB and MusicBrainz), so those services see Freq’s server rather than your browser.', 'Audio and artwork load straight from the source’s servers into your browser, so that source can see your IP address and what you play, as with any website.', 'If you use Spotify, Spotify’s player and terms apply to that playback.', 'Freq is hosted on Cloudflare, which processes requests in order to deliver the site.']} />
      <H>Crash reports</H>
      <P>When Freq crashes it can send the error message, the page path (without search text) and the app version to Freq’s own server, which writes one log line. No account, cookie or listening data is included. Turn it off in Settings → Privacy.</P>
      <H>Questions</H>
      <P>Use <A to="/feedback">Feedback</A>. This is a plain description of the app’s behaviour, not legal advice.</P>
    </Doc>
  );
}

export function Terms() {
  return (
    <Doc title="Terms of use" subtitle="Plain-language rules for using Freq.">
      <UL items={[
        'Freq is an independent project providing music discovery and lyrics display. It is offered as is, and sources can change or become unavailable.',
        'Music and lyrics belong to their rights holders and are provided by third-party sources under their own terms and licences, shown on each track and on the Credits page. Use them within those terms. Freq does not grant you any rights to them.',
        'Don’t use Freq to copy or redistribute audio or lyrics, to overload it with automated requests, or to attempt to break into it.',
        'Files you add yourself stay on your device. Only add and time lyrics for music you have the right to use.',
        'Spotify features require your own Spotify account and are subject to Spotify’s terms.',
        'If you hold rights to a work and want lyrics or content removed from Freq, use the report link on a lyrics view or the Feedback page.',
        'You can stop using Freq at any time and delete your data as described on the Privacy page.',
      ]} />
      <P>These terms were written for the app as it works today and haven’t been reviewed by a lawyer. They may change; the changelog records notable changes.</P>
    </Doc>
  );
}

export function Feedback() {
  const diag = `\n\n---\nPage: ${location.pathname}\nBrowser: ${navigator.userAgent}\n(Edit or delete any of this before sending.)`;
  const link = (subject: string) => `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(diag)}`;
  return (
    <Doc title="Feedback" subtitle="Bugs, ideas, and content problems.">
      <P>Sending feedback opens your email app with a message addressed to the person who runs Freq. Nothing is sent until you press send, and the technical details in it (page and browser) are visible and editable first.</P>
      {email ? (
        <div className="flex flex-wrap gap-2">
          {([['Report a bug', 'Freq bug report'], ['Suggest an idea', 'Freq idea'], ['Content or lyrics problem', 'Freq content report']] as const).map(([l, s]) => <a key={l} href={link(s)} className="inline-flex h-10 items-center rounded-lg border border-field px-4 hover:bg-raised">{l}</a>)}
        </div>
      ) : <p role="status" className="rounded-lg border border-warn-line bg-warn-bg p-3 text-sm text-warn-ink">No feedback contact is configured on this deployment.</p>}
      <H>Helpful in a bug report</H>
      <UL items={['What you did, what you expected, what happened.', 'Whether you were signed in, and with Spotify or not.', 'The track name if it is about playback or lyrics.']} />
      <P>Lyrics or content you hold rights to: see <A to="/report">Report lyrics or content</A>.</P>
    </Doc>
  );
}

export function Changelog() {
  return (
    <Doc title="Changelog" subtitle="What’s new, newest first.">
      {CHANGELOG.map((r) => <section key={r.name}><H>{r.name}</H><UL items={r.notes} /></section>)}
    </Doc>
  );
}
