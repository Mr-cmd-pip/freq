import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { eq } from 'drizzle-orm';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { DDL } from './schema';

export const cacheTable = sqliteTable('cache', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  expiresAt: integer('expires_at').notNull(),
});

// shortcut: tables are created with IF NOT EXISTS at boot instead of drizzle-kit migrations; add migrations before the first schema change in production.
export function openDb(path = ':memory:') {
  const sqlite = new Database(path);
  sqlite.pragma('journal_mode = WAL');
  sqlite.exec('CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires_at INTEGER NOT NULL)');
  for (const sql of DDL) sqlite.exec(sql);
  return drizzle(sqlite);
}
export type Db = ReturnType<typeof openDb>;

export interface Cache {
  wrap<T>(key: string, ttlMs: number | ((v: T) => number), fn: () => Promise<T>, fresh?: boolean): Promise<T>;
}

/** TTL cache in the DB. Failed fetches are never cached. */
export function createCache(db: Db, now: () => number = Date.now): Cache {
  return {
    async wrap<T>(key: string, ttlMs: number | ((v: T) => number), fn: () => Promise<T>, fresh = false): Promise<T> {
      const hit = db.select().from(cacheTable).where(eq(cacheTable.key, key)).get();
      if (!fresh && hit && hit.expiresAt > now()) return JSON.parse(hit.value) as T;
      const value = await fn();
      const exp = now() + (typeof ttlMs === 'function' ? ttlMs(value) : ttlMs);
      db.insert(cacheTable).values({ key, value: JSON.stringify(value), expiresAt: exp })
        .onConflictDoUpdate({ target: cacheTable.key, set: { value: JSON.stringify(value), expiresAt: exp } }).run();
      return value;
    },
  };
}
