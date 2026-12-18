import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  spotifyId: text('spotify_id').unique(),
  /** AES-GCM encrypted with SESSION_SECRET. Never sent to the browser. */
  spotifyRefreshEnc: text('spotify_refresh_enc'),
  displayName: text('display_name').notNull(),
  createdAt: integer('created_at').notNull(),
});
export const sessions = sqliteTable('sessions', {
  tokenHash: text('token_hash').primaryKey(), // sha256 of the bearer token; the raw token is never stored
  userId: integer('user_id').notNull(),
  expiresAt: integer('expires_at').notNull(),
});
export const likes = sqliteTable('likes', {
  userId: integer('user_id').notNull(), trackId: text('track_id').notNull(), json: text('json').notNull(), addedAt: integer('added_at').notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.trackId] })]);
export const savedAlbums = sqliteTable('saved_albums', {
  userId: integer('user_id').notNull(), albumId: text('album_id').notNull(), json: text('json').notNull(), addedAt: integer('added_at').notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.albumId] })]);
export const playlists = sqliteTable('playlists', {
  id: integer('id').primaryKey({ autoIncrement: true }), userId: integer('user_id').notNull(), name: text('name').notNull(),
  createdAt: integer('created_at').notNull(), updatedAt: integer('updated_at').notNull(),
});
export const playlistItems = sqliteTable('playlist_items', {
  id: integer('id').primaryKey({ autoIncrement: true }), playlistId: integer('playlist_id').notNull(), position: integer('position').notNull(),
  trackId: text('track_id').notNull(), json: text('json').notNull(),
});
export const history = sqliteTable('history', {
  id: integer('id').primaryKey({ autoIncrement: true }), userId: integer('user_id').notNull(), trackId: text('track_id').notNull(),
  json: text('json').notNull(), playedAt: integer('played_at').notNull(),
});

/** Source of truth for migrations/0001_init.sql (a test keeps them identical). One statement per line: D1's exec() needs that. */
export const DDL = [
  `CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, spotify_id TEXT UNIQUE, spotify_refresh_enc TEXT, display_name TEXT NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS likes (user_id INTEGER NOT NULL, track_id TEXT NOT NULL, json TEXT NOT NULL, added_at INTEGER NOT NULL, PRIMARY KEY (user_id, track_id))`,
  `CREATE TABLE IF NOT EXISTS saved_albums (user_id INTEGER NOT NULL, album_id TEXT NOT NULL, json TEXT NOT NULL, added_at INTEGER NOT NULL, PRIMARY KEY (user_id, album_id))`,
  `CREATE TABLE IF NOT EXISTS playlists (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, name TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS playlist_items (id INTEGER PRIMARY KEY AUTOINCREMENT, playlist_id INTEGER NOT NULL, position INTEGER NOT NULL, track_id TEXT NOT NULL, json TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_playlist_items ON playlist_items (playlist_id, position)`,
  `CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, track_id TEXT NOT NULL, json TEXT NOT NULL, played_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_history ON history (user_id, played_at)`,
];
