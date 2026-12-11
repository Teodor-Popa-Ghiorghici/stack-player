/* B16: the library screen's playlist places: 'playlist:<id>', 'smart:<id>' (its tracks,
   evaluated on every load, so it is live), 'plfolder:<id>' (what a folder holds),
   'history' (the listening log). Registered into B10's places through EXTRA_PLACES. */
import { EXTRA_PLACES } from '../library/places.js';

/** @typedef {import('../library/places.js').Place} Place */
/** @typedef {import('../library/places.js').Item} Item */
/** @typedef {import('./index.js').PlaylistsCtx} PlaylistsCtx */

export const KIND_OF_PLACE = /** @type {Record<string, 'list' | 'smart' | 'folder'>} */ ({ playlist: 'list', smart: 'smart', plfolder: 'folder' });
export const PLACE_OF_KIND = { list: 'playlist', smart: 'smart', folder: 'plfolder' };

/** @param {PlaylistsCtx} P */
export function registerPlaces(P) {
  const { t } = P;
  /** @param {import('../../contracts/library.js').Track[]} list @returns {Item[]} */
  const rows = (list) => list.map((tr) => ({ type: 'track', track: tr }));
  const none = async () => ({ items: [], total: 0 });
  /** @param {string} id */
  const nameOf = (id) => P.rows.find((r) => r.id === id)?.name || '';
  /** @param {string} placeId @returns {{label: string, cmd: string, args?: unknown}[]} */
  const pin = (placeId) => [{ label: t(P.pinned(placeId) ? 'playlists:act.unpin' : 'playlists:act.pin'), cmd: P.pinned(placeId) ? 'playlists.unpin' : 'playlists.pin', args: placeId }];

  /** @param {'list' | 'smart'} kind */
  const listPlace = (kind) => /** @type {(id: string, arg: string) => Place} */ ((id, arg) => ({
    id,
    title: nameOf(arg),
    subtitle: t(`playlists:kind.${kind}`),
    parent: null,
    layout: 'table',
    sortable: false,
    actions: [
      ...(kind === 'smart' ? [{ label: t('playlists:act.editRules'), cmd: 'playlists.edit-rules', args: arg }] : []),
      ...(kind === 'smart' ? [{ label: t('playlists:act.reshuffle'), cmd: 'playlists.reshuffle', args: arg }] : []),
      { label: t('playlists:act.rename'), cmd: 'playlists.rename', args: arg },
      { label: t('playlists:act.export'), cmd: 'playlists.export', args: arg },
      ...pin(id),
      { label: t('playlists:act.delete'), cmd: 'playlists.delete', args: arg },
    ],
    info: async () => ({ title: (await P.refreshRows()).find((r) => r.id === arg)?.name || t('playlists:gone') }),
    fetch: async (offset, limit) => {
      const api = P.api();
      if (!api) return none();
      const p = await api.tracks(arg, { offset, limit });
      return { items: rows(p.items), total: p.total };
    },
  }));
  EXTRA_PLACES.set('playlist', listPlace('list'));
  EXTRA_PLACES.set('smart', listPlace('smart'));

  EXTRA_PLACES.set('plfolder', (id, arg) => ({
    id,
    title: nameOf(arg),
    subtitle: t('playlists:kind.folder'),
    parent: null,
    layout: 'list',
    sortable: false,
    actions: [
      { label: t('playlists:act.newHere'), cmd: 'playlists.new', args: { parent: arg } },
      { label: t('playlists:act.newSmartHere'), cmd: 'playlists.new-smart', args: { parent: arg } },
      { label: t('playlists:act.rename'), cmd: 'playlists.rename', args: arg },
      ...pin(id),
      { label: t('playlists:act.delete'), cmd: 'playlists.delete', args: arg },
    ],
    fetch: async (offset, limit) => {
      const all = (await P.refreshRows()).filter((r) => r.parent === arg).sort((a, b) => a.pos - b.pos || a.name.localeCompare(b.name));
      /** @type {Item[]} */
      const items = all.slice(offset, offset + limit).map((r) => ({
        type: 'facet', kind: PLACE_OF_KIND[r.kind], facet: { key: r.id, name: r.name, trackCount: r.count ?? 0 },
      }));
      return { items, total: all.length };
    },
  }));

  EXTRA_PLACES.set('history', (id) => ({
    id,
    title: t('playlists:place.history'),
    parent: null,
    layout: 'table',
    sortable: false,
    columns: ['played', 'title', 'artist', 'album', 'duration'],
    actions: [
      { label: t('playlists:act.review'), cmd: 'library.show', args: `review:${new Date().getFullYear()}` },
      { label: t('playlists:act.exportListens'), cmd: 'playlists.export-listens' },
    ],
    fetch: async (offset, limit) => {
      const api = P.api();
      if (!api) return none();
      const p = await api.history({ offset, limit });
      return { items: rows(p.items), total: p.total };
    },
  }));
}
