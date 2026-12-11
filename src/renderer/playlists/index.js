/* B16: playlists, smart playlists, ratings, shuffle modes, sleep timer, history and the
   year in review. Mounted once the library screen exists; plugs into it through B10's
   extension points (EXTRA_PLACES, EXTRA_SIDE, EXTRA_DROPS, MENU_EXTRA) and talks to the
   library service through the bridge. With the fixture library it stays out of sight. */
import { createApi } from './api.js';
import { registerPlaces } from './places.js';
import { registerSide } from './side.js';
import { registerPlaylistCommands } from './commands.js';
import { registerPlayCommands } from './commands_play.js';
import { createBuilder } from './builder.js';
import { createTransport } from './transport.js';
import { createBar } from './bar.js';
import { createListeningLog } from '../stats/log.js';
import { registerReview } from '../stats/review.js';

/** @typedef {import('../../shared/playlists/tree.js').PlaylistRow} PlaylistRow */
/**
 * @typedef {object} PlaylistsCtx
 * @property {import('../../contracts/commands.js').Commands} commands
 * @property {import('../../contracts/settings.js').Settings} settings
 * @property {(k: string, p?: any) => string} t
 * @property {import('../../contracts/engine.js').Engine & Record<string, any>} engine
 * @property {import('../bridge.js').Bridge} bridge
 * @property {() => import('../../contracts/library.js').Library} library
 * @property {() => import('../library/index.js').LibraryUi | null} ui
 * @property {() => import('./api.js').PlaylistApi | null} api
 * @property {PlaylistRow[]} rows   as last read
 * @property {() => Promise<PlaylistRow[]>} refreshRows
 * @property {() => Promise<void>} redraw   sidebar and the place showing
 * @property {() => void} redrawBar
 * @property {() => {place: string, name: string}[]} pins
 * @property {(place: string) => boolean} pinned
 * @property {(id: string) => number | undefined} ratingOf   a rating set this session
 * @property {(ids: string[], stars: number) => void} ratingChanged
 * @property {ReturnType<typeof createBuilder>} builder
 * @property {ReturnType<typeof createTransport>} transport
 */

/**
 * @param {{commands: import('../../contracts/commands.js').Commands, settings: import('../../contracts/settings.js').Settings,
 *   i18n: import('../../contracts/i18n.js').I18n, engine: any, bridge: import('../bridge.js').Bridge,
 *   library: () => import('../../contracts/library.js').Library, ui: () => import('../library/index.js').LibraryUi | null}} o
 */
export function mountPlaylists(o) {
  /** @type {Map<string, number>} */
  const ratings = new Map();
  /** @type {ReturnType<typeof createBar> | null} */
  let bar = null;
  /** @type {PlaylistsCtx} */
  const P = /** @type {any} */ ({
    commands: o.commands,
    settings: o.settings,
    t: o.i18n.t,
    engine: o.engine,
    bridge: o.bridge,
    library: o.library,
    ui: o.ui,
    api: createApi({ source: () => o.settings.get('library.source'), bridge: o.bridge.library }),
    rows: [],
    async refreshRows() {
      const api = P.api();
      P.rows = api ? await api.list().catch(() => P.rows) : [];
      return P.rows;
    },
    async redraw() {
      await P.refreshRows();
      const L = o.ui();
      L?.side.render();
      if (L?.showing()) await L.view.reload();
    },
    redrawBar: () => bar?.draw(),
    pins: () => /** @type {{place: string, name: string}[]} */ (o.settings.get('playlists.pinned')).filter((p) => p && typeof p.place === 'string'),
    pinned: (place) => P.pins().some((p) => p.place === place),
    ratingOf: (id) => ratings.get(id),
    ratingChanged(ids, n) {
      for (const id of ids) ratings.set(id, n);
      bar?.draw();
    },
  });
  P.builder = createBuilder(P);
  P.transport = createTransport({ engine: o.engine, settings: o.settings, onStop: (why) => (o.ui()?.say(why === 'sleep' ? 'playlists:sleep.done' : 'playlists:sleep.afterDone'), bar?.draw()) });
  registerPlaces(P);
  registerSide(P);
  registerReview({ t: P.t, commands: o.commands, api: P.api });
  const offs = [
    ...registerPlaylistCommands(P),
    ...registerPlayCommands(P),
    o.commands.register({ id: 'playlists.builder', labelKey: 'playlists:builder.title', hidden: true, run: (a) => P.builder.apply(a) }),
    o.commands.register({ id: 'playlists.show-history', labelKey: 'playlists:cmd.show-history', run: () => o.commands.run('library.show', 'history') }),
    o.commands.register({ id: 'playlists.show-review', labelKey: 'playlists:cmd.show-review', run: () => o.commands.run('library.show', `review:${new Date().getFullYear()}`) }),
  ];
  const log = createListeningLog({ engine: o.engine, settings: o.settings, api: P.api, log: o.bridge.log });
  offs.push(o.engine.events.on('track', () => bar?.draw()));

  /** @type {(() => void) | null} */
  let offLib = null;
  return {
    P,
    log,
    /** The library screen is up: the bar goes beside its now-playing strip, the sidebar redraws. */
    attach() {
      const L = o.ui();
      const bottom = L?.root.querySelector('.lb-bottom');
      if (bottom && !bar) bar = createBar(P, /** @type {HTMLElement} */ (bottom));
      /* playlist edits, plays and ratings: redraw the lists (smart ones are live), not the face */
      /** @type {ReturnType<typeof setTimeout> | undefined} */
      let later;
      offLib?.();
      offLib = /** @type {any} */ (o.library().events).on('playlists', () => {
        clearTimeout(later);
        later = setTimeout(() => void P.redraw(), 250);
      });
      return P.redraw();
    },
    destroy() {
      offs.forEach((f) => f());
      offLib?.();
      log.destroy();
      P.transport.destroy();
    },
  };
}
