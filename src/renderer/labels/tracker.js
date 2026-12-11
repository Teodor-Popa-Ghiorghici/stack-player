/* Which words on the screen came from which key. Every word t() hands out is noted by
   its text; when the language or a personal label changes, the screen's text nodes and
   labelled attributes are swapped for the new words without rebuilding any area. Areas
   need no wiring for this; an element may also name its key in data-label-key. */

/** @typedef {{key: string, params: Record<string, any>}} Source */

const ATTRS = ['title', 'aria-label', 'placeholder'];
/* the rack face draws its own words every frame; its keys are not on the DOM */
const SKIP = /^face:(?!tab\.|chin\.)/;
/* rows and tiles hold the user's data (titles, names), never relabelled */
const DATA = '[data-i], input, textarea, [contenteditable="true"]';
const MAX = 4000;

/** @param {(key: string, params?: Record<string, any>) => string} t */
export function createTracker(t) {
  /** @type {Map<string, Source>} */
  const byText = new Map();

  /** @param {string} key @param {Record<string, any>} params @param {string} text */
  function note(key, params, text) {
    if (SKIP.test(key) || !text.trim()) return;
    const had = byText.get(text);
    if (had && had.key === key) return;
    if (byText.size >= MAX) byText.delete(/** @type {string} */ (byText.keys().next().value));
    byText.set(text, { key, params });
  }

  /** @param {string} text */
  const sourceOf = (text) => byText.get(text) || byText.get(text.trim()) || null;

  /** @param {string} old */
  function fresh(old) {
    const src = sourceOf(old);
    if (!src) return null;
    const lead = old.match(/^\s*/)?.[0] || '';
    const trail = old.match(/\s*$/)?.[0] || '';
    return lead + t(src.key, src.params) + trail;
  }

  /** @param {ParentNode & Node} root */
  function relabel(root) {
    const doc = root.ownerDocument || /** @type {Document} */ (root);
    const walk = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    /** @type {[Text, string][]} */
    const swaps = [];
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const tn = /** @type {Text} */ (n);
      if (tn.parentElement?.closest(DATA) || tn.parentElement?.closest('[data-label-key]')) continue;
      const v = fresh(tn.nodeValue || '');
      if (v != null && v !== tn.nodeValue) swaps.push([tn, v]);
    }
    for (const [tn, v] of swaps) tn.nodeValue = v;
    for (const el of root.querySelectorAll(ATTRS.map((a) => `[${a}]`).join(','))) {
      if (el.closest('[data-i]')) continue;
      for (const a of ATTRS) {
        const old = el.getAttribute(a);
        const v = old == null ? null : fresh(old);
        if (v != null && v !== old) el.setAttribute(a, v);
      }
    }
    for (const el of root.querySelectorAll('[data-label-key]')) {
      const h = /** @type {HTMLElement} */ (el);
      h.textContent = t(/** @type {string} */ (h.dataset.labelKey));
    }
  }

  /**
   * The key behind an element the user pointed at: its data-label-key, else its own
   * words if t() handed them out. Null over the user's data.
   * @param {Element | null} el
   * @returns {string | null}
   */
  function keyAt(el) {
    if (!el || el.closest(DATA)) return null;
    const own = /** @type {HTMLElement | null} */ (el.closest('[data-label-key]'));
    if (own) return own.dataset.labelKey || null;
    for (let e = /** @type {Element | null} */ (el), i = 0; e && i < 4; e = e.parentElement, i++) {
      const s = sourceOf(e.textContent || '') || sourceOf(e.getAttribute('aria-label') || '');
      if (s) return s.key;
    }
    return null;
  }

  return { note, relabel, keyAt, size: () => byText.size };
}
