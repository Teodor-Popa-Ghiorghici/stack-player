/* The tools' window: one modal box over the app. Escape and the close button run
   `lyricstools.close`; the box holds keys inside it (B11 leaves plain keys to a modal). */
import { el, cmdButton } from '../library/dom.js';

/**
 * @param {{commands: import('../../contracts/commands.js').Commands, t: (k: string, p?: any) => string}} o
 */
export function createFrame(o) {
  /** @type {HTMLElement | null} */
  let box = null;
  /** @type {Element | null} */
  let before = null;
  return {
    /** @param {string} kind @param {string} titleKey @returns {HTMLElement} the body to fill */
    open(kind, titleKey) {
      if (!box) before = document.activeElement;
      box?.remove();
      box = el('div', `lt-dialog lt-${kind}`);
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', o.t(titleKey));
      box.addEventListener('keydown', (ev) => ev.key === 'Escape' && (ev.preventDefault(), void o.commands.run('lyricstools.close')));
      const head = el('div', 'lt-head');
      head.append(el('h3', null, o.t(titleKey)), cmdButton(o.commands, o.t('lyricstools:close'), 'lyricstools.close', undefined, 'lt-close'));
      const body = el('div', 'lt-body');
      box.append(head, body);
      document.body.appendChild(box);
      return body;
    },
    close() {
      box?.remove();
      box = null;
      if (before instanceof HTMLElement) before.focus();
      before = null;
    },
    box: () => box,
  };
}
