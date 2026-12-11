/* Small element makers for the edit panel (B19). Words come from keys (B14 relabels them
   in place); `text` is for the user's own data (a profile's name, a button's words). */

/**
 * @param {string} tag
 * @param {{key?: string, text?: string, cls?: string, testid?: string, disabled?: boolean, click?: () => void}} o
 * @param {(k: string, p?: any) => string} t
 * @returns {HTMLElement}
 */
export function el(tag, o, t) {
  const e = document.createElement(tag);
  if (o.key) { e.textContent = t(o.key); e.dataset.labelKey = o.key; }
  if (o.text != null) e.textContent = o.text;
  if (o.cls) e.className = o.cls;
  if (o.testid) e.dataset.testid = o.testid;
  if (o.disabled) /** @type {HTMLButtonElement} */ (e).disabled = true;
  // ui-only: the click given is a commands.run of the panel
  if (o.click) e.addEventListener('click', o.click);
  return e;
}

/**
 * A labelled drop-down.
 * @param {{value: string, label: string, options: [string, string][], change: (v: string) => void, testid?: string}} o
 */
export function select(o) {
  const wrap = document.createElement('label');
  wrap.className = 'em-field';
  const s = document.createElement('span');
  s.textContent = o.label;
  const sel = document.createElement('select');
  if (o.testid) sel.dataset.testid = o.testid;
  for (const [v, words] of o.options) {
    const op = document.createElement('option');
    op.value = v;
    op.textContent = words;
    sel.appendChild(op);
  }
  sel.value = o.value;
  // ui-only: the change given is a commands.run of the panel
  sel.addEventListener('change', () => o.change(sel.value));
  wrap.append(s, sel);
  return wrap;
}
