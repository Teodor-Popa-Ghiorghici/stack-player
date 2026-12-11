/* Every theme the app knows: the starters served from themes/ (read-only) and the user's
   own from <userData>/themes/ (through the bridge, already validated in main). Each
   entry keeps theme.json's text as it came, so an export is byte-for-byte the import. */
import { validateTheme } from '../../shared/theme/schema.js';

/**
 * @typedef {object} Entry
 * @property {string} id
 * @property {import('../../shared/theme/schema.js').Theme} theme
 * @property {string} json            theme.json text
 * @property {Record<string, Uint8Array>} images
 * @property {boolean} starter
 */

/**
 * @param {{bridge: import('../bridge.js').Bridge, log: (lvl: any, msg: string, data?: any) => void}} o
 */
export async function loadCatalog(o) {
  /** @type {Map<string, Entry>} */
  const all = new Map();
  const get = (/** @type {string} */ path) => fetch(path).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`${path}: ${r.status}`))));
  /** @type {string[]} */
  let ids = [];
  try { ids = JSON.parse(await get('../../themes/index.json')).themes || []; } catch (e) { o.log('error', `themes index: ${e}`); }
  const texts = await Promise.all(ids.map((id) => get(`../../themes/${id}/theme.json`).catch(() => '')));
  ids.forEach((id, i) => {
    const v = validateTheme(texts[i]);
    if (v.ok && v.theme.id === id) all.set(id, { id, theme: v.theme, json: texts[i], images: {}, starter: true });
    else o.log('error', `starter theme ${id} is invalid`, { errors: v.errors });
  });
  for (const r of (await o.bridge.theme?.list().catch(() => [])) || []) add(r);

  /** @param {import('../bridge.js').ThemeResult} r @returns {Entry | null} */
  function add(r) {
    if (!r.ok || !r.json) return null;
    const v = validateTheme(r.json, { images: Object.keys(r.images || {}) });
    if (!v.ok || all.get(v.theme.id)?.starter) return null;
    const e = { id: v.theme.id, theme: v.theme, json: r.json, images: r.images || {}, starter: false };
    all.set(e.id, e);
    return e;
  }
  return {
    /** starters first, in their order, then the user's by name */
    list: () => [...all.values()].sort((a, b) => (a.starter === b.starter ? (a.starter ? 0 : a.theme.name.localeCompare(b.theme.name)) : a.starter ? -1 : 1)),
    get: (/** @type {string} */ id) => all.get(id),
    has: (/** @type {string} */ id) => all.has(id),
    ids: () => new Set(all.keys()),
    add,
    remove: (/** @type {string} */ id) => all.delete(id),
  };
}
/** @typedef {Awaited<ReturnType<typeof loadCatalog>>} Catalog */
