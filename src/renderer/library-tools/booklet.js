/* B26 liner notes: an album's notes shown like a CD booklet (pages turned with the arrows
   or the buttons), with an Edit view. Every button runs a command; the overlay only draws. */
import { el, cmdButton } from '../library/dom.js';
import { bookletPages } from '../../shared/library-tools/notes.js';

/** @type {Record<string, [string, number?]>} */
const KEYS = { Escape: ['tools.notes-close'], ArrowRight: ['tools.notes-turn', 1], ArrowLeft: ['tools.notes-turn', -1] };

/** @param {{t: (k: string, p?: any) => string, commands: {run: (id: string, args?: unknown) => unknown}}} o */
export function createBooklet(o) {
  const { t, commands } = o;
  const S = { album: '', title: '', text: '', page: 0, editing: false };
  /** @type {HTMLElement | null} */
  let root = null;
  /** @type {HTMLTextAreaElement | null} */
  let area = null;

  function draw() {
    if (!root) return;
    const card = el('div', 'tl-booklet');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    /* plain keys stay inside a dialog (keys/index.js): Escape and the page arrows are heard here */
    card.addEventListener('keydown', (ev) => KEYS[ev.key] && !(S.editing && ev.key !== 'Escape') && commands.run(...KEYS[ev.key]));
    const h = el('h2', null, t('tools:notes.title', { album: S.title }));
    h.id = 'tl-booklet-h';
    card.setAttribute('aria-labelledby', h.id);
    card.appendChild(h);
    const bar = el('div', 'tl-bar');
    if (S.editing) {
      area = el('textarea', 'tl-text');
      area.value = S.text;
      area.setAttribute('aria-labelledby', h.id);
      card.appendChild(area);
      bar.append(cmdButton(commands, t('tools:act.save'), 'tools.notes-save'), cmdButton(commands, t('tools:act.cancel'), 'tools.notes-view'));
    } else {
      area = null;
      const pages = bookletPages(S.text);
      S.page = Math.min(S.page, Math.max(0, pages.length - 1));
      const leaf = el('div', 'tl-page', pages[S.page] ?? t('tools:notes.empty'));
      card.appendChild(leaf);
      if (pages.length > 1) bar.append(cmdButton(commands, '‹', 'tools.notes-turn', -1), el('span', null, t('tools:notes.page', { n: S.page + 1, of: pages.length })), cmdButton(commands, '›', 'tools.notes-turn', 1));
      bar.append(cmdButton(commands, t('tools:act.edit'), 'tools.notes-edit'));
    }
    bar.appendChild(cmdButton(commands, t('tools:act.close'), 'tools.notes-close'));
    card.appendChild(bar);
    root.replaceChildren(card);
    (area || /** @type {HTMLElement} */ (bar.lastChild)).focus();
  }

  return {
    S,
    isOpen: () => !!root,
    /** @param {string} album @param {string} title @param {string} text */
    open(album, title, text) {
      Object.assign(S, { album, title, text, page: 0, editing: false });
      root ??= document.body.appendChild(el('div', 'tl-veil'));
      draw();
    },
    close() {
      root?.remove();
      root = null;
    },
    /** @param {number} by */
    turn(by) {
      S.page = Math.max(0, S.page + by);
      draw();
    },
    /** @param {boolean} on */
    edit(on) {
      S.editing = on;
      draw();
    },
    value: () => area?.value ?? S.text,
    /** @param {string} text */
    saved(text) {
      S.text = text;
      S.editing = false;
      draw();
    },
  };
}
