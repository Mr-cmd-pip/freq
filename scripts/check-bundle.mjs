// Fails if any server-side secret value (from .dev.vars or the environment) or a credential-shaped string appears in the built web app.
// Usage: npm run build && node scripts/check-bundle.mjs   (the public Spotify client id is public by design and is allowed.)
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dist = new URL('../apps/web/dist/', import.meta.url).pathname;
if (!existsSync(dist)) { console.error('No build found. Run: npm run build'); process.exit(2); }
const files = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : [p]; }).filter((f) => !/\.(png|jpe?g|wav|ico|webp|woff2?)$/.test(f));

const secrets = new Map();
const vars = existsSync(new URL('../.dev.vars', import.meta.url)) ? readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8') : '';
for (const line of vars.split('\n')) { const m = /^([A-Z0-9_]+)\s*=\s*"?([^"\n]*)"?\s*$/.exec(line.trim()); if (m && m[2].length >= 8 && !/^(true|false|https?:)/.test(m[2]) && m[1] !== 'SPOTIFY_CLIENT_ID') secrets.set(m[1], m[2]); }
for (const k of ['JAMENDO_CLIENT_ID', 'SESSION_SECRET', 'MUSIXMATCH_API_KEY']) if (process.env[k]) secrets.set(k, process.env[k]);
const patterns = [[/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'], [/client_secret\s*[:=]\s*["'][A-Za-z0-9]{16,}/i, 'client secret literal'], [/Bearer\s+ey[A-Za-z0-9._-]{20,}/, 'bearer token literal'], [/sk-[A-Za-z0-9]{20,}/, 'API key literal']];

let bad = 0, scanned = 0;
for (const f of files(dist)) {
  const txt = readFileSync(f, 'utf8'); scanned++;
  for (const [k, v] of secrets) if (txt.includes(v)) { console.error(`LEAK: value of ${k} found in ${f.replace(dist, '')}`); bad++; }
  for (const [re, name] of patterns) if (re.test(txt)) { console.error(`SUSPECT: ${name} in ${f.replace(dist, '')}`); bad++; }
}
console.log(`${scanned} files scanned against ${secrets.size} secret values and ${patterns.length} patterns: ${bad ? bad + ' problem(s)' : 'clean'}`);
process.exit(bad ? 1 : 0);
