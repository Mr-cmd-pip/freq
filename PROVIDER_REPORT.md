# Catalog provider report

**Verification date: 2026-12-18.** Method: each provider's official pages were fetched and read that day; quotes below are from those pages. Where a page could not be read (login-gated, client-rendered, or a PDF that would not extract) it says so: *not stated* means "I read the page and it is absent", *unread* means "I could not read it". A successful API response is **not** treated as permission to use the content. None of this is legal advice; the owner is the party accepting these terms.

## Decisions at a glance

| Provider | Status in Freq | Why |
|---|---|---|
| **Jamendo** | **Enabled** (production). Playback: full-length | Free for non-commercial apps; attribution and per-track backlink required; see below |
| **Spotify** | **Enabled** for signed-in users. Playback: Premium via Web Playback SDK | Several current-policy conflicts to resolve, see "Spotify audit" |
| **MusicBrainz** | **Enabled** (metadata, ISRC/recording matching) | 1 req/s, identifiable User-Agent, non-commercial use free |
| **Cover Art Archive** | **Enabled** (artwork fallback only) | No stated rate limit; images are "use at your own risk" |
| **Audius** | **Built, OFF** (`AUDIUS_ENABLED=true` to enable) | Using the API means agreeing to Audius's API Terms (arbitration clause, obligations to pass terms to users): the owner must accept; content may only be session-cached, so Freq never stores it |
| **Deezer** | **Not implemented** | Terms require an approved developer account; ban local copies of Content; no on-demand-style use; metadata-only use not stated as permitted |
| **iTunes Search** | **Not implemented** | Artwork/preview are "Promo Content" tied to store badges and promotion; no ISRC field exists; no stated third-party-app permission |
| **LRCLIB** (lyrics) | Enabled (unchanged) | Not re-audited in this round |

## Per-provider detail

### Jamendo — enabled
- Docs: https://developer.jamendo.com/v3.0 · terms: https://devportal.jamendo.com/api_terms_of_use (page says "last modified on September 17, 2013", so it may lag practice; the docs mention features from 2021).
- **Auth:** `client_id` on every call (our key is a Pages variable; never in the frontend). Read methods need nothing else.
- **Rate limit:** non-commercial plan "Up to 35,000" API requests per month; apps over 500,000 hits must contact Jamendo; error code 6 = rate limit exceeded; code 11 = suspended application. No per-second figure. *(Their published test id `709fa152` answered "Suspended Application" when I tried it, so it is not a usable smoke-test key.)*
- **Permitted:** terms 3.3: "The API may be used freely for non-commercial uses. For any other type of use … please contact our sales team". Commercial includes "any revenue arising from affiliation programs or advertising". Streaming `audio` URLs in an app is the documented purpose; each track is "published … under a Creative Commons license" and must be used "in conformity to … the license".
- **Prohibited / limits:** "Applications must not be specifically designed to cache the content nor offering an offline access to the content. Caching system may only be used to the extent reasonably necessary…"; must reflect catalog changes "as soon as reasonably possible"; no "jamendo" in the app name/branding; must not replicate Jamendo's experience.
- **Attribution (4.1):** credit the members as creators, credit Jamendo as provider, "and provide a direct backlink from each Content in the Application to the relevant Content's page". **Freq change this round:** every track's ⋯ menu now has "Open on Jamendo" (using the track's own `shareurl`); previously only album pages showed the credit.
- **Caching in Freq:** search/metadata cached 30 min in D1; saved copies may stand in for a failing Jamendo for at most 6 h; audio is never stored. Reasonable reading of "reasonably necessary"; **the owner should confirm** that is acceptable.
- **Production readiness:** yes, for non-commercial use. Any ads/monetisation would need a licence from Jamendo.

### Spotify — enabled, with open policy questions (see audit)
- Docs: https://developer.spotify.com/terms (Last Updated: December 8, 2026) · https://developer.spotify.com/policy (**Effective 7 January, 2027**, i.e. not yet in force today) · https://developer.spotify.com/documentation/design · https://developer.spotify.com/documentation/web-playback-sdk
- **Auth:** user OAuth (PKCE, no secret). New apps are on the "Personal" tier: owner (needs Premium) plus up to five added users; "Business" tier needs a registered business and approval.
- **Playback:** Web Playback SDK needs Premium; "must not be used in commercial projects without Spotify's prior written approval".
- **Attribution:** logo on Spotify content; metadata "must always link back"; cover art and metadata must be unmodified. Freq already shows the mark and link.

