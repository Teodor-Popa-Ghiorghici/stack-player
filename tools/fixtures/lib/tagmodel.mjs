/* The roadmap's full tag model (album artist, disc, composer, conductor, BPM, key, mood,
   comment, label, ISRC, compilation, sort names, ReplayGain, lyrics) and how each field is
   spelled in Vorbis comments (FLAC, Ogg, Opus), ID3v2.4 (MP3) and ffmpeg's MP4 keys. */

/**
 * @typedef {object} Tags
 * @property {string} title @property {string} artist @property {string} album
 * @property {string} [albumArtist] @property {number} [trackNo] @property {number} [trackTotal]
 * @property {number} [discNo] @property {number} [discTotal] @property {string} [date]
 * @property {string} [genre] @property {string} [composer] @property {string} [conductor]
 * @property {number} [bpm] @property {string} [key] @property {string} [mood]
 * @property {string} [comment] @property {string} [label] @property {string} [isrc]
 * @property {boolean} [compilation] @property {string} [artistSort] @property {string} [albumSort]
 * @property {string} [albumArtistSort] @property {string} [titleSort]
 * @property {{trackGain: number, trackPeak: number, albumGain?: number, albumPeak?: number}} [replayGain]
 * @property {string} [lyrics]  plain or LRC text
 */

const gain = (/** @type {number} */ g) => `${g >= 0 ? '+' : ''}${g.toFixed(2)} dB`;
const peak = (/** @type {number} */ p) => p.toFixed(6);

/** @param {Tags} t @returns {[string, string][]} Vorbis comment fields, in a stable order */
export function toVorbis(t) {
  /** @type {[string, unknown][]} */
  const f = [
    ['TITLE', t.title], ['ARTIST', t.artist], ['ALBUM', t.album], ['ALBUMARTIST', t.albumArtist],
    ['TRACKNUMBER', t.trackNo], ['TRACKTOTAL', t.trackTotal], ['DISCNUMBER', t.discNo],
    ['DISCTOTAL', t.discTotal], ['DATE', t.date], ['GENRE', t.genre], ['COMPOSER', t.composer],
    ['CONDUCTOR', t.conductor], ['BPM', t.bpm], ['INITIALKEY', t.key], ['MOOD', t.mood],
    ['COMMENT', t.comment], ['LABEL', t.label], ['ISRC', t.isrc],
    ['COMPILATION', t.compilation === undefined ? undefined : t.compilation ? '1' : '0'],
    ['ARTISTSORT', t.artistSort], ['ALBUMSORT', t.albumSort],
    ['ALBUMARTISTSORT', t.albumArtistSort], ['TITLESORT', t.titleSort],
    ...rg(t), ['LYRICS', t.lyrics],
  ]; // prettier-ignore
  return /** @type {[string, string][]} */ (f.filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]));
}

/** @param {Tags} t @returns {[string, string][]} */
function rg(t) {
  const r = t.replayGain;
  if (!r) return [];
  /** @type {[string, string][]} */
  const out = [
    ['REPLAYGAIN_TRACK_GAIN', gain(r.trackGain)],
    ['REPLAYGAIN_TRACK_PEAK', peak(r.trackPeak)],
  ];
  if (r.albumGain !== undefined) out.push(['REPLAYGAIN_ALBUM_GAIN', gain(r.albumGain)]);
  if (r.albumPeak !== undefined) out.push(['REPLAYGAIN_ALBUM_PEAK', peak(r.albumPeak)]);
  return out;
}

/**
 * @param {Tags} t
 * @returns {{id: string, text?: string, desc?: string}[]}  text frames, TXXX (desc) and COMM
 */
export function toId3(t) {
  const of = (/** @type {number | undefined} */ n, /** @type {number | undefined} */ total) =>
    n === undefined ? undefined : total ? `${n}/${total}` : String(n);
  /** @type {[string, unknown][]} */
  const f = [
    ['TIT2', t.title], ['TPE1', t.artist], ['TALB', t.album], ['TPE2', t.albumArtist],
    ['TRCK', of(t.trackNo, t.trackTotal)], ['TPOS', of(t.discNo, t.discTotal)], ['TDRC', t.date],
    ['TCON', t.genre], ['TCOM', t.composer], ['TPE3', t.conductor], ['TBPM', t.bpm],
    ['TKEY', t.key], ['TMOO', t.mood], ['TPUB', t.label], ['TSRC', t.isrc],
    ['TCMP', t.compilation === undefined ? undefined : t.compilation ? '1' : '0'],
    ['TSOP', t.artistSort], ['TSOA', t.albumSort], ['TSO2', t.albumArtistSort], ['TSOT', t.titleSort],
  ]; // prettier-ignore
  /** @type {{id: string, text?: string, desc?: string}[]} */
  const out = f.filter(([, v]) => v !== undefined).map(([id, v]) => ({ id, text: String(v) }));
  for (const [k, v] of rg(t)) out.push({ id: 'TXXX', desc: k, text: v });
  if (t.comment !== undefined) out.push({ id: 'COMM', desc: '', text: t.comment });
  return out;
}

/** ffmpeg -metadata keys its MP4 muxer writes to iTunes atoms. @param {Tags} t @returns {string[]} */
export function toMp4Args(t) {
  /** @type {[string, unknown][]} */
  const f = [
    ['title', t.title], ['artist', t.artist], ['album', t.album], ['album_artist', t.albumArtist],
    ['track', t.trackNo === undefined ? undefined : `${t.trackNo}/${t.trackTotal ?? 0}`],
    ['disc', t.discNo === undefined ? undefined : `${t.discNo}/${t.discTotal ?? 0}`],
    ['date', t.date], ['genre', t.genre], ['composer', t.composer], ['comment', t.comment],
    ['compilation', t.compilation ? '1' : undefined], ['sort_artist', t.artistSort],
    ['sort_album', t.albumSort], ['sort_album_artist', t.albumArtistSort], ['sort_name', t.titleSort],
    ['lyrics', t.lyrics],
  ]; // prettier-ignore
  return f.filter(([, v]) => v !== undefined).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]);
}
