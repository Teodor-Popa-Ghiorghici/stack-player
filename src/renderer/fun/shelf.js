/* B26 record shop shelf: the library's albums as spines on a shelf, in a little 3D; a
   spine under the pointer slides out, a click (or Enter) opens the album. A library place
   ('shelf') with a sidebar entry. Spine colours come from the album's id. */
import { EXTRA_PLACES } from '../library/places.js';
import { EXTRA_SIDE } from '../library/side.js';

const MAX = 600;
/** @param {string} s */
export const hueOf = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 360;

/** @param {{t: (k: string, p?: any) => string, commands: {run: (id: string, args?: unknown) => unknown}, library: () => any, db?: () => any}} o */
export function registerShelf(o) {
  EXTRA_PLACES.set('shelf', (id) => ({
    id, title: o.t('fun:shelf.title'), parent: null, layout: 'list', sortable: false,
    fetch: async () => ({ items: [], total: 0 }),
    async render(host) {
      const page = document.createElement('div');
      page.className = 'fn-shop';
      host.replaceChildren(page);
      // The DB bridge first: the library screen's client may still be the fake one here.
      // Right after a scan the albums table can read empty for a moment, so look again.
      const q = { limit: MAX, sort: 'artist' };
      const load = () => {
        const db = o.db?.();
        return Promise.resolve(db?.library?.call ? db.library.call('albums', q) : o.library()?.albums(q)).catch(() => null);
      };
      let r = await load();
      for (let i = 0; i < 4 && page.isConnected && !r?.items?.length; i++) r = await new Promise((ok) => setTimeout(ok, 400)).then(load);
      if (!page.isConnected) return;
      const albums = r?.items || [];
      if (!albums.length) return void (page.textContent = o.t('fun:shelf.empty'));
      /** @type {HTMLElement | null} */
      let shelf = null;
      for (let i = 0; i < albums.length; i++) {
        if (i % 40 === 0) shelf = page.appendChild(Object.assign(document.createElement('div'), { className: 'fn-shelf' }));
        const a = albums[i];
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'fn-spine';
        b.style.setProperty('--hue', String(hueOf(a.id)));
        b.style.setProperty('--w', String(18 + Math.min(14, Math.round((a.trackCount || 8) * 1.2))));
        b.textContent = a.title;
        b.title = o.t('fun:shelf.spine', { artist: a.artist, title: a.title });
        b.dataset.album = a.id;
        b.addEventListener('click', () => o.commands.run('library.show', `album:${a.id}`));
        shelf?.appendChild(b);
      }
    },
  }));
  EXTRA_SIDE.push({
    at: 'end',
    render: async () => {
      const d = document.createElement('div');
      d.className = 'lb-src';
      d.dataset.place = 'shelf';
      d.setAttribute('role', 'button');
      const nm = d.appendChild(document.createElement('span'));
      nm.className = 'nm';
      nm.textContent = o.t('fun:shelf.side');
      return [d];
    },
  });
}
