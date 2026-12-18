# Catalog provider comparison (2026-12-18)

Purpose: decide what to enable *before* touching integrations. "Probed" means I made one read-only request today from this machine with a generic user agent. Everything else is from memory of each provider's public documentation and **must be re-read from the provider's current terms before enabling**; I have not verified any licence or terms text in this round.

| Provider | In Freq today | Probe today | Auth | Rate limit (to confirm) | What it gives | Playback it could offer | Main constraint |
|---|---|---|---|---|---|---|---|
| **Jamendo** | Yes, production, key set | `/api/providers` on the live site lists it; search and charts work | Client ID (have it) | Free tier is limited per day; not hit so far | Independent CC-licensed catalog, full-length streams, covers, genres | **Full-length** | Small catalog, little mainstream music. Licence is per track (Creative Commons variants): Freq already shows it |
| **Spotify** | Yes, signed-in users only, PKCE, no secret | Not probed (needs a user session) | User OAuth | Per-app quota; Personal tier | Full catalog metadata, user library | **Premium only**, via the Web Playback SDK | Playback needs the user's Premium; dev-mode app is limited to allow-listed users |
| **Audius** | Removed earlier at your request | HTTP 200; discovery host list returned | Public reads work; an API key is the documented way for apps (verify) | Not documented in a way I verified | Independent artists, full streams, artwork | Full-length (track terms vary per artist) | You asked for it to be removed; re-adding needs your OK |
| **Deezer** | Removed earlier at your request | HTTP 200; **returns ISRC**, duration, rank, 30 s preview URL | None for search | About 50 requests / 5 s | Large mainstream catalog metadata, ISRC, artwork | **Preview only (30 s)** | Preview use and caching are restricted by their terms; you asked to remove 30 s previews, so use as **metadata + ISRC only** at most |
| **iTunes Search API** | No | HTTP 200; CORS `*`; artist, album, ISRC-adjacent ids, artwork, 30 s preview | None | Roughly 20 requests/min per IP is the documented figure (verify) | Large mainstream metadata, high-res artwork | Preview only | Attribution and linking rules; previews contradict your "no 30 s previews" decision, so **metadata + artwork only**, "Listen on Apple Music" link at most |
| **MusicBrainz** | Yes, used for enrichment (disabled in demo mode) | **HTTP 503 "server is busy"**, `Retry-After: 1` | None; a contact in the User-Agent is required | 1 request/s per client | Canonical recording/release ids, **ISRCs**, release groups, cover vs original relations | None (metadata) | Strict 1 req/s; the 503 shows it can shed load. Needs the cache and back-off to be reliable |
| **Cover Art Archive** | No (artwork comes from providers) | HTTP 404 for an MBID I guessed (a bad id, not an outage; its CORS header is `*`) | None | Not documented as limited | Release / release-group front covers by MBID | None | Coverage only for releases that have uploaded art; resolve MBIDs through MusicBrainz first |
| **LRCLIB** (lyrics) | Yes | HTTP 200 | None | Not documented | Synced and plain lyrics, community-contributed | None | Community licensing is uneven; Freq already shows the source and a report link |

## What this means

- **Full-length playable** can only come from Jamendo (and Audius if re-enabled), plus Spotify Premium for signed-in users. No other option here gives legal full tracks.
- Deezer, iTunes and MusicBrainz are useful for **matching and display, not playback**: ISRC, exact title/artist, original vs cover, better artwork, "available on Spotify" links.
- Honest status labels the UI should keep distinct: Full-length (Jamendo/Audius), Spotify Premium, Metadata only (no legal audio here), Unavailable (provider failed or no match).

## Code-side work that needs no new account or key
These I can do now: provider health tracking and a status endpoint; per-provider timeouts, cancellation and `Retry-After` handling; MusicBrainz back-off using the 503/`Retry-After` seen today; duplicate detection by ISRC plus normalized title/artist; cover/remix/live detection from title keywords; artwork fallback chain; provider filters in the UI.

## Decisions I need from you (nothing below has been started)
1. **Audius:** re-enable for full-length indie music? (No account is needed for public reads as far as I probed; I would first read the current terms and check whether an API key is required.)
2. **Deezer and/or iTunes as metadata-only** (ISRC, artwork, canonical names, no audio, no previews): yes/no, and which one. Neither needs an account for search; both have terms I would re-read first.
3. **MusicBrainz + Cover Art Archive** for matching and artwork: already partly used; OK to deepen it within 1 request/s?
4. Anything that needs a **new key or registration** (an Audius app key if required, a Musixmatch key, etc.) stays off until you say so.
