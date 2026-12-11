/* The library list to a screen reader (B22). The library keeps a virtual focus (the row
   with .focus) while the keyboard focus stays on the library itself, and reuses row
   elements as it scrolls. This names the parts (a group, a listbox of options), gives the
   focused row an id and points aria-activedescendant at it, so the row the arrows reach is
   the row that is read; selected rows say so. Nothing here moves focus or changes a row. */

/** @param {{t: (k: string, p?: any) => string}} o */
export function followLibrary(o) {
  /** @type {HTMLElement | null} */
  let root = null;
  /** @type {HTMLElement | null} */
  let scroller = null;
  let queued = false;

  function sync() {
    queued = false;
    if (!root || !scroller) return;
    const layer = scroller.querySelector('.lb-layer');
    if (layer && layer.getAttribute('role') !== 'listbox') {
      layer.setAttribute('role', 'listbox');
      layer.setAttribute('aria-multiselectable', 'true');
      layer.setAttribute('aria-label', o.t('a11y:region.list'));
    }
    let active = '';
    for (const c of /** @type {NodeListOf<HTMLElement>} */ (scroller.querySelectorAll('.lb-layer > [data-i]'))) {
      const id = `lb-opt-${c.dataset.i}`;
      if (c.id !== id) c.id = id;
      if (c.getAttribute('role') !== 'option') c.setAttribute('role', 'option');
      const sel = String(c.classList.contains('sel'));
      if (c.getAttribute('aria-selected') !== sel) c.setAttribute('aria-selected', sel);
      if (c.classList.contains('focus') && !c.hidden) active = id;
    }
    for (const e of [root, scroller]) {
      if (active) { if (e.getAttribute('aria-activedescendant') !== active) e.setAttribute('aria-activedescendant', active); }
      else if (e.hasAttribute('aria-activedescendant')) e.removeAttribute('aria-activedescendant');
    }
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(sync); } };
  const mo = new MutationObserver(queue);

  /** Finds the library once it exists. @returns {boolean} attached */
  function attach() {
    const r = /** @type {HTMLElement | null} */ (document.querySelector('.lb'));
    const s = /** @type {HTMLElement | null} */ (r?.querySelector('.lb-scroll'));
    if (!r || !s) return false;
    root = r;
    scroller = s;
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', o.t('a11y:region.library'));
    /* the list scrolls: a keyboard must be able to reach it (it moves the same focus) */
    scroller.tabIndex = 0;
    scroller.setAttribute('role', 'group');
    scroller.setAttribute('aria-label', o.t('a11y:region.list'));
    mo.observe(scroller, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'data-i', 'hidden'] });
    sync();
    return true;
  }
  return { attach, sync, relabel: () => root && (root.setAttribute('aria-label', o.t('a11y:region.library')), scroller?.setAttribute('aria-label', o.t('a11y:region.list'))) };
}
