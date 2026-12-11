/* Playlists and the folders that hold them, as the sidebar draws them: depth-first, each
   folder's children by position then name, collapsed folders hiding theirs. Pure. */

/** @typedef {'list' | 'smart' | 'folder'} PlaylistKind */
/** @typedef {{id: string, parent: string | null, kind: PlaylistKind, name: string, pos: number, count?: number}} PlaylistRow */

/** @param {PlaylistRow} a @param {PlaylistRow} b */
const order = (a, b) => a.pos - b.pos || a.name.localeCompare(b.name) || Number(a.id) - Number(b.id);

/**
 * @param {PlaylistRow[]} rows @param {Set<string>} [collapsed] folder ids
 * @returns {{row: PlaylistRow, depth: number}[]}
 */
export function flatten(rows, collapsed = new Set()) {
  const ids = new Set(rows.map((r) => r.id));
  /** @type {Map<string | null, PlaylistRow[]>} */
  const kids = new Map();
  for (const r of rows) {
    /* an orphan (its folder gone) shows at the top level rather than vanish */
    const p = r.parent && ids.has(r.parent) ? r.parent : null;
    kids.set(p, [...(kids.get(p) || []), r]);
  }
  /** @type {{row: PlaylistRow, depth: number}[]} */
  const out = [];
  const seen = new Set();
  /** @param {string | null} p @param {number} depth */
  const walk = (p, depth) => {
    for (const r of (kids.get(p) || []).sort(order)) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      out.push({ row: r, depth });
      if (r.kind === 'folder' && !collapsed.has(r.id)) walk(r.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

/** Can `id` go into folder `to` (null: the top)? Not into itself, a descendant or a playlist.
 * @param {PlaylistRow[]} rows @param {string} id @param {string | null} to */
export function canMove(rows, id, to) {
  if (to == null) return true;
  const byId = new Map(rows.map((r) => [r.id, r]));
  if (byId.get(to)?.kind !== 'folder') return false;
  for (let p = /** @type {string | null} */ (to), n = 0; p && n < 1000; p = byId.get(p)?.parent ?? null, n++) if (p === id) return false;
  return true;
}

/** Every id inside folder `id` (all depths). @param {PlaylistRow[]} rows @param {string} id */
export function descendants(rows, id) {
  /** @type {string[]} */
  const out = [];
  const todo = [id];
  while (todo.length) {
    const p = todo.pop();
    for (const r of rows) if (r.parent === p && !out.includes(r.id)) out.push(r.id), todo.push(r.id);
  }
  return out;
}
