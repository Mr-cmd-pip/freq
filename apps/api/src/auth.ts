import { and, eq, gt } from 'drizzle-orm';
import type { Db } from './db';
import { sessions, users } from './schema';

// Web Crypto only (no node:crypto): identical on Workers and Node. No password hashing exists: accounts are Spotify (or the offline demo).
const DAY = 86_400_000;
export const SESSION_TTL = 30 * DAY;
const enc = new TextEncoder();
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const rand = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map((x) => x.toString(16).padStart(2, '0')).join('');

export async function createSession(db: Db, userId: number, now = Date.now()): Promise<string> {
  const token = b64url(rand(32));
  await db.insert(sessions).values({ tokenHash: await sha(token), userId, expiresAt: now + SESSION_TTL }).run(); // only the hash is stored
  return token;
}
export async function destroySession(db: Db, token: string) { await db.delete(sessions).where(eq(sessions.tokenHash, await sha(token))).run(); }

export type User = typeof users.$inferSelect;
export const publicUser = (u: User) => ({ id: u.id, displayName: u.displayName, // linked = we hold a usable refresh token; after a revoked/failed refresh this goes false so the UI offers "Connect Spotify" again
  spotifyLinked: !!u.spotifyId && !!u.spotifyRefreshEnc });

export function bearer(req: Request): string | null {
  const h = req.headers.get('authorization');
  return h?.startsWith('Bearer ') ? h.slice(7) : null;
}
export async function userFromRequest(db: Db, req: Request, now = Date.now()): Promise<User | null> {
  const t = bearer(req); if (!t) return null;
  const row = await db.select({ u: users }).from(sessions).innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, await sha(t)), gt(sessions.expiresAt, now))).get();
  return row?.u ?? null;
}

/** AES-256-GCM (Web Crypto) for the stored Spotify refresh token. Key = SHA-256(secret). */
const aesKey = async (secret: string) => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode(secret)), 'AES-GCM', false, ['encrypt', 'decrypt']);
export async function encrypt(secret: string, plain: string): Promise<string> {
  const iv = rand(12), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(secret), enc.encode(plain)));
  return `${b64url(iv)}.${b64url(ct)}`; // ct includes the auth tag
}
export async function decrypt(secret: string, blob: string): Promise<string> {
  const [iv, ct] = blob.split('.').map(unb64url) as [Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>];
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await aesKey(secret), ct));
}
