/* The one tag model every format reader fills. Readers translate their native keys to
   the Vorbis-comment style names below and call setField, so the meaning of "DATE" or
   "REPLAYGAIN_TRACK_GAIN" lives in one place. */

/**
 * @typedef {object} Picture
 * @property {number} type        ID3/FLAC picture type; 3 = front cover
 * @property {string} mime
 * @property {Uint8Array} data
 */
/** @typedef {{ms: number, text: string}} SyncedLine */
/**
 * @typedef {object} Tech
 * @property {string} container   'mp3' | 'flac' | 'ogg' | 'mp4' | 'wav' | 'aiff' | 'wavpack' | 'ape'
 * @property {string} codec       'mp3' | 'flac' | 'vorbis' | 'opus' | 'aac' | 'alac' | 'pcm' | ...
 * @property {boolean} lossless
 * @property {number} duration    seconds, from headers only
 * @property {number} [sampleRate]
 * @property {number} [bitDepth]
 * @property {number} [channels]
 * @property {number} [bitrate]   bits per second (average)
 * @property {{delay: number, padding: number}} [gapless]  encoder delay/padding in samples
 */
/**
 * @typedef {object} Tags
 * @property {string} [title]
 * @property {string} [artist]
 * @property {string} [album]
 * @property {string} [albumArtist]
 * @property {number} [trackNo]
 * @property {number} [trackTotal]
 * @property {number} [discNo]
 * @property {number} [discTotal]
 * @property {number} [year]
 * @property {string} [date]
 * @property {string} [genre]
 * @property {string} [composer]
 * @property {string} [conductor]
 * @property {number} [bpm]
 * @property {string} [key]
 * @property {string} [mood]
 * @property {string} [comment]
 * @property {string} [label]
 * @property {string} [isrc]
 * @property {boolean} [compilation]
 * @property {{title?: string, artist?: string, album?: string, albumArtist?: string, composer?: string}} sort
 * @property {{trackGain?: number, trackPeak?: number, albumGain?: number, albumPeak?: number}} gain
 * @property {{text?: string, synced?: SyncedLine[]}} lyrics
 * @property {Picture[]} pictures
 * @property {string[]} formats    tag formats found: 'id3v2.4', 'vorbis', 'apev2', 'mp4', ...
 */

/** @returns {Tags} */
export const emptyTags = () => ({ sort: {}, gain: {}, lyrics: {}, pictures: [], formats: [] });

const TEXT = /** @type {const} */ ({
  TITLE: 'title',
  ARTIST: 'artist',
  ALBUM: 'album',
  ALBUMARTIST: 'albumArtist',
  'ALBUM ARTIST': 'albumArtist',
  ALBUM_ARTIST: 'albumArtist',
  GENRE: 'genre',
  COMPOSER: 'composer',
  CONDUCTOR: 'conductor',
  KEY: 'key',
  INITIALKEY: 'key',
  MOOD: 'mood',
  COMMENT: 'comment',
  DESCRIPTION: 'comment',
  LABEL: 'label',
  ORGANIZATION: 'label',
  PUBLISHER: 'label',
  ISRC: 'isrc',
});
const SORT = /** @type {const} */ ({
  TITLESORT: 'title',
  ARTISTSORT: 'artist',
  ALBUMSORT: 'album',
  ALBUMARTISTSORT: 'albumArtist',
  COMPOSERSORT: 'composer',
});
const GAIN = /** @type {const} */ ({
  REPLAYGAIN_TRACK_GAIN: 'trackGain',
  REPLAYGAIN_TRACK_PEAK: 'trackPeak',
  REPLAYGAIN_ALBUM_GAIN: 'albumGain',
  REPLAYGAIN_ALBUM_PEAK: 'albumPeak',
});
/* text fields that may repeat (several artists): joined, first value stays first */
const MULTI = new Set(['artist', 'genre', 'composer', 'albumArtist', 'conductor', 'mood']);

