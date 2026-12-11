/* layout.json (B19): which layout is worn, the user's version of each preset they changed,
   and saved profiles (a theme, a layout and keys together). Reading never throws: a part
   that does not pass is dropped, and the preset stands in for a dropped layout. */
import { validate, normalize } from './doc.js';
import { preset, PRESET_IDS, DEFAULT_PRESET } from './presets.js';

export const FORMAT = 'stack.layout';
const NAME = /^[^\u0000-\u001f]{1,60}$/;

/**
 * @typedef {{name: string, theme: string, preset: string, doc: import('./doc.js').LayoutDoc, keys?: unknown}} Profile
 * @typedef {{format: string, v: 1, preset: string, docs: Record<string, import('./doc.js').LayoutDoc>, profiles: Record<string, Profile>}} LayoutFile
 */

/** @returns {LayoutFile} */
export const emptyLayoutFile = () => ({ format: FORMAT, v: 1, preset: DEFAULT_PRESET, docs: {}, profiles: {} });

/**
 * @param {unknown} raw @param {{commands?: (id: string) => boolean, log?: (msg: string) => void}} [o]
 * @returns {LayoutFile}
 */
export function parseLayoutFile(raw, o = {}) {
  const out = emptyLayoutFile();
  const r = /** @type {any} */ (raw);
  if (!r || typeof r !== 'object' || r.format !== FORMAT) return out;
  if (PRESET_IDS.includes(r.preset)) out.preset = r.preset;
  for (const [id, d] of Object.entries(r.docs || {})) {
    const doc = readDoc(d, id, o);
    if (doc) out.docs[id] = doc;
  }
  for (const [name, p] of Object.entries(r.profiles || {})) {
    const pr = /** @type {any} */ (p);
    const doc = pr && PRESET_IDS.includes(pr.preset) ? readDoc(pr.doc, pr.preset, o) : null;
    if (!doc || !NAME.test(name) || typeof pr.theme !== 'string') { o.log?.(`profile ${name} dropped`); continue; }
    out.profiles[name] = { name, theme: pr.theme, preset: pr.preset, doc, ...(pr.keys ? { keys: pr.keys } : {}) };
  }
  return out;
}

/** @param {unknown} d @param {string} id @param {{commands?: (id: string) => boolean, log?: (msg: string) => void}} o */
function readDoc(d, id, o) {
  if (!PRESET_IDS.includes(id)) return null;
  const doc = /** @type {any} */ (d);
  const errs = doc && typeof doc === 'object' ? validate(normalize({ ...doc, id }), o) : ['not an object'];
  if (errs.length) {
    o.log?.(`layout ${id} dropped: ${errs.slice(0, 3).join('; ')}`);
    return null;
  }
  return normalize({ ...doc, id });
}

/** The document to wear for a preset: the user's version, or the preset itself. @param {LayoutFile} f @param {string} [id] */
export const docFor = (f, id = f.preset) => f.docs[id] || /** @type {import('./doc.js').LayoutDoc} */ (preset(id) || preset(DEFAULT_PRESET));

/**
 * A profile from what is worn now.
 * @param {string} name @param {{theme: string, preset: string, doc: import('./doc.js').LayoutDoc, keys?: unknown}} now
 * @returns {Profile}
 */
export function makeProfile(name, now) {
  const n = String(name).trim();
  if (!NAME.test(n)) throw new Error('a profile needs a name (up to 60 characters)');
  return { name: n, theme: now.theme, preset: now.preset, doc: JSON.parse(JSON.stringify(now.doc)), ...(now.keys ? { keys: now.keys } : {}) };
}
