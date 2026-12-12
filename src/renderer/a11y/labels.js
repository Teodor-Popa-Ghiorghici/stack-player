/* Names for the a11y area's containers (B22), held in hidden elements and referenced with
   aria-labelledby. Not aria-label: the labels area (B14) offers right-click > Rename on any
   element whose aria-label is one of the app's words, and a container's word would then win
   over the face button or the library row under the pointer. One place to relabel, too. */

/** @param {{t: (k: string) => string}} o */
export function createNames(o) {
  const box = document.createElement('div');
  box.hidden = true;
  box.className = 'a11y-names';
  document.body.appendChild(box);
  /** @type {Map<string, HTMLElement>} */
  const byKey = new Map();
  /** The id of the hidden element that says t(key). @param {string} key */
  function id(key) {
    let e = byKey.get(key);
    if (!e) {
      e = document.createElement('span');
      e.id = `a11y-name-${key.replace(/[^\w-]+/g, '-')}`;
      e.textContent = o.t(key);
      box.appendChild(e);
      byKey.set(key, e);
    }
    return e.id;
  }
  return {
    id,
    /** @param {Element} el @param {string} key */
    label: (el, key) => el.setAttribute('aria-labelledby', id(key)),
    relabel: () => byKey.forEach((e, key) => (e.textContent = o.t(key))),
  };
}
