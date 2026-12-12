/* B12: the background loudness scan. Tracks with no gain tags (and scanned ones whose file
   changed since) are measured album by album in a worker thread and stored in library.db's
   `replaygain` table with source 'scan'; reads then give them `track.gain` like tagged
   ones. Files are never touched unless the user asks (r128Write). */
import { Worker } from 'node:worker_threads';
import { extname } from 'node:path';
import { groupAlbums, albumRows } from './plan.js';
import { writeFlacGain } from './flac-tags.js';

/** @typedef {import('./plan.js').Candidate} Candidate */

const PENDING = `SELECT t.id, t.path, t.album, t.album_key, t.fingerprint, t.sample_rate FROM tracks t
  LEFT JOIN replaygain g ON g.track_id = t.id
  WHERE g.track_id IS NULL OR (g.source = 'scan' AND g.fingerprint IS NOT t.fingerprint)
  ORDER BY t.album_key, t.disc_no, t.track_no, t.id`;

/**
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ffmpeg?: string, emit?: (event: any, data: any) => void, log?: (lvl: string, msg: string, data?: object) => void,
 *   busy?: () => Promise<unknown>}} o  busy: the library scan to wait for
 */
export function loudnessMethods(db, o = {}) {
  const emit = o.emit || (() => {});
  const log = o.log || (() => {});
  const put = db.prepare(`INSERT INTO replaygain (track_id, track_gain, track_peak, album_gain, album_peak, source, fingerprint, lufs, scanned)
    VALUES (?, ?, ?, ?, ?, 'scan', ?, ?, ?)
    ON CONFLICT(track_id) DO UPDATE SET track_gain = excluded.track_gain, track_peak = excluded.track_peak,
    album_gain = excluded.album_gain, album_peak = excluded.album_peak, fingerprint = excluded.fingerprint,
    lufs = excluded.lufs, scanned = excluded.scanned WHERE source = 'scan'`);
  /** @type {Promise<void> | null} */
  let running = null;
  let stop = false;
  let done = 0;
  let total = 0;
  /** @type {Worker | null} */
  let worker = null;
  /* the scan steps aside while the library is in use (search as you type, scrolling) */
  let touched = 0;
  const QUIET_MS = 1500;
  const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

  /** @param {Candidate[]} album @returns {Promise<Map<number, any>>} */
  function measureAlbum(album) {
    const w = (worker ??= new Worker(new URL('./worker.js', import.meta.url)));
    w.unref();
    return new Promise((resolve, reject) => {
      const got = new Map();
      /** @param {any} m */
      const on = (m) => {
        if (m.done) return w.off('message', on), w.removeAllListeners('error'), resolve(got);
        got.set(m.id, m.error ? new Error(m.error) : m.m);
        if (m.error) log('warn', 'loudness scan: unreadable file', { id: m.id, err: m.error });
      };
      w.on('message', on);
      /* a crashed worker is not reused: the next album starts a new one */
      w.once('error', (e) => ((worker = null), reject(e)));
      w.postMessage({ bin: o.ffmpeg, items: album.map((c) => ({ id: c.id, path: c.path, rate: c.sample_rate || 0 })) });
    });
  }

  async function run() {
    if (!o.ffmpeg) return void log('warn', 'loudness scan: no decoder');
    await o.busy?.().catch(() => null);
    const albums = groupAlbums(/** @type {any} */ (db.prepare(PENDING).all()));
    done = 0;
    total = albums.reduce((n, a) => n + a.length, 0);
    if (!total) return;
    const t0 = performance.now();
    let seconds = 0;
    emit('loudness', { done, total, phase: 'scan' });
    for (const album of albums) {
      while (!stop && Date.now() - touched < QUIET_MS) await sleep(250);
      if (stop) break;
      const measured = await measureAlbum(album);
      const now = Date.now();
      for (const r of albumRows(album, measured)) put.run(r.id, r.trackGain, r.trackPeak, r.albumGain, r.albumPeak, r.fingerprint, r.lufs, now);
      for (const m of measured.values()) if (!(m instanceof Error)) seconds += m.seconds;
      done += album.length;
      emit('loudness', { done, total, phase: 'scan' });
    }
    const ms = performance.now() - t0;
    log('info', 'loudness scan', { tracks: done, ms: Math.round(ms), realtime: ms ? Math.round(seconds / (ms / 1000)) : 0 });
    emit('loudness', { done, total, phase: 'done' });
    emit('changed', { added: 0, removed: 0, updated: done });
  }

  return {
    /** Starts (or joins) a scan of every track without gain; resolves when it ends. */
    r128Scan() {
      stop = false;
      running ??= run()
        .catch((e) => log('error', 'loudness scan failed', { err: String(e?.stack || e) }))
        .finally(() => (running = null));
      return running.then(() => ({ done, total }));
    },
    r128Stop() {
      stop = true;
    },
    /** Any other library call: the scan waits until the library has been quiet a moment. */
    r128Touch() {
      touched = Date.now();
    },
    r128Status: () => ({ running: !!running, done, total, pending: /** @type {any} */ (db.prepare(`SELECT COUNT(*) AS n FROM (${PENDING})`).get()).n }),
    /**
     * Writes the stored gain (tagged or measured) into the files, on the user's command.
     * FLAC only for now; other formats come back as skipped.
     * @param {string[]} ids
     */
    async r128Write(ids) {
      const get = db.prepare('SELECT t.path, g.track_gain, g.track_peak, g.album_gain, g.album_peak FROM tracks t JOIN replaygain g ON g.track_id = t.id WHERE t.id = ?');
      /** @type {{id: string, result: string}[]} */
      const out = [];
      for (const id of ids) {
        const r = /** @type {any} */ (get.get(Number(id)));
        if (!r || r.track_gain == null) out.push({ id, result: 'no-gain' });
        else if (extname(r.path).toLowerCase() !== '.flac') out.push({ id, result: 'unsupported' });
        else
          try {
            await writeFlacGain(r.path, { trackGain: r.track_gain, trackPeak: r.track_peak ?? 1, albumGain: r.album_gain, albumPeak: r.album_peak });
            out.push({ id, result: 'written' });
          } catch (e) {
            out.push({ id, result: `error: ${/** @type {Error} */ (e).message}` });
          }
      }
      return out;
    },
    async r128Close() {
      stop = true;
      await running;
      await worker?.terminate();
      worker = null;
    },
  };
}
