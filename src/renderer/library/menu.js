/* A small pop-up of command entries: the right-click menu over picked rows, the columns menu. */
import { el, cmdButton } from './dom.js';

/** @typedef {{label: string, id: string, args?: unknown} | '-'} Entry */

/** The right-click menu: each entry is a library command. */
export const ROW_MENU = ['play', 'play-next', 'queue', '-', 'edit-info', 'edit-album', 'label', 'unlabel', 'favourite', '-', 'move-to-folder', 'autosort'];

/** @param {{host: HTMLElement, commands: {run: (id: string, args?: unknown) => unknown}}} o */
export function createMenu(o) {
  /** @type {HTMLElement | null} */
  let m = null;
  const close = () => {
    m?.remove();
    m = null;
  };
  return {
    close,
    /** @param {number} x @param {number} y client coordinates @param {Entry[]} entries */
    open(x, y, entries) {
      close();
      m = el('div', 'lb-menu');
      m.setAttribute('role', 'menu');
      for (const it of entries) m.appendChild(it === '-' ? el('hr') : cmdButton(o.commands, it.label, it.id, it.args));
      o.host.appendChild(m);
      const r = o.host.getBoundingClientRect();
      m.style.left = `${Math.max(0, Math.min(x - r.left, r.width - m.offsetWidth - 4))}px`;
      m.style.top = `${Math.max(0, Math.min(y - r.top, r.height - m.offsetHeight - 4))}px`;
    },
    isOpen: () => !!m,
  };
}
