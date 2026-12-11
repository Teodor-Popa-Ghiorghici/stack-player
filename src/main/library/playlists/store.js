/* B16: playlists, smart playlists and folders in library.db. Items are track ids, so a
   playlist follows its tracks through moves and tag edits. Every change that can be
   taken back returns what its undo needs (the library screen has Undo, not "are you sure?"). */
import { tx } from '../db.js';
import { cleanRules } from '../../../shared/smart-rules/translate.js';
import { canMove, descendants } from '../../../shared/playlists/tree.js';

/** @typedef {import('../db.js').Db} Db */
/** @typedef {import('../../../shared/playlists/tree.js').PlaylistRow} PlaylistRow */
/** @typedef {import('../../../shared/smart-rules/translate.js').SmartRules} SmartRules */
/** @typedef {{rows: any[], items: any[]}} Snapshot  what a delete removed, for undo */

const KINDS = new Set(['list', 'smart', 'folder']);
export const MAX_ITEMS = 100000;
/** @param {unknown} s */
const name = (s) => String(s ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 120);

/** @param {Db} db */
export function playlistStore(db) {
  const row = db.prepare('SELECT * FROM playlists WHERE id = ?');
  const count = db.prepare('SELECT COUNT(*) AS n FROM playlist_items WHERE playlist_id = ?');
  const touch = db.prepare('UPDATE playlists SET updated = ? WHERE id = ?');
  /** @param {string | number} id @returns {any} */
  const get = (id) => row.get(Number(id));
  /** @returns {PlaylistRow[]} */
  const rows = () =>
    /** @type {any[]} */ (db.prepare(`SELECT p.id, p.parent, p.kind, p.name, p.pos,
      (SELECT COUNT(*) FROM playlist_items i WHERE i.playlist_id = p.id) AS n FROM playlists p`).all())
      .map((r) => ({ id: String(r.id), parent: r.parent == null ? null : String(r.parent), kind: r.kind, name: r.name, pos: r.pos, ...(r.kind === 'list' ? { count: r.n } : {}) }));
  /** @param {string | null} parent */
  const lastPos = (parent) => /** @type {any} */ (db.prepare('SELECT MAX(pos) AS m FROM playlists WHERE parent IS ?').get(parent == null ? null : Number(parent))).m ?? -1;
  /** Track ids that exist, in the order given. @param {unknown[]} ids */
  const existing = (ids) => {
    const has = db.prepare('SELECT 1 FROM tracks WHERE id = ?');
    return ids.map(Number).filter((n) => Number.isInteger(n) && has.get(n)).slice(0, MAX_ITEMS);
  };
  /** @param {number} pid @returns {number[]} */
  const itemIds = (pid) => /** @type {any[]} */ (db.prepare('SELECT track_id FROM playlist_items WHERE playlist_id = ? ORDER BY pos, id').all(pid)).map((r) => r.track_id);
  /** Rewrites a playlist's items as exactly this list. @param {number} pid @param {number[]} ids */
  function writeItems(pid, ids) {
    db.prepare('DELETE FROM playlist_items WHERE playlist_id = ?').run(pid);
    const ins = db.prepare('INSERT INTO playlist_items (playlist_id, pos, track_id) VALUES (?, ?, ?)');
    ids.forEach((t, i) => ins.run(pid, i, t));
    touch.run(Date.now(), pid);
  }
  /** @param {string | number} id */
  const listId = (id) => {
    const r = get(id);
    if (!r || r.kind !== 'list') throw new Error('not a playlist');
    return /** @type {number} */ (r.id);
  };

  return {
    rows,
    get,
    itemIds: (/** @type {string} */ id) => itemIds(Number(id)).map(String),
    /**
     * @param {{kind: 'list' | 'smart' | 'folder', name: string, parent?: string | null, rules?: SmartRules, tracks?: string[]}} o
     * @returns {string} the new id
     */
    create(o) {
      if (!KINDS.has(o.kind)) throw new Error('bad playlist kind');
      const parent = o.parent ?? null;
      if (parent != null && get(parent)?.kind !== 'folder') throw new Error('not a folder');
      return tx(db, () => {
        const now = Date.now();
        const r = db.prepare('INSERT INTO playlists (parent, kind, name, pos, rules, seed, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
          parent == null ? null : Number(parent), o.kind, name(o.name) || '?', lastPos(parent) + 1,
          o.kind === 'smart' ? JSON.stringify(cleanRules(o.rules)) : null, Math.floor(Math.random() * 2 ** 31), now, now);
        const id = Number(r.lastInsertRowid);
        if (o.kind === 'list' && o.tracks?.length) writeItems(id, existing(o.tracks));
        return String(id);
      });
    },
    /** @param {string} id @param {string} to @returns {string} the old name */
    rename(id, to) {
      const r = get(id);
      if (!r || !name(to)) throw new Error('no such playlist');
      db.prepare('UPDATE playlists SET name = ?, updated = ? WHERE id = ?').run(name(to), Date.now(), r.id);
      return r.name;
    },
    /** Into folder `parent` (null: the top), before the item at `before` (null: last).
     * @param {string} id @param {string | null} parent @param {string | null} [before]
     * @returns {{parent: string | null, pos: number}} where it was */
    move(id, parent, before = null) {
      const r = get(id);
      if (!r) throw new Error('no such playlist');
      if (!canMove(rows(), String(r.id), parent)) throw new Error('cannot move there');
      const b = before != null ? get(before) : null;
      const pos = b && String(b.parent ?? '') === String(parent ?? '') ? b.pos - 0.5 : lastPos(parent) + 1;
      db.prepare('UPDATE playlists SET parent = ?, pos = ? WHERE id = ?').run(parent == null ? null : Number(parent), pos, r.id);
      return { parent: r.parent == null ? null : String(r.parent), pos: r.pos };
    },
    /** @param {string} id @param {{parent: string | null, pos: number}} at */
    place(id, at) {
      db.prepare('UPDATE playlists SET parent = ?, pos = ? WHERE id = ?').run(at.parent == null ? null : Number(at.parent), at.pos, Number(id));
    },
    /** Deletes a playlist, or a folder and all it holds. @param {string} id @returns {Snapshot} */
    remove(id) {
      const all = rows();
      const ids = [String(id), ...descendants(all, String(id))].map(Number);
      const q = ids.map(() => '?').join(',');
      return tx(db, () => {
        const snap = {
          rows: /** @type {any[]} */ (db.prepare(`SELECT * FROM playlists WHERE id IN (${q}) ORDER BY id`).all(...ids)),
          items: /** @type {any[]} */ (db.prepare(`SELECT playlist_id, pos, track_id FROM playlist_items WHERE playlist_id IN (${q})`).all(...ids)),
        };
        db.prepare(`DELETE FROM playlists WHERE id IN (${q})`).run(...ids);
        return snap;
      });
    },
    /** Undoes remove(): same ids, same places. @param {Snapshot} s */
    restore(s) {
      tx(db, () => {
        const ins = db.prepare('INSERT OR IGNORE INTO playlists (id, parent, kind, name, pos, rules, seed, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
        /* parents first: ids grow with creation, and a folder is older than what is put in it */
        for (const r of [...s.rows].sort((a, b) => a.id - b.id)) ins.run(r.id, r.parent, r.kind, r.name, r.pos, r.rules, r.seed, r.created, r.updated);
        const it = db.prepare('INSERT INTO playlist_items (playlist_id, pos, track_id) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM tracks WHERE id = ?)');
        for (const i of s.items) it.run(i.playlist_id, i.pos, i.track_id, i.track_id);
      });
    },
    /** @param {string} id @param {string[]} tracks @param {number} [at] index; end when omitted
     * @returns {string[]} the items before, for undo */
    add(id, tracks, at) {
      const pid = listId(id);
      return tx(db, () => {
        const cur = itemIds(pid);
        const add = existing(tracks);
        const i = at == null ? cur.length : Math.max(0, Math.min(cur.length, at));
        writeItems(pid, [...cur.slice(0, i), ...add, ...cur.slice(i)].slice(0, MAX_ITEMS));
        return cur.map(String);
      });
    },
    /** Removes items by index. @param {string} id @param {number[]} indexes @returns {string[]} items before */
    removeAt(id, indexes) {
      const pid = listId(id);
      const drop = new Set(indexes.map(Number));
      return tx(db, () => {
        const cur = itemIds(pid);
        writeItems(pid, cur.filter((_, i) => !drop.has(i)));
        return cur.map(String);
      });
    },
    /** Moves the items at `indexes` (kept in their order) to sit before index `to` of the
     * list as it was. @param {string} id @param {number[]} indexes @param {number} to @returns {string[]} items before */
    reorder(id, indexes, to) {
      const pid = listId(id);
      return tx(db, () => {
        const cur = itemIds(pid);
        const pick = new Set(indexes.map(Number).filter((i) => i >= 0 && i < cur.length));
        const moving = cur.filter((_, i) => pick.has(i));
        const t = Math.max(0, Math.min(cur.length, to));
        const before = cur.filter((_, i) => i < t && !pick.has(i));
        const after = cur.filter((_, i) => i >= t && !pick.has(i));
        writeItems(pid, [...before, ...moving, ...after]);
        return cur.map(String);
      });
    },
    /** @param {string} id @param {string[]} tracks the whole list (undo, save queue) */
    setItems(id, tracks) {
      const pid = listId(id);
      tx(db, () => writeItems(pid, existing(tracks)));
    },
    /** @param {string} id @returns {SmartRules | null} */
    rules(id) {
      const r = get(id);
      return r?.kind === 'smart' ? cleanRules(JSON.parse(r.rules || '{}')) : null;
    },
    /** @param {string} id @param {SmartRules} rules @returns {SmartRules} the rules before */
    setRules(id, rules) {
      const r = get(id);
      if (r?.kind !== 'smart') throw new Error('not a smart playlist');
      db.prepare('UPDATE playlists SET rules = ?, updated = ? WHERE id = ?').run(JSON.stringify(cleanRules(rules)), Date.now(), r.id);
      return cleanRules(JSON.parse(r.rules || '{}'));
    },
    /** A new random order for a smart playlist sorted at random. @param {string} id */
    reseed(id) {
      db.prepare('UPDATE playlists SET seed = ? WHERE id = ?').run(Math.floor(Math.random() * 2 ** 31), Number(id));
    },
  };
}
