/* Strict validation of theme.json. A theme is data only: every value is a colour, a
   number, a word from a fixed list, a font name or the name of a picture inside the
   same .stacktheme. Anything that looks like a script or an address is refused with its
   own message, wherever it appears, so a downloaded theme can never reach the network
   or run code. Errors are {code, path, params}; theme:error.<code> words them. */
import { BY_NAME, ALBUM_MODES, SURFACES, PATTERNS, BLENDS } from './tokens.js';
import { DISCS } from '../nowplaying/disc.js';

export const FORMAT = 'stacktheme/1';
export const LIMITS = { json: 64 * 1024, text: 80, stops: 8, depth: 6 };

/** @typedef {{code: string, path: string, params?: Record<string, string | number>}} ThemeError */
/** @typedef {{kind: string, [k: string]: any}} Texture */
/**
 * @typedef {object} Theme
 * @property {string} format
 * @property {string} id
 * @property {string} name
 * @property {string} [author]
 * @property {string} [description]
 * @property {string} [albumColour]
 * @property {string} [disc]  B21: the disc under the art in Now Playing ('cd', 'vinyl', 'cassette', 'none')
 * @property {Record<string, string | number>} [tokens]
 * @property {Record<string, Texture>} [textures]
 */

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const HEX6 = /^#[0-9a-f]{6}$/i;
const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
/* family names, commas, quotes, spaces and hyphens: nothing a stylesheet could run; each
   family bare or wholly quoted, so a stray quote cannot swallow the declarations after it */
