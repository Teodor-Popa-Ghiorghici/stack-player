/* B26: analysis on the user's press: DR score, loudness, true peak and the fake-lossless
   cutoff per track, and the album's DR. Results are cached in <dir>/analysis.json by path,
   size and mtime, so a second look is instant and a changed file is measured again. */
import { readFile, writeFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { analyseFile } from './measure.js';
import { albumDr } from '../../../shared/analysis/dr.js';
export { ANALYSIS_METHODS } from './methods.js';

/** @typedef {import('../db.js').Db} Db */
/** @typedef {import('./measure.js').Analysis} Analysis */

/** @param {Db} db @param {{dir: string, ffmpeg?: string}} o */
export function analysisMethods(db, o) {
  const file = join(o.dir, 'analysis.json');
  /** @type {Record<string, {key: string, a: Analysis}> | null} */
  let cache = null;
  const load = async () => (cache ??= JSON.parse(await readFile(file, 'utf8').catch(() => '{}')));
  const row = db.prepare('SELECT id, path, sample_rate, lossless, codec FROM tracks WHERE id = ?');

  /** @param {string[]} ids @returns {Promise<{id: string, lossless: boolean, a: Analysis | null, error?: string}[]>} */
  async function anTracks(ids) {
    if (!o.ffmpeg) throw new Error('no decoder');
    const c = await load();
    const out = [];
    let dirty = false;
    for (const id of ids) {
      const r = /** @type {any} */ (row.get(Number(id)));
      if (!r) continue;
      const lossless = !!r.lossless || /^(flac|alac|wav|pcm|aiff|wavpack|ape)/i.test(r.codec || '');
      try {
        const st = await stat(r.path);
        const key = `${st.size}:${st.mtimeMs}`;
        let a = c[r.path]?.key === key ? c[r.path].a : null;
        if (!a) {
          a = await analyseFile(o.ffmpeg, r.path, r.sample_rate || 0);
          c[r.path] = { key, a };
          dirty = true;
        }
        out.push({ id: String(r.id), lossless, a: { ...a, transcoded: lossless && a.transcoded } });
      } catch (e) {
        out.push({ id: String(r.id), lossless, a: null, error: /** @type {Error} */ (e).message });
      }
    }
    if (dirty) await writeFile(file, JSON.stringify(c)).catch(() => {});
    return out;
  }

  return {
    anTracks,
    /** @param {string} albumKey */
    async anAlbum(albumKey) {
      const ids = /** @type {{id: number}[]} */ (db.prepare('SELECT id FROM tracks WHERE album_key = ? ORDER BY disc_no, track_no, path').all(albumKey)).map((x) => String(x.id));
      const tracks = await anTracks(ids);
      return { dr: albumDr(tracks.map((t) => t.a?.dr)), tracks };
    },
  };
}