### MusicBrainz — enabled
- Docs: https://musicbrainz.org/doc/MusicBrainz_API · https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting · https://musicbrainz.org/doc/About/Data_License
- **Auth:** none; a meaningful `User-Agent` with contact info is required (`Application name/<version> ( contact-url )`). Freq sends `Freq/0.1 ( <MB_CONTACT> )`; default contact is the public site URL, no personal data.
- **Rate limit:** "never make more than ONE call per second"; throttled requests get HTTP 503; Retry-After is *not stated* (Freq honours it anyway when present).
- **Licence:** core data CC0; supplementary data (tags/genres/ratings/annotations) CC BY-NC-SA 3.0. Freq stores only ids, titles, dates, credits (core data). **Genres are NC-SA: not used.** Non-commercial API use is free; commercial needs a MetaBrainz plan.
- **ISRC:** `/ws/2/isrc/<isrc>?inc=…`; verified live that `release-groups` is *not* a valid inc there (HTTP 400) and that an ISRC can resolve to a recording with no release (the Get Lucky radio edit). Freq handles both.
- **Observed:** MusicBrainz answered 503 "busy" to some of my ordinary requests today. Freq treats it as transient: one retry, a circuit breaker, cached successes, and enrichment is best-effort (never fails a request).

### Cover Art Archive — enabled for artwork fallback
- Docs: https://musicbrainz.org/doc/Cover_Art_Archive/API
- **Endpoints used:** `/release/{mbid}/front-500` then `/release-group/{mbid}/front-500` via HEAD; 307 → archive.org. **404** = no such release or no front image; **400** = bad id; **503** = rate limit exceeded; "There are currently no rate limiting rules in place".
- **Rights:** "Use the images at your own risk"; "Be respectful of the rights of the artists and labels". Hotlinking is *not stated*. Freq only uses CAA art when the primary provider has none, labels it (`artworkSource`), and credits it on the Credits page.
- **Outcomes kept apart:** found / missing / invalid / rate-limited / outage; only found (30 days) and missing (7 days) are cached.

### Audius — built, disabled
- Docs: https://docs.audius.co (the REST reference rendered empty to my fetch, so endpoint behaviour was verified by live read-only calls instead). Terms read in full from the saved PDF: **API Terms, last updated 2 July, 2025** (https://audius.co/documents/ApiTerms.pdf); Audius Terms of Use PDF *unread*.
- **Auth:** none was needed for search or stream in my live calls (HTTP 200 and 302). Whether Audius requires an app registration/key for production use is **not stated** in anything I could read.
- **Terms that matter:** "By accessing and using the API, you consent to be bound by these API Terms" (includes mandatory arbitration, and you "agree to provide the users of your App … with the Audius Privacy Policy and these API Terms"); no copying/sublicensing the API; "you may only use session-based caching … any cached content or consumer data must become inaccessible … upon termination of the respective session"; no ML training. Attribution/branding: *not stated*. Commercial/ad use: *not stated*.
- **What Freq does if enabled:** never writes Audius results to the cache; streams through Audius's own `/v1/tracks/{id}/stream` redirect (nothing stored or proxied); tracks that are stream-gated, deleted, unavailable or not streamable are shown as unplayable with the reason; per-track licence (often "All rights reserved") and permalink are shown and linked; Credits links the Terms/API Terms/Privacy Policy. Live read-only check: search returned tracks; the stream URL answered with a 302 redirect.
- **To enable:** the owner reads the API Terms and accepts them, then sets `AUDIUS_ENABLED=true`. I did not enable it.

### Deezer — not implemented
- Docs: https://developers.deezer.com/termsofuse ("Last updated: 27 October 2026"), https://developers.deezer.com/guidelines. The API reference pages are login-gated and unreadable, so quota/error behaviour is *unread*.
- **Why not:** access "is reserved to Developers who have been expressly selected and approved by DEEZER" via an application (an account registration I may not do); "The Developer is not authorised … to make any local copy of any Content" (Content includes metadata); Content may not be combined "with visual or audiovisual images"; use "private, personal and non-commercial"; no on-demand streaming service; audio access "only authorised through the Deezer Widget". Metadata/ISRC-only use is **not stated as permitted**. A working unauthenticated response (it returns ISRCs) is not permission.
- **To revisit:** the owner registers a Deezer developer application and gets written confirmation that metadata/ISRC matching is allowed.

### iTunes Search API — not implemented
- Docs: https://performance-partners.apple.com/search-api (live) and the archived developer guide (footer 2017/2018).
- **Auth:** none stated. **Rate limit:** "approximately 20 calls per minute (subject to change)". **Fields:** no ISRC field is documented (my earlier probe confirms: it returned none).
- **Why not:** artwork is "Promo Content" allowed only "on pages that promote the content" and "proximate to a 'Download on iTunes' … badge"; previews are not wanted; Apple's media-services terms say "personal, noncommercial purposes" and bar "automated process … to scrape, copy, or perform measurement, analysis, or monitoring"; whether those reach API consumers is *not stated*. Artwork as a general fallback in a player is not what the promo clause describes.

## Spotify audit (current developer policy, read 2026-12-18)
Findings against Freq as built. **Nothing below was changed except item 4's storage rule; decisions on 1–3 belong to the owner.**

