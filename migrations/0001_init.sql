-- generated from DDL in apps/api/src/schema.ts (kept identical by apps/api/test/migration.test.ts)
CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, spotify_id TEXT UNIQUE, spotify_refresh_enc TEXT, display_name TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS likes (user_id INTEGER NOT NULL, track_id TEXT NOT NULL, json TEXT NOT NULL, added_at INTEGER NOT NULL, PRIMARY KEY (user_id, track_id));
CREATE TABLE IF NOT EXISTS saved_albums (user_id INTEGER NOT NULL, album_id TEXT NOT NULL, json TEXT NOT NULL, added_at INTEGER NOT NULL, PRIMARY KEY (user_id, album_id));
CREATE TABLE IF NOT EXISTS playlists (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, name TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS playlist_items (id INTEGER PRIMARY KEY AUTOINCREMENT, playlist_id INTEGER NOT NULL, position INTEGER NOT NULL, track_id TEXT NOT NULL, json TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_playlist_items ON playlist_items (playlist_id, position);
CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, track_id TEXT NOT NULL, json TEXT NOT NULL, played_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_history ON history (user_id, played_at);