const FAMILY = /^\s*(?:"[A-Za-z0-9 _-]+"|'[A-Za-z0-9 _-]+'|[A-Za-z0-9_-][A-Za-z0-9 _-]*)\s*$/;
const FONT = { test: (/** @type {string} */ v) => v.length <= 200 && v.split(',').every((f) => FAMILY.test(f)) };
export const IMAGE = /^images\/[a-z0-9_-]{1,40}\.(png|jpe?g|webp)$/;
const SCRIPT = /<\s*\/?\s*(script|iframe|object|embed|svg|img|style|link)\b|javascript\s*:|vbscript\s*:|\bon[a-z]+\s*=|\beval\s*\(|=>|\bfunction\s*\(/i;
const URL = /\b[a-z][a-z0-9+.-]*:\/\/|\burl\s*\(|\b(?:data|blob|file|mailto)\s*:|@import|\\\\|^\/\/|\bwww\./i;

/**
 * Parse and validate theme.json text (or an already parsed value).
 * @param {string | unknown} input
 * @param {{images?: string[]}} [o] names of the pictures packed beside it
 * @returns {{ok: true, theme: Theme, errors: []} | {ok: false, theme: null, errors: ThemeError[]}}
 */
export function validateTheme(input, o = {}) {
  /** @type {ThemeError[]} */
  const errors = [];
  let v = input;
  if (typeof input === 'string') {
    if (input.length > LIMITS.json) return fail([{ code: 'too-large', path: 'theme.json', params: { max: LIMITS.json } }]);
    try { v = JSON.parse(input); } catch { return fail([{ code: 'json', path: 'theme.json' }]); }
  }
  /* the danger scan comes first and covers keys too, so its message is the one shown */
  scan(v, '', errors, 0);
  if (errors.length) return fail(errors);
  if (!isObj(v)) return fail([{ code: 'not-object', path: '' }]);
  const t = /** @type {Record<string, any>} */ (v);
  only(t, ['format', 'id', 'name', 'author', 'description', 'albumColour', 'tokens', 'textures', 'disc'], '', errors);
  if (t.format !== FORMAT) errors.push({ code: 'format', path: 'format', params: { want: FORMAT } });
  if (typeof t.id !== 'string' || !ID.test(t.id)) errors.push({ code: 'id', path: 'id' });
  text(t.name, 'name', true, errors);
  text(t.author, 'author', false, errors);
  text(t.description, 'description', false, errors);
  if (t.albumColour !== undefined) oneOf(t.albumColour, ALBUM_MODES, 'albumColour', errors);
  if (t.disc !== undefined) oneOf(t.disc, [...DISCS], 'disc', errors);
  if (t.tokens !== undefined) {
    if (!isObj(t.tokens)) errors.push({ code: 'type', path: 'tokens', params: { want: 'object' } });
    else for (const [k, val] of Object.entries(t.tokens)) token(k, val, errors);
  }
  if (t.textures !== undefined) {
    if (!isObj(t.textures)) errors.push({ code: 'type', path: 'textures', params: { want: 'object' } });
    else for (const [k, val] of Object.entries(t.textures)) {
      if (!SURFACES.includes(k)) errors.push({ code: 'unknown-key', path: 'textures.' + k });
      else texture(val, 'textures.' + k, o.images, errors);
    }
  }
  return errors.length ? fail(errors) : { ok: true, theme: /** @type {Theme} */ (t), errors: [] };
}

/** @param {ThemeError[]} errors */
const fail = (errors) => /** @type {{ok: false, theme: null, errors: ThemeError[]}} */ ({ ok: false, theme: null, errors });
/** @param {unknown} v @returns {v is Record<string, any>} */
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** @param {unknown} v @param {string} path @param {ThemeError[]} errors @param {number} depth */
function scan(v, path, errors, depth) {
  if (depth > LIMITS.depth) { errors.push({ code: 'too-deep', path }); return; }
  if (typeof v === 'string') {
    if (SCRIPT.test(v)) errors.push({ code: 'script', path: path || 'theme.json' });
    else if (URL.test(v)) errors.push({ code: 'url', path: path || 'theme.json' });
  } else if (Array.isArray(v)) v.forEach((x, i) => scan(x, `${path}[${i}]`, errors, depth + 1));
  else if (isObj(v)) for (const [k, x] of Object.entries(v)) {
    const p = path ? `${path}.${k}` : k;
    scan(k, p, errors, depth + 1);
    scan(x, p, errors, depth + 1);
  }
}

/** @param {Record<string, any>} o @param {string[]} keys @param {string} path @param {ThemeError[]} errors */
function only(o, keys, path, errors) {
  for (const k of Object.keys(o)) if (!keys.includes(k)) errors.push({ code: 'unknown-key', path: path ? `${path}.${k}` : k });
}
/** @param {unknown} v @param {string} path @param {boolean} need @param {ThemeError[]} errors */
function text(v, path, need, errors) {
  if (v === undefined && !need) return;
  if (typeof v !== 'string' || !v.trim()) errors.push({ code: 'type', path, params: { want: 'text' } });
  /* control characters and bidi overrides would let a name disguise itself */
  else if (v.length > LIMITS.text || /[\u0000-\u001f\u007f‪-‮⁦-⁩]/.test(v))
    errors.push({ code: 'text', path, params: { max: LIMITS.text } });
}
/** @param {unknown} v @param {string[]} list @param {string} path @param {ThemeError[]} errors */
function oneOf(v, list, path, errors) {
  if (typeof v !== 'string' || !list.includes(v)) errors.push({ code: 'enum', path, params: { list: list.join(', ') } });
}
/** @param {unknown} v @param {number} min @param {number} max @param {string} path @param {ThemeError[]} errors */
function num(v, min, max, path, errors) {
  if (typeof v !== 'number' || !Number.isFinite(v)) errors.push({ code: 'type', path, params: { want: 'number' } });
  else if (v < min || v > max) errors.push({ code: 'range', path, params: { min, max } });
}
/** @param {unknown} v @param {string} path @param {ThemeError[]} errors @param {boolean} [six] */
function colour(v, path, errors, six) {
  if (typeof v !== 'string' || !(six ? HEX6 : HEX).test(v)) errors.push({ code: 'colour', path, params: { want: six ? '#rrggbb' : '#rrggbb[aa]' } });
}

/** @param {string} name @param {unknown} v @param {ThemeError[]} errors */
function token(name, v, errors) {
  const t = BY_NAME.get(name), path = 'tokens.' + name;
  if (!t) { errors.push({ code: 'unknown-key', path }); return; }
  if (t.kind === 'ink') colour(v, path, errors, true);
  else if (t.kind === 'color') colour(v, path, errors);
  else if (t.kind === 'font') { if (typeof v !== 'string' || !FONT.test(v)) errors.push({ code: 'font', path }); }
  else num(v, t.min ?? 0, t.max ?? 0, path, errors);
}

/** @param {unknown} v @param {string} path @param {string[] | undefined} images @param {ThemeError[]} errors */
function texture(v, path, images, errors) {
  if (!isObj(v)) { errors.push({ code: 'type', path, params: { want: 'object' } }); return; }
  const common = ['kind', 'opacity', 'blend'];
  if (v.opacity !== undefined) num(v.opacity, 0, 1, path + '.opacity', errors);
  if (v.blend !== undefined) oneOf(v.blend, BLENDS, path + '.blend', errors);
  if (v.kind === 'color') { only(v, [...common, 'color'], path, errors); colour(v.color, path + '.color', errors); }
  else if (v.kind === 'gradient') {
    only(v, [...common, 'angle', 'stops'], path, errors);
    num(v.angle, 0, 360, path + '.angle', errors);
    if (!Array.isArray(v.stops) || v.stops.length < 2 || v.stops.length > LIMITS.stops)
      errors.push({ code: 'stops', path: path + '.stops', params: { max: LIMITS.stops } });
    else v.stops.forEach((s, i) => {
      const p = `${path}.stops[${i}]`;
      if (!Array.isArray(s) || s.length !== 2) errors.push({ code: 'stops', path: p, params: { max: LIMITS.stops } });
      else { colour(s[0], p, errors); num(s[1], 0, 1, p, errors); }
    });
  } else if (v.kind === 'image') {
    only(v, [...common, 'src', 'scale'], path, errors);
    if (typeof v.src !== 'string' || !IMAGE.test(v.src)) errors.push({ code: 'image', path: path + '.src' });
    else if (images && !images.includes(v.src)) errors.push({ code: 'image-missing', path: path + '.src', params: { name: v.src } });
    if (v.scale !== undefined) num(v.scale, 0.25, 4, path + '.scale', errors);
  } else if (v.kind === 'pattern') {
    only(v, [...common, 'pattern', 'seed', 'tint', 'scale'], path, errors);
    oneOf(v.pattern, PATTERNS, path + '.pattern', errors);
    if (!Number.isInteger(v.seed) || v.seed < 0 || v.seed > 0x7fffffff) errors.push({ code: 'range', path: path + '.seed', params: { min: 0, max: 0x7fffffff } });
    colour(v.tint, path + '.tint', errors, true);
    if (v.scale !== undefined) num(v.scale, 1, 4, path + '.scale', errors);
  } else errors.push({ code: 'enum', path: path + '.kind', params: { list: 'color, gradient, image, pattern' } });
}
