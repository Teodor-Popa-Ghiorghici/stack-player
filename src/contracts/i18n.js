/* Words. B00 basic; B14 completed it: ICU messages, pseudo-locales, direction.
   Keys are 'namespace:path.to.key'; namespace = locales/<lang>/<namespace>.json.
   A value is an ICU message (src/shared/i18n/icu.js: {name}, {n, number}, {s, duration},
   {n, plural, ...}, {x, select, ...}), or B00's {one, other, ...} chosen by params.count.
   The personal label overlay (custom button labels) wins in every language. */
import { createBus } from './events.js';
import { createMessages, formsToIcu } from '../shared/i18n/messages.js';
import { isPseudo } from '../shared/i18n/pseudo.js';
import { dirOf } from '../shared/i18n/languages.js';

/** @typedef {string | {[form: string]: string}} Entry */
/** @typedef {{[key: string]: Entry | Tree}} Tree */
/** @typedef {(lang: string, ns: string) => Promise<Tree | null>} Loader */

/**
 * @typedef {object} I18n
 * @property {(key: string, params?: Record<string, string | number>) => string} t
 * @property {(nss: string[]) => Promise<void>} load   loads namespaces for the current and fallback language
 * @property {(lang: string) => Promise<void>} setLang
 * @property {() => string} lang
 * @property {(labels: Record<string, string>) => void} setOverlay  key -> personal label
 * @property {(key: string) => boolean} has
 * @property {(n: number, opts?: Intl.NumberFormatOptions) => string} number
 * @property {() => 'ltr' | 'rtl'} [dir]   B14: the current language's writing direction
 * @property {() => Record<string, string>} [overlay]   B14: the personal labels in use
 * @property {(key: string, params?: Record<string, string | number>) => string} [original]
 *   B14: the language's own words for a key, without the personal overlay
 * @property {(fn: ((key: string, params: Record<string, any>, text: string) => void) | null) => void} [setTracker]
 *   B14: told of every word t() hands out (the labels area relabels the screen with it)
 * @property {import('./events.js').Bus<{changed: {lang: string}, missing: {key: string}}>} events
 */

/**
 * @param {{lang?: string, fallback?: string, load: Loader}} opts
 * @returns {I18n}
 */
export function createI18n({ lang = 'en', fallback = 'en', load }) {
  let cur = lang;
  /** @type {Map<string, Tree>} lang:ns -> tree */
  const trees = new Map();
  /** @type {Set<string>} */
  const nss = new Set();
  /** @type {Record<string, string>} */
  let overlay = {};
  /** @type {I18n['events']} */
  const events = createBus();
  const msgs = createMessages({ onError: (src, e) => console.warn(`i18n: ${String(e)}`) });
  /* a pseudo-locale is English, transformed: it reads English's files */
  const fileLang = (/** @type {string} */ l) => (isPseudo(l) ? fallback : l);
  /* numbers and the user's own labels are never pseudo-transformed */
  const plainLang = () => (isPseudo(cur) ? fallback : cur);

  /** @param {string} l @param {string} ns */
  async function ensure(l, ns) {
    const k = `${fileLang(l)}:${ns}`;
    if (trees.has(k)) return;
    trees.set(k, (await load(fileLang(l), ns).catch(() => null)) || {});
  }

  /** @param {string} l @param {string} key @returns {Entry | undefined} */
  function lookup(l, key) {
    const i = key.indexOf(':');
    if (i < 1) return undefined;
    /** @type {any} */
    let node = trees.get(`${fileLang(l)}:${key.slice(0, i)}`);
    for (const part of key.slice(i + 1).split('.')) {
      if (node == null || typeof node !== 'object') return undefined;
      node = node[part];
    }
    if (typeof node === 'string') return node;
    if (node && typeof node === 'object' && typeof node.other === 'string') return node;
    return undefined;
  }

  /** @param {number} n @param {Intl.NumberFormatOptions} [o] */
  const number = (n, o) => new Intl.NumberFormat(plainLang(), o).format(n);

  /** @param {string} key @param {Record<string, string | number>} params */
  function original(key, params) {
    const own = lookup(cur, key);
    const e = own ?? lookup(fallback, key);
    if (e === undefined) {
      events.emit('missing', { key });
      return key;
    }
    /* a key only English has is shown in English, not pseudo-transformed twice */
    const l = own !== undefined ? cur : fallback;
    return msgs.format(l, typeof e === 'string' ? e : formsToIcu(e), params);
  }

  /** @type {((key: string, params: Record<string, any>, text: string) => void) | null} */
  let tracker = null;

  return {
    events,
    t(key, params = {}) {
      const out = Object.hasOwn(overlay, key)
        ? msgs.format(plainLang(), overlay[key], params)
        : original(key, params);
      if (tracker) tracker(key, params, out);
      return out;
    },
    setTracker: (fn) => void (tracker = fn),
    original: (key, params = {}) => original(key, params),
    overlay: () => ({ ...overlay }),
    dir: () => dirOf(cur),
    async load(list) {
      for (const ns of list) nss.add(ns);
      await Promise.all(list.flatMap((ns) => [ensure(cur, ns), ensure(fallback, ns)]));
    },
    async setLang(l) {
      cur = l;
      await Promise.all([...nss].map((ns) => ensure(l, ns)));
      events.emit('changed', { lang: l });
    },
    lang: () => cur,
    setOverlay(labels) {
      overlay = { ...labels };
      events.emit('changed', { lang: cur });
    },
    has: (key) =>
      Object.hasOwn(overlay, key) ||
      lookup(cur, key) !== undefined ||
      lookup(fallback, key) !== undefined,
    number,
  };
}
