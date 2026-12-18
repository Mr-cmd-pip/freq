import { createCipheriv, createDecipheriv, createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { and, eq, gt } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from './db';
import { sessions, users } from './schema';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const DAY = 86_400_000;
export const SESSION_TTL = 30 * DAY;

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('base64')}$${(await scrypt(pw, salt, 64)).toString('base64')}`;
}
export async function verifyPassword(pw: string, stored: string | null): Promise<boolean> {
  // always do the work, even for unknown users, so response time doesn't reveal which emails exist
  const [, saltB64, hashB64] = (stored ?? 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$' + 'A'.repeat(86) + '==').split('$');
  const expected = Buffer.from(hashB64!, 'base64');
  const got = await scrypt(pw, Buffer.from(saltB64!, 'base64'), expected.length);
  return !!stored && got.length === expected.length && timingSafeEqual(got, expected);
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
export function createSession(db: Db, userId: number, now = Date.now()): string {
  const token = randomBytes(32).toString('base64url');
  db.insert(sessions).values({ tokenHash: sha(token), userId, expiresAt: now + SESSION_TTL }).run();
  return token;
}
export function destroySession(db: Db, token: string) { db.delete(sessions).where(eq(sessions.tokenHash, sha(token))).run(); }

export type User = typeof users.$inferSelect;
export const publicUser = (u: User) => ({ id: u.id, email: u.email, displayName: u.displayName, spotifyLinked: !!u.spotifyId });

export function bearer(req: FastifyRequest): string | null {
  const h = req.headers.authorization;
  return h?.startsWith('Bearer ') ? h.slice(7) : null;
}
export function userFromRequest(db: Db, req: FastifyRequest, now = Date.now()): User | null {
  const t = bearer(req); if (!t) return null;
  const row = db.select({ u: users }).from(sessions).innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, sha(t)), gt(sessions.expiresAt, now))).get();
  return row?.u ?? null;
}
export function requireUser(db: Db, req: FastifyRequest, reply: FastifyReply): User | null {
  const u = userFromRequest(db, req);
  if (!u) reply.code(401).send({ error: 'Please sign in.' });
  return u;
}

/** Fixed-window limiter for credential endpoints. In-memory: per-process, fine for one instance; use Redis if you scale out. */
export function createLimiter(max: number, windowMs: number, now: () => number = Date.now) {
  const hits = new Map<string, { n: number; reset: number }>();
  return (key: string): boolean => {
    const t = now(), h = hits.get(key);
    if (!h || h.reset <= t) { hits.set(key, { n: 1, reset: t + windowMs }); if (hits.size > 5000) for (const [k, v] of hits) if (v.reset <= t) hits.delete(k); return true; }
    return ++h.n <= max;
  };
}

/** AES-256-GCM for the stored Spotify refresh token. */
const key = (secret: string) => createHash('sha256').update(secret).digest();
export function encrypt(secret: string, plain: string): string {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(secret), iv), ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), ct].map((b) => b.toString('base64url')).join('.');
}
export function decrypt(secret: string, enc: string): string {
  const [iv, tag, ct] = enc.split('.').map((p) => Buffer.from(p, 'base64url')) as [Buffer, Buffer, Buffer];
  const d = createDecipheriv('aes-256-gcm', key(secret), iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]).toString('utf8');
}
