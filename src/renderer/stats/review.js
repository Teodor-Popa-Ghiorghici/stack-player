/* B16: the year in review, from the local listening log only: time listened, plays,
   discoveries, the busiest day, a month-by-month chart, top artists, albums, tracks and
   genres. A library place ('review:<year>') whose page this module draws. */
import { EXTRA_PLACES } from '../library/places.js';
import { el, cmdButton } from '../library/dom.js';

/**
 * @param {{t: (k: string, p?: any) => string, commands: {run: (id: string, args?: unknown) => unknown},
 *   api: () => import('../playlists/api.js').PlaylistApi | null}} o
 */
export function registerReview(o) {
  const { t, commands } = o;
  /** @param {number} ms */
  const hours = (ms) => Math.round(ms / 360000) / 10;

  /** @param {HTMLElement} host @param {number} year */
  async function draw(host, year) {
    const page = el('div', 'rv');
    host.replaceChildren(page);
    const api = o.api();
    if (!api) return void page.appendChild(el('p', null, t('playlists:note.noDb')));
    const r = await api.review(year);
    if (!page.isConnected) return;
    const years = [...new Set([...(r.years || []), new Date().getFullYear(), year])].sort((a, b) => b - a);
    const nav = el('div', 'rv-years');
    for (const y of years) nav.appendChild(cmdButton(commands, String(y), 'library.show', `review:${y}`, y === year ? 'on' : ''));
    nav.append(el('span', 'sp'), cmdButton(commands, t('playlists:act.exportListens'), 'playlists.export-listens', { year }));
    page.appendChild(nav);
    if (!r.plays) return void page.appendChild(el('p', 'rv-empty', t('playlists:review.empty', { year: String(year) })));

    const cards = el('div', 'rv-cards');
    /** @param {string} key @param {Record<string, unknown>} p */
    const card = (key, p) => {
      const c = el('div', 'rv-card');
      c.append(el('b', null, t(`playlists:review.${key}.n`, p)), el('span', null, t(`playlists:review.${key}.label`, p)));
      cards.appendChild(c);
    };
    card('hours', { n: hours(r.ms) });
    card('plays', { n: r.plays });
    card('tracks', { n: r.tracks });
    card('artists', { n: r.artists });
    card('firsts', { n: r.firsts });
    if (r.busiest) card('busiest', { day: new Date(`${r.busiest.day}T12:00:00`).toLocaleDateString(document.documentElement.lang || undefined, { dateStyle: 'medium' }), n: hours(r.busiest.ms) });
    page.appendChild(cards);

    const max = Math.max(1, ...r.months.map((/** @type {any} */ m) => m.ms));
    const chart = el('div', 'rv-months');
    chart.setAttribute('role', 'img');
    chart.setAttribute('aria-label', t('playlists:review.months'));
    for (const m of r.months) {
      const col = el('div', 'rv-month');
      const bar = el('i');
      bar.style.height = `${Math.round((m.ms / max) * 100)}%`;
      col.title = t('playlists:review.monthTip', { n: hours(m.ms), plays: m.plays });
      col.append(bar, el('span', null, new Date(2000, m.month - 1, 1).toLocaleDateString(document.documentElement.lang || undefined, { month: 'short' })));
      chart.appendChild(col);
    }
    page.append(el('h3', null, t('playlists:review.months')), chart);

    const lists = el('div', 'rv-lists');
    /** @param {string} key @param {any[]} rows @param {(r: any) => string} sub @param {(r: any) => string | null} place */
    const top = (key, rows, sub, place) => {
      if (!rows.length) return;
      const box = el('section');
      box.appendChild(el('h3', null, t(`playlists:review.top.${key}`)));
      const ol = el('ol');
      for (const x of rows) {
        const li = el('li');
        const to = place(x);
        li.append(to ? cmdButton(commands, x.name || t('library:unknown'), 'library.show', to, 'link') : el('b', null, x.name || t('library:unknown')), el('span', null, sub(x)));
        ol.appendChild(li);
      }
      box.appendChild(ol);
      lists.appendChild(box);
    };
    const plays = (/** @type {any} */ x) => t('playlists:review.playsN', { n: x.plays });
    top('artists', r.artists, plays, (x) => `artist:${x.id}`);
    top('albums', r.albums, (x) => `${x.artist} · ${plays(x)}`, (x) => `album:${x.id}`);
    top('tracks', r.tracks, (x) => `${x.artist} · ${plays(x)}`, () => null);
    top('genres', r.genres, plays, (x) => `genre:${x.name}`);
    page.appendChild(lists);
  }

  EXTRA_PLACES.set('review', (id, arg) => {
    const year = Number(arg) || new Date().getFullYear();
    return {
      id,
      title: t('playlists:review.title', { year: String(year) }),
      parent: 'history',
      layout: 'list',
      sortable: false,
      fetch: async () => ({ items: [], total: 0 }),
      render: (host) => void draw(host, year),
    };
  });
}
