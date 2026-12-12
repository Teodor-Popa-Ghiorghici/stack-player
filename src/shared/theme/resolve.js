/* From a validated theme to what the app paints with: every token (the theme's, else
   the default), the face's inks, the CSS custom properties, and canonical theme.json
   text (stable key order, so an export is the same bytes every time). */
import { TOKENS, BY_NAME, cssVar, defaults, SURFACES } from './tokens.js';
import { FORMAT } from './schema.js';

/** @typedef {import('./schema.js').Theme} Theme */
/**
 * @typedef {object} Resolved
 * @property {string} id
 * @property {Record<string, string | number>} tokens   all of them
 * @property {Record<string, string>} inks               the face's ink object (F.P keys)
 * @property {string} album                              off | accents | full | blurred
 * @property {Record<string, import('./schema.js').Texture>} textures
 */

/** @param {Theme} theme @returns {Resolved} */
export function resolveTheme(theme) {
  const tokens = { ...defaults(), ...(theme.tokens || {}) };
  /** @type {Record<string, string>} */
  const inks = {};
  for (const t of TOKENS) if (t.kind === 'ink' && t.ink) inks[t.ink] = String(tokens[t.name]).toLowerCase();
  return { id: theme.id, tokens, inks, album: theme.albumColour || 'full', textures: { ...(theme.textures || {}) } };
}

/** The CSS custom properties for every token: `--ui-bg: #000000; ...` (values are validated, never raw). @param {Resolved} r */
export function cssText(r) {
  const out = [];
  for (const t of TOKENS) {
    const v = r.tokens[t.name];
    out.push(`${cssVar(t.name)}: ${t.kind === 'px' ? v + 'px' : v};`);
  }
  return out.join(' ');
}

/** Canonical theme.json text: fixed key order, tokens in TOKENS order, two-space indent, one final newline. @param {Theme} theme */
export function serializeTheme(theme) {
  /** @type {Record<string, any>} */
  const o = { format: FORMAT, id: theme.id, name: theme.name };
  if (theme.author) o.author = theme.author;
  if (theme.description) o.description = theme.description;
  if (theme.albumColour) o.albumColour = theme.albumColour;
  if (theme.disc) o.disc = theme.disc;
  const tk = theme.tokens || {};
  const names = TOKENS.map((t) => t.name).filter((n) => n in tk);
  if (names.length) o.tokens = Object.fromEntries(names.map((n) => [n, tk[n]]));
  const tx = theme.textures || {};
  const surf = SURFACES.filter((s) => s in tx);
  if (surf.length) o.textures = Object.fromEntries(surf.map((s) => [s, orderTexture(tx[s])]));
  return JSON.stringify(o, null, 2) + '\n';
}

const TEX_KEYS = ['kind', 'color', 'angle', 'stops', 'src', 'pattern', 'seed', 'tint', 'scale', 'opacity', 'blend'];
/** @param {Record<string, any>} t */
const orderTexture = (t) => Object.fromEntries(TEX_KEYS.filter((k) => k in t).map((k) => [k, t[k]]));

/** Only the tokens that differ from the defaults: what an edited theme needs to keep. @param {Record<string, string | number>} tokens */
export function diffTokens(tokens) {
  /** @type {Record<string, string | number>} */
  const o = {};
  for (const [k, v] of Object.entries(tokens)) {
    const t = BY_NAME.get(k);
    if (t && String(v).toLowerCase() !== String(t.def).toLowerCase()) o[k] = v;
  }
  return o;
}

/** A theme id that is not taken yet: base, base-2, base-3 ... @param {string} base @param {Set<string>} taken */
export function freeId(base, taken) {
  const root = (base.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'theme').slice(0, 34);
  if (!taken.has(root)) return root;
  for (let i = 2; ; i++) if (!taken.has(`${root}-${i}`)) return `${root}-${i}`;
}
