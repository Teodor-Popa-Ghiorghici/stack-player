/* Names for fields that show their label beside them but are not tied to it (B22): a
   select or input whose row starts with a .th-name word (the theme editor) is labelled by
   that word. Watches the page for such fields as dialogs draw them; a field that already
   has a name (label, aria-label, title) is left alone. */

let seq = 0;

/** @param {HTMLElement} f */
function name(f) {
  if (f.hasAttribute('aria-label') || f.hasAttribute('aria-labelledby') || f.title || /** @type {HTMLInputElement} */ (f).labels?.length) return;
  let lab = /** @type {HTMLElement | null} */ (f.previousElementSibling);
  if (!lab || !lab.classList.contains('th-name')) lab = /** @type {HTMLElement | null} */ (f.closest('.th-row')?.querySelector('.th-name') ?? null);
  if (!lab) return;
  if (!lab.id) lab.id = `a11y-name-${++seq}`;
  f.setAttribute('aria-labelledby', lab.id);
}

/** Labels what is there now and what is drawn later. */
export function nameFields() {
  const pass = (/** @type {ParentNode} */ n) => n.querySelectorAll?.('select, input:not([type=hidden])').forEach((f) => name(/** @type {HTMLElement} */ (f)));
  pass(document);
  new MutationObserver((ms) => {
    for (const m of ms) for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue;
      const e = /** @type {HTMLElement} */ (n);
      if (e.matches('select, input')) name(e);
      else if (e.querySelector('select, input')) pass(e);
    }
  }).observe(document.body, { childList: true, subtree: true });
}
