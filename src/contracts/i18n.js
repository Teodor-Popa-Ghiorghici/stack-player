/* Words. B00 basic; B14 completes it (language picker, more plural forms, RTL).
   Keys are 'namespace:path.to.key'; namespace = locales/<lang>/<namespace>.json.
   A value is a string with {name} params, or {one, other, ...} chosen by params.count
   through Intl.PluralRules. The personal label overlay (custom button labels) wins. */
import { createBus } from './events.js';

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

  /** @param {string} l @param {string} ns */
  async function ensure(l, ns) {
    const k = `${l}:${ns}`;
    if (trees.has(k)) return;
    trees.set(k, (await load(l, ns).catch(() => null)) || {});
  }

  /** @param {string} l @param {string} key @returns {Entry | undefined} */
  function lookup(l, key) {
    const i = key.indexOf(':');
    if (i < 1) return undefined;
    /** @type {any} */
    let node = trees.get(`${l}:${key.slice(0, i)}`);
    for (const part of key.slice(i + 1).split('.')) {
      if (node == null || typeof node !== 'object') return undefined;
      node = node[part];
    }
    if (typeof node === 'string') return node;
    if (node && typeof node === 'object' && typeof node.other === 'string') return node;
    return undefined;
  }

  /** @param {number} n @param {Intl.NumberFormatOptions} [o] */
  const number = (n, o) => new Intl.NumberFormat(cur, o).format(n);

  /** @param {string} s @param {Record<string, string | number>} p */
  const fill = (s, p) =>
    s.replace(/\{(\w+)\}/g, (m, name) => {
      const v = p[name];
      if (v === undefined) return m;
      return typeof v === 'number' ? number(v) : String(v);
    });

  return {
    events,
    t(key, params = {}) {
      if (Object.hasOwn(overlay, key)) return fill(overlay[key], params);
      const e = lookup(cur, key) ?? lookup(fallback, key);
      if (e === undefined) {
        events.emit('missing', { key });
        return key;
      }
      if (typeof e === 'string') return fill(e, params);
      const count = Number(params.count ?? 0);
      const form = new Intl.PluralRules(cur).select(count);
      return fill(e[form] ?? e.other, params);
    },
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
