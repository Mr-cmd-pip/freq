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
}

/** TTL cache in the DB. Failed fetches are never cached. */
export function createCache(db: Db, now: () => number = Date.now): Cache {
  return {
    async wrap<T>(key: string, ttlMs: number | ((v: T) => number), fn: () => Promise<T>, fresh = false): Promise<T> {
      const hit = await db.select().from(cacheTable).where(eq(cacheTable.key, key)).get();
      if (!fresh && hit && hit.expiresAt > now()) return JSON.parse(hit.value) as T;
      const value = await fn();
      const exp = now() + (typeof ttlMs === 'function' ? ttlMs(value) : ttlMs);
      await db.insert(cacheTable).values({ key, value: JSON.stringify(value), expiresAt: exp })
        .onConflictDoUpdate({ target: cacheTable.key, set: { value: JSON.stringify(value), expiresAt: exp } }).run();
      return value;
    },
  };
}