/** @param {string} v "3", "3/12", " 03 " @returns {[number | undefined, number | undefined]} */
export function numberPair(v) {
  const m = /^\s*(\d+)\s*(?:\/\s*(\d+))?/.exec(v);
  if (!m) return [undefined, undefined];
  return [Number(m[1]) || undefined, m[2] ? Number(m[2]) || undefined : undefined];
}

/** @param {string} v "-6.54 dB", "+1.2", "0.988" @returns {number | undefined} */
export function gainNumber(v) {
  const m = /^\s*([+-]?\d+(?:[.,]\d+)?)/.exec(v);
  return m ? Number(m[1].replace(',', '.')) : undefined;
}

/** @param {string} v @returns {number | undefined} */
export function yearOf(v) {
  const m = /(\d{4})/.exec(v);
  return m ? Number(m[1]) : undefined;
}

/**
 * Applies one Vorbis-style key/value to the model. Unknown keys are ignored.
 * @param {Tags} t
 * @param {string} rawKey
 * @param {string} value
 */
export function setField(t, rawKey, value) {
  const key = rawKey.trim().toUpperCase();
  const v = value.replace(/\0+$/, '').trim();
  if (!v) return;
  const tk = /** @type {Record<string, keyof Tags>} */ (TEXT)[key];
  if (tk) {
    const cur = /** @type {string | undefined} */ (t[tk]);
    if (cur == null) /** @type {any} */ (t)[tk] = v;
    else if (MULTI.has(tk) && !cur.split('; ').includes(v)) /** @type {any} */ (t)[tk] = `${cur}; ${v}`;
    return;
  }
  const sk = /** @type {Record<string, string>} */ (SORT)[key];
  if (sk) {
    /** @type {any} */ (t.sort)[sk] ??= v;
    return;
  }
  const gk = /** @type {Record<string, string>} */ (GAIN)[key];
  if (gk) {
    const n = gainNumber(v);
    if (n != null && Number.isFinite(n)) /** @type {any} */ (t.gain)[gk] ??= n;
    return;
  }
  switch (key) {
    case 'TRACKNUMBER':
    case 'TRACK': {
      const [n, total] = numberPair(v);
      t.trackNo ??= n;
      t.trackTotal ??= total;
      return;
    }
    case 'DISCNUMBER':
    case 'DISC': {
      const [n, total] = numberPair(v);
      t.discNo ??= n;
      t.discTotal ??= total;
      return;
    }
    case 'TRACKTOTAL':
    case 'TOTALTRACKS':
      t.trackTotal ??= numberPair(v)[0];
      return;
    case 'DISCTOTAL':
    case 'TOTALDISCS':
      t.discTotal ??= numberPair(v)[0];
      return;
    case 'DATE':
    case 'YEAR':
    case 'ORIGINALDATE':
      if (key === 'ORIGINALDATE' && t.date) return;
      t.date ??= v;
      t.year ??= yearOf(v);
      return;
    case 'BPM':
    case 'TEMPO': {
      const n = Number.parseFloat(v);
      if (n > 0) t.bpm ??= Math.round(n);
      return;
    }
    case 'COMPILATION':
      t.compilation ??= /^(1|true|yes)$/i.test(v);
      return;
    case 'LYRICS':
    case 'UNSYNCEDLYRICS':
    case 'UNSYNCED LYRICS':
      t.lyrics.text ??= v;
      return;
  }
}

/** @param {Tags} t @param {string} format */
export function addFormat(t, format) {
  if (!t.formats.includes(format)) t.formats.push(format);
}

/** Fills fields that `into` lacks from `from` (a secondary tag such as APEv2 or ID3v1). */
/** @param {Tags} into @param {Tags} from */
export function mergeMissing(into, from) {
  for (const [k, v] of Object.entries(from)) {
    if (k === 'sort' || k === 'gain' || k === 'lyrics')
      for (const [k2, v2] of Object.entries(v)) /** @type {any} */ (into)[k][k2] ??= v2;
    else if (k === 'pictures') {
      if (!into.pictures.length) into.pictures.push(...from.pictures);
    } else if (k === 'formats') for (const f of from.formats) addFormat(into, f);
    else /** @type {any} */ (into)[k] ??= v;
  }
}
