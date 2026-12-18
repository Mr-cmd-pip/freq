import { eq } from 'drizzle-orm';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const cacheTable = sqliteTable('cache', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  expiresAt: integer('expires_at').notNull(),
});

/** D1 through drizzle-orm/d1 (async). Everything awaits every query; D1 has no interactive transactions, so no db.transaction anywhere. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = BaseSQLiteDatabase<'async', any, any>;

export interface Cache {
  wrap<T>(key: string, ttlMs: number | ((v: T) => number), fn: () => Promise<T>, fresh?: boolean): Promise<T>;
  /** Like `wrap`, but if `fn` fails and a saved copy younger than `staleMs` past its expiry exists, return that (flagged stale) instead of failing. */
  wrapStale<T>(key: string, ttlMs: number | ((v: T) => number), fn: () => Promise<T>, staleMs: number): Promise<{ value: T; stale: boolean }>;
}

export const isAbort = (e: unknown) => (e as { name?: string } | null)?.name === 'AbortError';

/** TTL cache in the DB. Failed fetches are never cached. */
export function createCache(db: Db, now: () => number = Date.now): Cache {
  const read = (key: string) => db.select().from(cacheTable).where(eq(cacheTable.key, key)).get();
  const store = async (key: string, value: unknown, exp: number) => { await db.insert(cacheTable).values({ key, value: JSON.stringify(value), expiresAt: exp })
    .onConflictDoUpdate({ target: cacheTable.key, set: { value: JSON.stringify(value), expiresAt: exp } }).run(); };
  const ttlOf = <T>(ttlMs: number | ((v: T) => number), v: T) => (typeof ttlMs === 'function' ? ttlMs(v) : ttlMs);
  return {
    async wrap<T>(key: string, ttlMs: number | ((v: T) => number), fn: () => Promise<T>, fresh = false): Promise<T> {
      const hit = await read(key);
      if (!fresh && hit && hit.expiresAt > now()) return JSON.parse(hit.value) as T;
      const value = await fn();
      await store(key, value, now() + ttlOf(ttlMs, value));
      return value;
    },
    async wrapStale<T>(key: string, ttlMs: number | ((v: T) => number), fn: () => Promise<T>, staleMs: number) {
      const hit = await read(key);
      if (hit && hit.expiresAt > now()) return { value: JSON.parse(hit.value) as T, stale: false };
      try {
        const value = await fn();
        await store(key, value, now() + ttlOf(ttlMs, value));
        return { value, stale: false };
      } catch (e) {
        if (isAbort(e)) throw e;   // the caller left: neither serve a stale copy nor treat it as a provider failure
        if (hit && now() - hit.expiresAt < staleMs) return { value: JSON.parse(hit.value) as T, stale: true };
        throw e;
      }
    },
  };
}
