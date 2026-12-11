/* labels.json: the personal labels, read at start and written on each change. The file
   lives in userData through the bridge; without one (a plain browser) it lives in memory. */
import { cleanLabels, renameLabel, resetLabel, toFile } from '../../shared/i18n/overlay.js';

/** @typedef {{load: () => Promise<unknown>, save: (all: unknown) => Promise<void>}} LabelsBridge */

/**
 * @param {{i18n: import('../../contracts/i18n.js').I18n, bridge?: LabelsBridge,
 *   log: (lvl: 'warn', msg: string) => void}} o
 */
export function createLabelStore(o) {
  const { i18n } = o;
  /** @type {Record<string, string>} */
  let labels = {};
  /** @param {Record<string, string>} next */
  async function put(next) {
    if (next === labels) return;
    labels = next;
    i18n.setOverlay(labels);
    try {
      await o.bridge?.save(toFile(labels));
    } catch (e) {
      o.log('warn', `labels: not saved: ${e}`);
    }
  }
  return {
    async load() {
      /** @type {unknown} */
      let raw = null;
      try {
        raw = (await o.bridge?.load()) ?? null;
      } catch (e) {
        o.log('warn', `labels: not read: ${e}`);
      }
      labels = cleanLabels(raw);
      if (Object.keys(labels).length) i18n.setOverlay(labels);
    },
    all: () => ({ ...labels }),
    /** @param {string} key */
    has: (key) => Object.hasOwn(labels, key),
    /** @param {string} key @param {string} name */
    rename: (key, name) => put(renameLabel(labels, key, name, i18n.original?.(key))),
    /** @param {string} key */
    reset: (key) => put(resetLabel(labels, key)),
    resetAll: () => put({}),
  };
}
