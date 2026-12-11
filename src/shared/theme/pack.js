/* .stacktheme files: a zip of theme.json and images/<name>.png|jpg|webp, nothing else.
   unpackTheme() refuses a file that is too big, holds anything but those (a script or
   page inside is named as such), a picture whose bytes are not a picture, or a theme.json
   that fails validation. theme.json's bytes are kept as they came, so an export of an
   imported theme gives back the same file. */
import { readZip, writeZip, ZipError } from './zip.js';
import { validateTheme, IMAGE, LIMITS } from './schema.js';

export const PACK_LIMITS = { file: 8 * 1024 * 1024, image: 2 * 1024 * 1024, images: 16, total: 16 * 1024 * 1024 };
const RUNNABLE = /\.(m?js|cjs|ts|html?|xhtml|svg|css|wasm|exe|dll|so|dylib|bat|cmd|ps1|sh|py|vbs|jar|lnk|desktop|appimage)$/i;

/** @typedef {import('./schema.js').ThemeError} ThemeError */
/** @typedef {{ok: true, theme: import('./schema.js').Theme, json: Uint8Array, images: Record<string, Uint8Array>, errors: []}} Unpacked */

/** The picture's own bytes say what it is; the name alone could lie. @param {Uint8Array} b */
export function imageType(b) {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length > 12 && String.fromCharCode(...b.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...b.subarray(8, 12)) === 'WEBP') return 'webp';
  return '';
}

/**
 * @param {Uint8Array} bytes
 * @param {{inflate: (raw: Uint8Array, size: number) => Uint8Array}} o
 * @returns {Unpacked | {ok: false, errors: ThemeError[]}}
 */
export function unpackTheme(bytes, o) {
  /** @param {ThemeError[]} errors */
  const no = (errors) => /** @type {{ok: false, errors: ThemeError[]}} */ ({ ok: false, errors });
  if (bytes.length > PACK_LIMITS.file) return no([{ code: 'too-large', path: '', params: { max: PACK_LIMITS.file } }]);
  let entries;
  try {
    entries = readZip(bytes, {
      inflate: o.inflate, maxEntries: PACK_LIMITS.images + 1, maxTotal: PACK_LIMITS.total,
      maxEntry: (n) => (n === 'theme.json' ? LIMITS.json : PACK_LIMITS.image),
    });
  } catch (e) {
    const z = e instanceof ZipError ? e : new ZipError('not-zip');
    return no([{ code: 'zip-' + z.code, path: String(z.params.name || ''), params: z.params }]);
  }
  /** @type {ThemeError[]} */
  const errors = [];
  /** @type {Uint8Array | null} */
  let json = null;
  /** @type {Record<string, Uint8Array>} */
  const images = {};
  for (const e of entries) {
    if (e.name === 'theme.json') json = e.bytes;
    else if (RUNNABLE.test(e.name)) errors.push({ code: 'script-file', path: e.name });
    else if (!IMAGE.test(e.name)) errors.push({ code: 'unexpected-file', path: e.name });
    else if (!imageType(e.bytes)) errors.push({ code: 'image-type', path: e.name });
    else images[e.name] = e.bytes;
  }
  if (errors.length) return no(errors);
  if (!json) return no([{ code: 'no-theme-json', path: '' }]);
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(json); } catch { return no([{ code: 'json', path: 'theme.json' }]); }
  const v = validateTheme(text, { images: Object.keys(images) });
  if (!v.ok) return no(v.errors);
  return { ok: true, theme: v.theme, json, images, errors: [] };
}

/** theme.json first, then the pictures by name. @param {Uint8Array} json @param {Record<string, Uint8Array>} [images] */
export function packTheme(json, images = {}) {
  return writeZip([{ name: 'theme.json', bytes: json }, ...Object.keys(images).sort().map((name) => ({ name, bytes: images[name] }))]);
}
