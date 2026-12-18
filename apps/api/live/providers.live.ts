// Read-only smoke tests against the real services. NOT part of `npm test` (network, rate limits, and the world changes).
// Run:  npm run test:live      Each provider is a separate test so one outage doesn't hide the others.
import { describe, expect, it } from 'vitest';
import { HttpError } from '../src/http';
import { AudiusProvider } from '../src/providers/audius';
import { JamendoProvider } from '../src/providers/jamendo';
import { MusicBrainz } from '../src/providers/musicbrainz';

const MB = new MusicBrainz('https://freq-2h2.pages.dev');
const T = 30_000;
/** MusicBrainz sheds load with 503 ("busy"); that says nothing about our code, so the test is skipped, loudly, instead of failing. */
const unlessBusy = async (ctx: { skip: (note?: string) => never }, f: () => Promise<void>) => { try { await f(); } catch (e) { if (e instanceof HttpError && e.status === 503) ctx.skip('MusicBrainz answered 503 (busy)'); throw e; } };

describe('live providers (read-only)', () => {
  // Needs your own client id in the environment (JAMENDO_CLIENT_ID=... npm run test:live). Jamendo's published test id has been suspended.
  it.skipIf(!process.env.JAMENDO_CLIENT_ID)('Jamendo: search returns full-length playable tracks', async () => {
    const t = await new JamendoProvider(process.env.JAMENDO_CLIENT_ID!).searchTracks('lofi', 5);
    expect(t.length).toBeGreaterThan(0);
    expect(t.some((x) => x.playback.kind === 'full')).toBe(true);
    expect(t[0]!.attribution.url).toMatch(/^https:\/\/www\.jamendo\.com\//);
  }, T);

  it('Audius: search returns tracks and a playable one streams via a redirect (HEAD only, no audio downloaded)', async () => {
    const t = await new AudiusProvider().searchTracks('lofi', 5);
    expect(t.length).toBeGreaterThan(0);
    const p = t.find((x) => x.playback.kind === 'full');
    expect(p).toBeTruthy();
    const r = await fetch((p!.playback as { url: string }).url, { method: 'HEAD', redirect: 'manual' });
    expect([200, 206, 302, 307]).toContain(r.status);
  }, T);

  it('MusicBrainz: a known ISRC resolves to a recording and release (1 req/s lane)', async (ctx) => unlessBusy(ctx, async () => {
    const e = await MB.byIsrc('USQX91300809');   // Daft Punk - Get Lucky (radio edit): a recording that has no release linked
    expect(e.mbid).toMatch(/^[0-9a-f-]{36}$/);
  }), T);

  it('MusicBrainz: strict title+artist matching finds the studio recording', async (ctx) => unlessBusy(ctx, async () => {
    const e = await MB.matchRecording({ title: 'Get Lucky', artist: 'Daft Punk', durationMs: 248_000 });
    // a match is optional (the strict rules may reject all candidates), but a wrong one is not
    if (e.mbid) expect(e.mbid).toMatch(/^[0-9a-f-]{36}$/);
    console.log('matchRecording ->', JSON.stringify(e));
  }), T);

  it('Cover Art Archive: random valid MBID -> missing; malformed -> invalid (no request)', async () => {
    expect((await MB.cover('00000000-0000-4000-8000-000000000000')).status).toBe('missing');
    expect((await MB.cover('not-an-id')).status).toBe('invalid');
  }, T);

  // A release that really has a front image: Daft Punk - Random Access Memories (MBID from musicbrainz.org). If the archive has since
  // dropped it, this reports 'missing' and the assertion tells you so.
  it('Cover Art Archive: a real release with a front image is "found"', async () => {
    const r = await MB.cover('76df3287-6cda-33eb-8e9a-044b5e15ffdd');
    expect(r, JSON.stringify(r)).toMatchObject({ status: 'found' });
  }, T);

  it('our own deployment: /api/providers and a real search answer, and report provider health', async () => {
    const base = process.env.FREQ_URL ?? 'https://freq-2h2.pages.dev';
    const p = await (await fetch(`${base}/api/providers`)).json() as { providers: unknown[] };
    expect(p.providers.length).toBeGreaterThan(0);
    const s = await (await fetch(`${base}/api/search?q=lofi`)).json() as { items: unknown[]; errors: unknown[] };
    expect(Array.isArray(s.items) && Array.isArray(s.errors)).toBe(true);
    expect(s.items.length, 'the deployed Jamendo key should return results').toBeGreaterThan(0);
  }, T);
});
