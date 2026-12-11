/* B16: the sidebar's pinned places (top) and playlists (folders, playlists, smart
   playlists, history, the year in review), added through B10's EXTRA_SIDE. Entries are
   B10's own `.lb-src` rows, so a click shows the place and a drag of rows drops on them. */
import { EXTRA_SIDE } from '../library/side.js';
import { EXTRA_DROPS } from '../library/places.js';
import { el, cmdButton } from '../library/dom.js';
import { flatten } from '../../shared/playlists/tree.js';
import { PLACE_OF_KIND } from './places.js';

/** @typedef {import('./index.js').PlaylistsCtx} PlaylistsCtx */

const MARK = /** @type {Record<string, string>} */ ({ list: '♪', smart: '✦', folder: '' });

/** @param {PlaylistsCtx} P */
export function registerSide(P) {
  const { t, commands } = P;
  /** @param {string} place @param {string} label @param {{count?: number | null, depth?: number, mark?: string}} [o] */
  const entry = (place, label, o = {}) => {
    const d = el('div', 'lb-src pl-src');
    d.dataset.place = place;
    d.setAttribute('role', 'button');
    d.style.setProperty('--depth', String(o.depth || 0));
    if (o.mark) d.appendChild(el('span', 'mk', o.mark));
    d.appendChild(el('span', 'nm', label));
    if (o.count != null) d.appendChild(el('span', 'ct', String(o.count)));
    d.title = label;
    return d;
  };
  /** A small control inside an entry: runs its command, not the entry's. @param {string} text @param {string} cmd @param {unknown} arg @param {string} label */
  const knob = (text, cmd, arg, label) => {
    const k = el('span', 'pl-knob', text);
    k.setAttribute('role', 'button');
    k.setAttribute('aria-label', label);
    k.addEventListener('click', (ev) => (ev.stopPropagation(), commands.run(cmd, arg)));
    return k;
  };

  EXTRA_SIDE.push({
    at: 'top',
    async render() {
      const pins = P.pins();
      if (!pins.length) return [];
      return [el('h4', null, t('playlists:side.pinned')), ...pins.map((p) => {
        const e = entry(p.place, p.name, { mark: '📌' });
        e.appendChild(knob('×', 'playlists.unpin', p.place, t('playlists:act.unpin')));
        return e;
      })];
    },
  });

  EXTRA_SIDE.push({
    at: 'end',
    async render() {
      if (!P.api()) return [];
      const rows = await P.refreshRows();
      const closed = new Set(/** @type {string[]} */ (P.settings.get('playlists.collapsed')));
      const head = el('h4', 'pl-head');
      head.append(
        el('span', null, t('playlists:side.playlists')),
        cmdButton(commands, '+', 'playlists.new', undefined, 'pl-add'),
        cmdButton(commands, '✦', 'playlists.new-smart', undefined, 'pl-add'),
      );
      for (const b of head.querySelectorAll('button')) b.title = t(b.textContent === '+' ? 'playlists:cmd.new' : 'playlists:cmd.new-smart');
      const out = [head, entry('history', t('playlists:place.history'), { mark: '◷' })];
      for (const { row: r, depth } of flatten(rows, closed)) {
        const e = entry(`${PLACE_OF_KIND[r.kind]}:${r.id}`, r.name, { depth, count: r.kind === 'list' ? r.count : null, mark: MARK[r.kind] });
        if (r.kind === 'folder') e.prepend(knob(closed.has(r.id) ? '▸' : '▾', 'playlists.toggle-folder', r.id, t('playlists:act.toggleFolder')));
        out.push(e);
      }
      return out;
    },
  });
  /* rows dragged onto a playlist are added to it */
  EXTRA_DROPS.set('playlist', 'playlists.drop');
}
