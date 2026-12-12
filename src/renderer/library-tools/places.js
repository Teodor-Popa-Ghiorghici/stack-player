/* B26: the tools' library places: 'dupes' (copies of one song, the one to keep first),
   'nocover' (albums without a cover, each with the images found in its folders) and
   'onthisday' (albums first played a year ago today). Added through B10's EXTRA_PLACES and
   a "Tools" section at the end of the sidebar (EXTRA_SIDE). */
import { EXTRA_PLACES } from '../library/places.js';
import { EXTRA_SIDE } from '../library/side.js';
import { el, cmdButton } from '../library/dom.js';

/** @typedef {{t: (k: string, p?: any) => string, commands: {run: (id: string, args?: unknown) => unknown},
 *   api: () => import('./api.js').ToolsApi | null, choices: Map<string, {path: string, name: string}[]>}} ToolsCtx */

/** @param {number} s */
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
/** @param {import('../../contracts/library.js').Track} t */
const format = (t) => [String(t.codec || '').toUpperCase(), t.bitDepth && t.sampleRate ? `${t.bitDepth}/${t.sampleRate / 1000}` : ''].filter(Boolean).join(' ');

/** @param {ToolsCtx} T */
export function registerToolPlaces(T) {
  const { t, commands } = T;
  const none = async () => ({ items: [], total: 0 });
  /** @param {HTMLElement} page */
  const noDb = (page) => page.appendChild(el('p', 'tl-empty', t('tools:noDb')));

  EXTRA_PLACES.set('dupes', (id) => ({
    id, title: t('tools:place.dupes'), parent: null, layout: 'list', sortable: false, fetch: none,
    actions: [{ label: t('tools:act.refresh'), cmd: 'library.show', args: id }],
    async render(host) {
      const page = el('div', 'tl');
      host.replaceChildren(page);
      const api = T.api();
      if (!api) return void noDb(page);
      const groups = await api.dupes();
      if (!page.isConnected) return;
      if (!groups.length) return void page.appendChild(el('p', 'tl-empty', t('tools:dupes.none')));
      const extra = groups.flatMap((g) => g.tracks.filter((x) => x.id !== g.best));
      page.append(el('p', null, t('tools:dupes.summary', { groups: groups.length, extra: extra.length })),
        cmdButton(commands, t('tools:act.labelDupes'), 'tools.label-dupes'));
      for (const g of groups) {
        const box = el('section', 'tl-group');
        box.appendChild(el('h3', null, `${g.tracks[0].artist} · ${g.tracks[0].title}`));
        for (const x of g.tracks) {
          const row = el('div', x.id === g.best ? 'tl-row best' : 'tl-row');
          row.append(el('b', null, x.id === g.best ? t('tools:dupes.keep') : ''), el('span', 'fmt', format(x)), el('span', null, mmss(x.duration)), el('span', 'path', x.path));
          row.appendChild(cmdButton(commands, t('tools:act.play'), 'player.play-track', x.id));
          box.appendChild(row);
        }
        page.appendChild(box);
      }
    },
  }));

  EXTRA_PLACES.set('nocover', (id) => ({
    id, title: t('tools:place.nocover'), parent: null, layout: 'list', sortable: false, fetch: none,
    async render(host) {
      const page = el('div', 'tl');
      host.replaceChildren(page);
      const api = T.api();
      if (!api) return void noDb(page);
      const albums = await api.noCovers();
      if (!page.isConnected) return;
      page.appendChild(el('p', 'tl-empty', albums.length ? t('tools:covers.summary', { count: albums.length }) : t('tools:covers.none')));
      for (const a of albums) {
        const box = el('section', 'tl-group');
        box.append(el('h3', null, `${a.artist} · ${a.title}`));
        const found = T.choices.get(a.id);
        if (!found) box.appendChild(cmdButton(commands, t('tools:act.findImages'), 'tools.cover-find', a.id));
        else if (!found.length) box.appendChild(el('p', 'tl-empty', t('tools:covers.noImages')));
        else for (const c of found) box.appendChild(cmdButton(commands, t('tools:act.useImage', { name: c.name }), 'tools.cover-use', { album: a.id, path: c.path }, 'tl-pick'));
        page.appendChild(box);
      }
    },
  }));

  EXTRA_PLACES.set('onthisday', (id) => ({
    id, title: t('tools:place.onthisday'), subtitle: t('tools:onthisday.sub'), parent: null, layout: 'grid', sortable: false,
    fetch: async (offset, limit) => {
      const all = (await T.api()?.onThisDay(1)) || [];
      return { items: all.slice(offset, offset + limit).map((album) => ({ type: /** @type {const} */ ('album'), album })), total: all.length };
    },
  }));

  EXTRA_SIDE.push({
    at: 'end',
    async render() {
      if (!T.api()) return [];
      const entry = (/** @type {string} */ place) => {
        const d = el('div', 'lb-src');
        d.dataset.place = place;
        d.setAttribute('role', 'button');
        d.appendChild(el('span', 'nm', t(`tools:place.${place}`)));
        return d;
      };
      return [el('h4', null, t('tools:side.tools')), entry('dupes'), entry('nocover'), entry('onthisday')];
    },
  });
}
