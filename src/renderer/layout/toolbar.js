/* A toolbar of the layout (B19): one DOM button per entry of its bar. A press runs the
   button's command (or its short sequence) through `layout.press`; a right-click runs
   its right-click command, or offers to rename it (B14). In edit mode a press selects
   the button instead and the button can be dragged (src/renderer/editmode/). */
import { ICON_GLYPHS } from './icons.js';
import { SLOT_LABELS } from '../../shared/layout/slots.js';
import { buttonName } from '../../shared/a11y/names.js';

/**
 * The key a button's words are kept under: renaming it (edit mode or right-click) writes
 * this key into labels.json. A face button keeps the face's own key, so the canvas and
 * the toolbar say the same thing; a button of the layout's own has a key of its own.
 * @param {string} id @param {import('../../shared/layout/doc.js').Button} b
 */
export const labelKeyOf = (id, b) => b.label || (b.slot && SLOT_LABELS[b.slot]) || `layout:btn.${id}`;

/**
 * @param {{t: (k: string, p?: any) => string, overlay: () => Record<string, string>,
 *   commands: import('../../contracts/commands.js').Commands}} o
 */
export function createToolbars(o) {
  const { t, commands } = o;
  /* a right-click on a toolbar button is the layout's (its right-click command, or the
     rename menu): heard on the window, before the labels area's own capture on the document */
  // ui-only: finds the toolbar button under the pointer, then runs layout.alt
  window.addEventListener('contextmenu', (ev) => {
    const el = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (ev.target).closest?.('.lay-btn'));
    if (!el?.dataset.button) return;
    ev.preventDefault();
    ev.stopPropagation();
    void commands.run('layout.alt', { id: el.dataset.button, x: ev.clientX, y: ev.clientY }).catch(() => {});
  }, true);
  /** The words on a button: its own name if the user gave one, else its key's, else its command's. @param {string} id @param {import('../../shared/layout/doc.js').Button} b */
  function words(id, b) {
    const key = labelKeyOf(id, b);
    if (key.startsWith('layout:btn.') && !Object.hasOwn(o.overlay(), key)) {
      const c = commands.get(b.seq?.[0] || b.cmd);
      return c ? t(c.labelKey) : b.cmd;
    }
    return t(key);
  }

  /**
   * @param {HTMLElement} host @param {string} bar @param {import('../../shared/layout/doc.js').LayoutDoc} doc
   * @param {{dir: 'row' | 'col', chin?: boolean}} how
   */
  function render(host, bar, doc, how) {
    host.replaceChildren();
    host.dataset.bar = bar;
    host.classList.add('lay-bar', `lay-bar-${how.dir}`);
    for (const id of doc.bars[bar]?.items || []) host.appendChild(button(id, doc.buttons[id], how));
    refresh(host);
  }

  /** @param {string} id @param {import('../../shared/layout/doc.js').Button} b @param {{chin?: boolean}} how */
  function button(id, b, how) {
    const el = document.createElement('button');
    el.className = `appbtn lay-btn${how.chin ? ' lay-chin' : ''}`;
    for (const k of /** @type {const} */ (['shape', 'fill', 'texture'])) if (b[k]) el.classList.add(`lay-${k}-${b[k]}`);
    el.dataset.button = id;
    el.dataset.labelKey = labelKeyOf(id, b);
    el.dataset.cmd = b.cmd;
    el.style.whiteSpace = 'nowrap';
    if (b.w) el.style.width = `${b.w}px`;
    if (b.icon && ICON_GLYPHS[b.icon]) {
      const i = document.createElement('span');
      i.className = 'lay-icon';
      i.setAttribute('aria-hidden', 'true');
      i.textContent = ICON_GLYPHS[b.icon];
      el.appendChild(i);
    }
    const w = document.createElement('span');
    w.className = 'lay-words';
    w.textContent = words(id, b);
    el.appendChild(w);
    el.title = w.textContent;
    /* B22: a screen reader says the command's words, not the engraving ("|<<") */
    const c = commands.get(b.seq?.[0] || b.cmd);
    el.setAttribute('aria-label', buttonName(w.textContent, c?.labelKey ? t(c.labelKey) : ''));
    if (!commands.has(b.cmd)) el.disabled = true;
    el.addEventListener('click', () => void commands.run('layout.press', id).catch(() => {}));
    return el;
  }

  /** Lit while the button's command is on (shuffle, EQ, ...). @param {ParentNode} root */
  function refresh(root) {
    for (const el of root.querySelectorAll('.lay-btn')) {
      const c = commands.get(/** @type {HTMLElement} */ (el).dataset.cmd || '');
      const on = !!c?.toggled;
      el.classList.toggle('on', on);
      if (c?.toggled !== undefined) el.setAttribute('aria-pressed', String(on));
    }
  }
  return { render, refresh, words };
}
