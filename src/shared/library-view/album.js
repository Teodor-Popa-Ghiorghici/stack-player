/* An album's page: its tracks grouped by disc, each disc's and the whole album's length,
   and the formats it comes in ("FLAC 24/96", "MP3 320"). */

/** @typedef {import('../../contracts/library.js').Track} Track */

/**
 * @param {Track[]} tracks  in album order (the library's 'artist' or 'album' sort)
 * @returns {{disc: number, tracks: Track[], duration: number}[]}
 */
export function byDisc(tracks) {
  /** @type {Map<number, {disc: number, tracks: Track[], duration: number}>} */
  const m = new Map();
  for (const t of tracks) {
    const d = t.discNo || 1;
    const g = m.get(d) || { disc: d, tracks: [], duration: 0 };
    g.tracks.push(t);
    g.duration += t.duration || 0;
    m.set(d, g);
  }
  return [...m.values()].sort((a, b) => a.disc - b.disc);
}

/** "FLAC 24/96", "MP3", "AAC 2ch". @param {Track} t */
export function formatOf(t) {
  const codec = (t.codec || '').toUpperCase();
  if (!codec) return '';
  if (t.bitDepth && t.sampleRate) return `${codec} ${t.bitDepth}/${khz(t.sampleRate)}`;
  if (t.sampleRate && t.sampleRate !== 44100) return `${codec} ${khz(t.sampleRate)}`;
  return codec;
}
/** 44100 -> "44.1", 96000 -> "96" @param {number} hz */
const khz = (hz) => String(Math.round(hz / 100) / 10);

/** The formats of these tracks, most common first. @param {Track[]} tracks */
export function formats(tracks) {
  /** @type {Map<string, number>} */
  const n = new Map();
  for (const t of tracks) {
    const f = formatOf(t);
    if (f) n.set(f, (n.get(f) || 0) + 1);
  }
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([f]) => f);
}

/** Seconds as m:ss or h:mm:ss. @param {number} s */
export function clock(s) {
  if (!Number.isFinite(s) || s <= 0) return '0:00';
  const t = Math.round(s);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const q = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${q}` : `${m}:${q}`;
}

/** Seconds as whole hours and minutes, for "1 h 23 min" style labels. @param {number} s */
export const hoursMinutes = (s) => {
  const m = Math.round(Math.max(0, s) / 60);
  return { h: Math.floor(m / 60), m: m % 60 };
};
