/* B26: the batch tag editor's service side. tagPlan shows what a change does to each file;
   tagWrite writes real tags into FLAC and MP3 files (only on the user's press) and keeps the
   old tag bytes in <dir>/tag-undo/<batch>.json; tagUndo puts them back while the file still
   holds the tag we wrote. Changed files are read again by a library scan afterwards. */
import { mkdir, readFile, writeFile, readdir, unlink, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { planChanges, writable } from '../../../shared/tag-edit/plan.js';
import { writeTags, replaceRegion } from './files.js';
export { TAG_METHODS } from './methods.js';

/** @typedef {import('../db.js').Db} Db */
const KEEP_BATCHES = 20;

/** @param {Db} db @param {{dir: string, rescan: () => Promise<unknown>, now?: () => number}} o */
export function tagMethods(db, o) {
  const undoDir = join(o.dir, 'tag-undo');
  const now = o.now || Date.now;
  const row = db.prepare('SELECT id, path, title, artist, album, album_artist, track_no, disc_no, year, genre, extra FROM tracks WHERE id = ?');
  /** @param {string[]} ids */
  const inputs = (ids) =>
    ids.map((id) => /** @type {any} */ (row.get(Number(id)))).filter(Boolean).map((r) => {
      let extra = {};
      try {
        extra = JSON.parse(r.extra || '{}');
      } catch {}
      const s = (/** @type {unknown} */ v) => (v == null ? '' : String(v));
      return {
        id: String(r.id), path: r.path,
        values: { title: s(r.title), artist: s(r.artist), album: s(r.album), albumArtist: s(r.album_artist), trackNo: s(r.track_no), discNo: s(r.disc_no), year: s(r.year), genre: s(r.genre), composer: s(/** @type {any} */ (extra).composer) },
      };
    });

  return {
    /** @param {string[]} ids @param {Record<string, string>} change */
    tagPlan: (ids, change) => planChanges(inputs(ids), change),
    /** @param {string[]} ids @param {Record<string, string>} change */
    async tagWrite(ids, change) {
      const rows = writable(planChanges(inputs(ids), change));
      const batch = `b${now()}`;
      /** @type {{path: string, old: string, newSize: number, size: number}[]} */
      const journal = [];
      /** @type {{id: string, error: string}[]} */
      const failed = [];
      for (const r of rows) {
        try {
          const w = await writeTags(r.path, /** @type {'flac' | 'mp3'} */ (r.format), r.set);
          journal.push({ path: r.path, old: w.old.toString('base64'), newSize: w.newSize, size: (await stat(r.path)).size });
        } catch (e) {
          failed.push({ id: r.id, error: /** @type {Error} */ (e).message });
        }
      }
      if (journal.length) {
        await mkdir(undoDir, { recursive: true });
        await writeFile(join(undoDir, `${batch}.json`), JSON.stringify(journal));
        await prune();
        await o.rescan();
      }
      return { batch: journal.length ? batch : null, written: journal.length, failed, skipped: ids.length - rows.length };
    },
    /** @param {string} batch */
    async tagUndo(batch) {
      if (!/^b\d+$/.test(batch)) throw new Error('bad batch');
      const file = join(undoDir, `${batch}.json`);
      const journal = /** @type {{path: string, old: string, newSize: number, size: number}[]} */ (JSON.parse(await readFile(file, 'utf8')));
      let restored = 0;
      /** @type {string[]} */
      const changedSince = [];
      for (const j of journal) {
        const st = await stat(j.path).catch(() => null);
        /* the file was changed by something else since: leave it alone */
        if (!st || st.size !== j.size) {
          changedSince.push(j.path);
          continue;
        }
        const old = Buffer.from(j.old, 'base64');
        await replaceRegion(j.path, old, j.newSize, old.length === j.newSize);
        restored++;
      }
      await unlink(file).catch(() => {});
      if (restored) await o.rescan();
      return { restored, changedSince };
    },
  };

  async function prune() {
    const names = (await readdir(undoDir).catch(() => [])).filter((n) => n.endsWith('.json')).sort();
    for (const n of names.slice(0, Math.max(0, names.length - KEEP_BATCHES))) await unlink(join(undoDir, n)).catch(() => {});
  }
}