1. **Third-party lyrics next to Spotify playback.** Policy III.5: "Do not create any product or service which is integrated with streams or any other content from another service, including but not limited to song lyrics." Freq shows LRCLIB lyrics for Spotify tracks. **Likely conflict**; the clean fix is to hide lyrics (and the "synced lyrics" promise) whenever the current track is a Spotify track. Not done: needs your call.
2. **Mixing services in one player/queue.** Design guidelines: "Spotify content should never be seated next to content from similar services"; Policy III.7 forbids segueing, mixing or overlapping Spotify audio with other audio. Freq already **never crossfades across engines or on Spotify** (verified in `player/store.ts`), but a Jamendo and a Spotify track can sit in one queue/search list. Likely tension with the design rule; **your call** (separate Spotify results, or label/segment them).
3. **Crossfade / effects / visualisation.** Crossfade: not applied to Spotify (OK). Audio effects: not applied. Visualiser: none (and impossible for Spotify audio). Artwork "must be kept in its original form … no overlays and blurring": the Home banner blurs and tints the featured album's cover. It features the first album of the first shelf, which is Jamendo's, but I did not verify that a Spotify album can never be featured (a signed-in user's Spotify shelf is added after Jamendo's). Search's top-result card also tints around a cover, without altering it. **Open: confirm or exclude Spotify covers from both.**
4. **Analytics and stored Spotify content.** Policy III.13 bars analysing Spotify content for "usage statistics, user metrics"; Terms IV.3.1: no "persistent copies … databases of Spotify Content". **Changed:** Spotify plays are no longer written to server-side history (device history already skipped them). *Not yet addressed:* Spotify tracks a user likes or adds to a Freq playlist are stored as JSON in D1 (library rows). That is the user's own playlist data but is persistent Spotify metadata; **your call** whether to store only the Spotify id. **Freq Insights/Replay (later phases) must exclude Spotify plays**, and must not use the name "Wrapped" (a Spotify trademark, Policy VI.3).
5. **Caching.** Spotify catalog responses are never cached by Freq (verified). Terms: "temporary caching of: metadata and cover art" only "as strictly necessary".
6. **Attribution.** Mark and link-back are in place; keep them.
7. **Tier limits.** Personal tier = owner + up to five users. Public signups would need Business tier (registered business, approval).

## Recommended production configuration
```
JAMENDO_CLIENT_ID=<your key>        # on (secret/variable in Pages)
MB_CONTACT=https://<your site>      # MusicBrainz contact URL or email you control
AUDIUS_ENABLED=                     # leave unset until you have accepted the Audius API Terms
# there is deliberately no DEEZER_* / ITUNES_* setting
```


## Phase 3, Stage 1: compliance decisions (2026-12-19)

One table, `packages/shared/src/policy.ts` (`providerPolicy`), says what each provider's terms allow. The catalog cache, lyrics route, player queue, artwork effects and UI all read it, and tests iterate over it.

| Rule | Spotify | Jamendo | Audius |
|---|---|---|---|
| Third-party lyrics | **off** (policy III.5). `/api/lyrics` answers 200 with `restricted` and contacts no lyrics source; the client never asks. | on (LRCLIB) | on, but provider is off |
| Artwork effects (blur, tint, overlay, palette extraction, morph) | **off**. Original artwork only; the image is not even read into a canvas. Freq's lavender-neutral palette is used. | on | on |
| Queue class | `spotify`: never queued, crossfaded or swapped with another source | `other` | `other` |
| Metadata cache | **never stored**; saved library rows are ids only (below) | 30 min fresh, 30 min stale, configurable via `CACHE_TTL_MIN_JAMENDO` / `CACHE_STALE_MIN_JAMENDO`; stale is capped at 60 min by a test | never cached |
| Audio storage / offline | none | none | none |

**Separation reading.** Spotify's design rule is "never seated next to content from similar services". Freq reads that as: Spotify results are a separate, labelled section below the other results (never interleaved, never merged by dedupe, never offered as an alternate copy), and a queue holds one class only. Starting a mixed list plays the clicked track's class and says the rest play separately. If you read the rule more strictly (separate pages), that is a small UI change.

**Storage.** New Spotify likes, history, playlist items and saved albums are written as `{id, provider}` only. On read, ids are hydrated from Spotify in batches (50 tracks / 20 albums per call, at most 8 calls), never cached; if Spotify can't answer, the row stays and shows "Spotify track, unavailable" with a link. **Rows saved before this change still hold full metadata in D1.** `scrubSpotifyRows(db)` in `apps/api/src/spotifyRows.ts` rewrites them to ids; it is idempotent and tested, and has **not** been run against production (irreversible, so it needs your approval).

**Feature flag.** `SPOTIFY_CONTENT=false` turns off Spotify search, playback, library and row hydration, leaving Spotify sign-in (identity, PKCE) intact so nobody is locked out and no library row is deleted. Default is on (today's behaviour). Whether the broader integration complies with Spotify's terms is your call to make; the flag lets you turn it off with one secret and no deploy of new code beyond this release. If you wanted accounts independent of Spotify, that needs a new auth method (email or passkey), which is not built.

**Open items for you:** run the scrub on production?; keep `SPOTIFY_CONTENT` on or off at launch?; there is no user-facing "delete my account / disconnect Spotify and erase data" path yet, which Spotify's data-deletion expectation (within 5 days of a request) would need; Audius stays off (a test asserts `wrangler.toml` never sets it).
