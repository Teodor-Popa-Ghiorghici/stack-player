/* Drawing one row or tile into a reused cell. A cell is rebuilt from its item each time
   (a screenful is ~40 cells, so this stays well under a frame). */
import { el } from './dom.js';
import { clock, formatOf } from '../../shared/library-view/album.js';

/** @typedef {import('./places.js').Item} Item */
/** @typedef {import('../../contracts/library.js').Track} Track */

/** Track table columns: width in the grid template, and how a track shows in it. */
export const COLUMNS = /** @type {Record<string, {w: string, sort?: string, get: (t: Track) => string}>} */ ({
  no: { w: '36px', get: (t) => (t.trackNo ? String(t.trackNo) : '') },
  title: { w: 'minmax(0, 2fr)', sort: 'title', get: (t) => t.title },
  artist: { w: 'minmax(0, 1.2fr)', sort: 'artist', get: (t) => t.artist },
  album: { w: 'minmax(0, 1.2fr)', sort: 'album', get: (t) => t.album },
  albumArtist: { w: 'minmax(0, 1fr)', get: (t) => t.albumArtist || t.artist },
  genre: { w: 'minmax(0, 0.8fr)', get: (t) => t.genre || '' },
  year: { w: '52px', sort: 'year', get: (t) => (t.year ? String(t.year) : '') },
  duration: { w: '56px', sort: 'duration', get: (t) => clock(t.duration) },
  format: { w: '96px', get: (t) => formatOf(t) },
  /* B16: half stars */
  rating: { w: '64px', get: (t) => (t.rating ? '★'.repeat(Math.floor(t.rating)) + (t.rating % 1 ? '½' : '') : '') },
  /* B16: the listening log's time (history) */
  played: { w: '132px', get: (t) => (t.playedAt ? new Date(t.playedAt).toLocaleString(document.documentElement.lang || undefined, { dateStyle: 'short', timeStyle: 'short' }) : '') },
});
export const COLUMN_IDS = Object.keys(COLUMNS);

/* B14: a fixed-width column widens to fit its heading in a long language */
/** @param {string[]} cols @param {(c: string) => number} [need] the heading's width in px */
export const template = (cols, need) =>
  cols
    .filter((c) => COLUMNS[c])
    .map((c) => {
      const w = COLUMNS[c].w;
      const px = need && w.endsWith('px') ? Math.ceil(need(c)) : 0;
      return px > parseFloat(w) ? `${px}px` : w;
    })
    .join(' ');

/**
 * @typedef {object} CellCtx
 * @property {(k: string, p?: Record<string, string | number>) => string} t
 * @property {string[]} columns
 * @property {(cell: HTMLElement, coverId: string | undefined, seed: string) => void} cover
 * @property {(i: number) => boolean} selected
 * @property {string | null} nowId     the playing track
 * @property {number} focus            the keyboard's row
 */

/** A row's identity: when it is unchanged only the marks (picked, focus, playing) move,
 * so the node under the pointer survives a click and a double click still lands.
 * @param {Item | undefined} item @param {number} i @param {CellCtx} c */
function keyOf(item, i, c) {
  if (!item) return `${i}|`;
  const id = item.type === 'track' ? item.track.id : item.type === 'album' ? item.album.id : item.type === 'artist' ? item.artist.id
    : item.type === 'facet' ? item.facet.key : item.type === 'folder' ? item.folder.path : `disc${item.disc}`;
  return `${i}|${item.type}|${id}|${c.columns.join()}`;
}
/** @param {HTMLElement} cell @param {Item | undefined} item @param {number} i @param {CellCtx} c */
function marks(cell, item, i, c) {
  cell.classList.toggle('sel', c.selected(i));
  cell.classList.toggle('focus', c.focus === i);
  cell.classList.toggle('now', item?.type === 'track' && item.track.id === c.nowId);
  const k = keyOf(item, i, c);
  if (cell.dataset.key === k) return true;
  cell.dataset.key = k;
  return false;
}

/** @param {HTMLElement} cell @param {Item | undefined} item @param {number} i @param {CellCtx} c */
export function fillRow(cell, item, i, c) {
  if (cell.className.startsWith('lb-row') && marks(cell, item, i, c)) return;
  cell.replaceChildren();
  cell.className = 'lb-row';
  cell.draggable = !!item && item.type !== 'disc';
  marks(cell, item, i, c);
  if (!item) {
    cell.classList.add('wait');
    return;
  }
  cell.dataset.type = item.type;
  if (item.type === 'track') {
    cell.classList.add('track');
    cell.dataset.id = item.track.id;
    for (const col of c.columns) {
      const def = COLUMNS[col];
      if (def) cell.appendChild(el('span', `c-${col}`, def.get(item.track)));
    }
    cell.title = [item.track.title, item.track.artist, item.track.album].filter(Boolean).join('\n');
    return;
  }
  cell.classList.add('wide');
  if (item.type === 'disc') {
    cell.classList.add('disc');
    cell.append(el('b', null, c.t('library:album.disc', { n: item.disc })), el('span', null, `${c.t('library:count.tracks', { count: item.count })} · ${clock(item.duration)}`));
    return;
  }
  const [name, sub] =
    item.type === 'album'
      ? [item.album.title, `${c.t('library:kind.album')} · ${item.album.artist}`]
      : item.type === 'artist'
        ? [item.artist.name, c.t('library:count.albumsTracks', { albums: item.artist.albumCount, count: item.artist.trackCount })]
        : item.type === 'facet'
          ? [item.facet.name, c.t('library:count.tracks', { count: item.facet.trackCount })]
          : [item.folder.name, c.t('library:count.tracks', { count: item.folder.trackCount })];
  cell.append(el('b', null, name || c.t('library:unknown')), el('span', null, sub));
}

/** @param {HTMLElement} cell @param {Item | undefined} item @param {number} i @param {CellCtx} c */
export function fillTile(cell, item, i, c) {
  if (cell.className.startsWith('lb-tile') && marks(cell, item, i, c)) return;
  cell.replaceChildren();
  cell.className = 'lb-tile';
  cell.draggable = !!item;
  marks(cell, item, i, c);
  if (!item || item.type !== 'album') {
    cell.classList.add('wait');
    return;
  }
  cell.dataset.type = 'album';
  const a = item.album;
  const art = el('div', 'art');
  c.cover(art, a.coverId, `${a.artist}|${a.title}`);
  const play = el('span', 'pl', '▶');
  play.dataset.act = 'play';
  art.appendChild(play);
  const hours = clock(a.duration);
  cell.append(art, el('b', null, a.title || c.t('library:unknown')), el('i', null, a.artist), el('small', null, [a.year, c.t('library:count.tracks', { count: a.trackCount }), hours].filter(Boolean).join(' · ')));
  cell.title = [a.title, a.artist].join('\n');
}
