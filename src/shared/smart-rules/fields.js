/* What a smart playlist can ask about. Each field has a type (which decides its operators)
   and the SQL that reads it from a row of `tracks t`. Plays and ratings are joined by
   subquery, so a rule never multiplies rows. */

/** @typedef {'text' | 'number' | 'date' | 'set'} FieldType */
/** @typedef {{type: FieldType, sql: string, unit?: 'seconds' | 'stars'}} FieldDef */

/** @type {Record<string, FieldDef>} */
export const FIELDS = {
  title: { type: 'text', sql: 't.title' },
  artist: { type: 'text', sql: 't.artist' },
  album: { type: 'text', sql: 't.album' },
  albumArtist: { type: 'text', sql: 't.album_artist' },
  genre: { type: 'text', sql: "coalesce(t.genre, '')" },
  composer: { type: 'text', sql: "coalesce(json_extract(t.extra, '$.composer'), '')" },
  codec: { type: 'text', sql: "coalesce(t.codec, '')" },
  path: { type: 'text', sql: 't.path' },
  year: { type: 'number', sql: 't.year' },
  duration: { type: 'number', sql: 't.duration', unit: 'seconds' },
  sampleRate: { type: 'number', sql: 't.sample_rate' },
  bitDepth: { type: 'number', sql: 't.bit_depth' },
  rating: { type: 'number', sql: 'coalesce((SELECT r.stars FROM ratings r WHERE r.track_id = t.id), 0)', unit: 'stars' },
  plays: { type: 'number', sql: '(SELECT COUNT(*) FROM plays p WHERE p.track_id = t.id)' },
  lastPlayed: { type: 'date', sql: '(SELECT MAX(p.at) FROM plays p WHERE p.track_id = t.id)' },
  added: { type: 'date', sql: 't.added' },
  label: { type: 'set', sql: 'SELECT l.track_id FROM labels l WHERE l.label = ?' },
};

/** Operators by field type. `inLast`/`notInLast` take days; a date never set is "not in". */
export const OPS = /** @type {Record<FieldType, string[]>} */ ({
  text: ['is', 'isNot', 'contains', 'notContains', 'startsWith', 'endsWith'],
  number: ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'between'],
  date: ['inLast', 'notInLast', 'before', 'after'],
  set: ['has', 'hasNot'],
});

/** Sort keys a smart playlist can use: the SQL terms of each, in order. */
export const SORTS = /** @type {Record<string, string[]>} */ ({
  random: [],
  title: ['t.sort_title'],
  artist: ['t.sort_artist', 't.sort_album', 't.disc_no', 't.track_no'],
  album: ['t.sort_album', 't.album_key', 't.disc_no', 't.track_no'],
  year: ['t.year'],
  added: ['t.added'],
  duration: ['t.duration'],
  rating: [FIELDS.rating.sql],
  plays: [FIELDS.plays.sql],
  lastPlayed: [`coalesce(${FIELDS.lastPlayed.sql}, 0)`],
});

export const FIELD_IDS = Object.keys(FIELDS);
export const SORT_IDS = Object.keys(SORTS);
