/* What The Stack ships, with licences, for the About page (B24). Pure data and two small
   functions; the words around it come from locales/<lang>/about.json. Keep this list in step
   with electron-builder.yml (what is packaged) and native/stack-out/Cargo.lock. */

/** The one place the source of the bundled decoder is named: the same tarball
 * vendor/ffmpeg/fetch.mjs downloads, checked there by SHA-256. */
export const FFMPEG = Object.freeze({
  version: '7.1.1',
  /* shown as text, without the scheme: the app makes no network request, so nothing here is a link */
  source: 'ffmpeg.org/releases/ffmpeg-7.1.1.tar.xz',
  recipe: 'vendor/ffmpeg/build.sh',
  repo: 'github.com/Teodor-Popa-Ghiorghici/stack-player',
});

/**
 * @typedef {object} Component
 * @property {string} id          also the key in about:component.<id>
 * @property {string} name
 * @property {string} [version]   fixed versions only; Electron, Chromium and Node come from the running app
 * @property {string} licence     SPDX-style identifier
 * @property {string} where       a path beside the app, or a web address (shown, never fetched)
 * @property {string} [text]      id of a licence text the app can show (about.licence IPC or a bundled file)
 */

/** @type {readonly Component[]} */
export const COMPONENTS = Object.freeze([
  { id: 'electron', name: 'Electron', licence: 'MIT', where: 'LICENSE.electron.txt', text: 'electron' },
  { id: 'chromium', name: 'Chromium', licence: 'BSD-3-Clause and others', where: 'LICENSES.chromium.html' },
  { id: 'node', name: 'Node.js', licence: 'MIT', where: 'LICENSES.chromium.html' },
  { id: 'ffmpeg', name: 'FFmpeg', version: FFMPEG.version, licence: 'LGPL-2.1-or-later', where: 'resources/ffmpeg/COPYING.LGPLv2.1', text: 'ffmpeg' },
  { id: 'alsa', name: 'alsa (Rust crate)', version: '0.12', licence: 'Apache-2.0 OR MIT', where: 'native/stack-out/Cargo.lock' },
  { id: 'wasapi', name: 'wasapi (Rust crate)', version: '0.28', licence: 'MIT', where: 'native/stack-out/Cargo.lock' },
  { id: 'vt323', name: 'VT323', licence: 'OFL-1.1', where: 'src/renderer/face/fonts/OFL.txt', text: 'vt323' },
]);

/**
 * Electron, Chromium and Node versions out of a user agent string ("... Chrome/142.0.7444.59
 * Electron/44.12.2 ..."), so the renderer needs no bridge for them.
 * @param {string} ua
 * @returns {{electron: string, chromium: string}}
 */
export function parseUserAgent(ua) {
  const pick = (/** @type {RegExp} */ re) => re.exec(ua || '')?.[1] || '';
  return { electron: pick(/Electron\/([\d.]+)/), chromium: pick(/Chrome\/([\d.]+)/) };
}

/**
 * The rows of the licence table, versions filled in.
 * @param {{userAgent?: string}} [o]
 * @returns {(Component & {shown: string})[]}
 */
export function componentRows(o = {}) {
  const v = parseUserAgent(o.userAgent || '');
  /** @type {Record<string, string>} */
  const running = { electron: v.electron, chromium: v.chromium };
  return COMPONENTS.map((c) => ({ ...c, shown: c.version || running[c.id] || '' }));
}
