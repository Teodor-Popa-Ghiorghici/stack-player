/* Versioned migrations for library.db. Append new steps; never edit a shipped one.
   PRAGMA user_version holds the number of steps applied. */

/** @type {string[]} */
export const MIGRATIONS = [
  /* 1: the catalogue */
  `
  CREATE TABLE roots (
    path TEXT PRIMARY KEY,
    added INTEGER NOT NULL,
    scanned INTEGER
  );
  CREATE TABLE folders (
    path TEXT PRIMARY KEY,
    parent TEXT,
    name TEXT NOT NULL,
    root TEXT NOT NULL,
    cover_id TEXT
  );
  CREATE INDEX folders_parent ON folders(parent);
  CREATE TABLE covers (
    id TEXT PRIMARY KEY,           -- sha1 of the image bytes
    mime TEXT NOT NULL,
    file TEXT NOT NULL,            -- original, inside <userData>/covers/
    source TEXT NOT NULL           -- 'embedded' | 'folder'
  );
  CREATE TABLE tracks (
    -- AUTOINCREMENT: a deleted track's id is never reused, so a stale id in a queue or
    -- playlist cannot silently point at another track
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    path TEXT NOT NULL UNIQUE,
    folder TEXT NOT NULL,
    size INTEGER NOT NULL,
    mtime REAL NOT NULL,
    fingerprint TEXT NOT NULL,
    title TEXT NOT NULL,
    artist TEXT NOT NULL,
    album TEXT NOT NULL,
    album_artist TEXT NOT NULL,
    album_key TEXT NOT NULL,
    artist_key TEXT NOT NULL,
    track_no INTEGER,
    disc_no INTEGER,
    year INTEGER,
    genre TEXT,
    duration REAL NOT NULL,
    codec TEXT,
    container TEXT,
    lossless INTEGER,
    sample_rate INTEGER,
    bit_depth INTEGER,
    channels INTEGER,
    bitrate INTEGER,
    cover_id TEXT,
    extra TEXT NOT NULL DEFAULT '{}',   -- JSON: composer, bpm, key, sort names, gapless ...
    sort_title TEXT NOT NULL,
    sort_artist TEXT NOT NULL,
    sort_album TEXT NOT NULL,
    added INTEGER NOT NULL,
    updated INTEGER NOT NULL
  );
  CREATE INDEX tracks_folder ON tracks(folder);
  CREATE INDEX tracks_album ON tracks(album_key, disc_no, track_no);
  CREATE INDEX tracks_artist ON tracks(artist_key, sort_album);
  CREATE INDEX tracks_fp ON tracks(fingerprint);
  CREATE INDEX tracks_sort_title ON tracks(sort_title);
  CREATE INDEX tracks_added ON tracks(added);
  CREATE TABLE albums (
    key TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    artist TEXT NOT NULL,
    artist_key TEXT NOT NULL,
    year INTEGER,
    track_count INTEGER NOT NULL,
    duration REAL NOT NULL,
    cover_id TEXT,
    sort TEXT NOT NULL
  );
  CREATE INDEX albums_artist ON albums(artist_key, sort);
  CREATE INDEX albums_sort ON albums(sort);
  CREATE TABLE artists (
    key TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    album_count INTEGER NOT NULL,
    track_count INTEGER NOT NULL,
    sort TEXT NOT NULL
  );
  CREATE INDEX artists_sort ON artists(sort);
  CREATE TABLE replaygain (
    track_id INTEGER PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE,
    track_gain REAL, track_peak REAL, album_gain REAL, album_peak REAL,
    source TEXT NOT NULL DEFAULT 'tags'   -- 'tags' now; 'scan' when B12 measures
  );
  CREATE TABLE lyrics_refs (
    track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,                   -- 'embedded' | 'embedded-synced' | 'lrc' | 'user'
    ref TEXT NOT NULL,                    -- text or JSON for embedded, a path for files
    PRIMARY KEY (track_id, kind)
  );
  -- plays and ratings follow the track id, which survives moves and tag edits
  CREATE TABLE plays (
    id INTEGER PRIMARY KEY,
    track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    at INTEGER NOT NULL,
    ms INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX plays_track ON plays(track_id, at);
  CREATE TABLE ratings (
    track_id INTEGER PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE,
    stars INTEGER NOT NULL CHECK (stars BETWEEN 0 AND 5),
    at INTEGER NOT NULL
  );
  -- folded text, trigram-indexed: substring search in any script, accents ignored
  CREATE VIRTUAL TABLE search USING fts5(text, kind UNINDEXED, ref UNINDEXED, tokenize = 'trigram');
  `,
  /* 2 (B10): labels, the user's info edits (kept by track id across rescans), and indexes
     for the genre and year views */
  `
  CREATE TABLE labels (
    track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    PRIMARY KEY (track_id, label)
  );
  CREATE INDEX labels_label ON labels(label);
  CREATE TABLE edits (
    track_id INTEGER PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE,
    fields TEXT NOT NULL                  -- JSON: the InfoFields the user set (edits.js)
  );
  CREATE INDEX tracks_genre ON tracks(genre);
  CREATE INDEX tracks_year ON tracks(year);
  `,
  /* 3 (B16): playlists and their folders (kind 'folder'), smart playlists (rules as JSON,
     evaluated by src/shared/smart-rules), items by track id, the resume point of long
     tracks, and a time index for the listening log */
  `
  CREATE TABLE playlists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    parent INTEGER REFERENCES playlists(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('list', 'smart', 'folder')),
    name TEXT NOT NULL,
    pos REAL NOT NULL DEFAULT 0,
    rules TEXT,
    seed INTEGER NOT NULL DEFAULT 0,
    created INTEGER NOT NULL,
    updated INTEGER NOT NULL
  );
  CREATE INDEX playlists_parent ON playlists(parent, pos);
  CREATE TABLE playlist_items (
    id INTEGER PRIMARY KEY,
    playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
    pos INTEGER NOT NULL,
    track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE
  );
  CREATE INDEX playlist_items_list ON playlist_items(playlist_id, pos);
  CREATE INDEX playlist_items_track ON playlist_items(track_id);
  CREATE TABLE resume (
    track_id INTEGER PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE,
    pos REAL NOT NULL,
    at INTEGER NOT NULL
  );
  CREATE INDEX plays_at ON plays(at);
  `,
  /* 4 (B12): measured loudness (source 'scan'): the track fingerprint it was measured at,
     so a changed file is measured again, the integrated loudness and when */
  `
  ALTER TABLE replaygain ADD COLUMN fingerprint TEXT;
  ALTER TABLE replaygain ADD COLUMN lufs REAL;
  ALTER TABLE replaygain ADD COLUMN scanned INTEGER;
  `,
  /* 5 (B26): per-album extras the listener sets: liner notes and a chosen cover, kept
     across rescans (rebuildAggregates lays the cover back on) */
  `
  CREATE TABLE album_extras (
    key TEXT PRIMARY KEY,
    notes TEXT,
    cover_id TEXT,
    updated INTEGER NOT NULL
  );
  `,
];
