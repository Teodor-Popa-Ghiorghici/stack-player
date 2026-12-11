/* B16: ratings (half stars), shuffle modes, the sleep timer and "stop after current",
   and the right-click menu's playlist and rating entries. */
import { MENU_EXTRA } from '../library/places.js';
import { MODES } from '../../shared/playlists/shuffle.js';

/** @typedef {import('./index.js').PlaylistsCtx} PlaylistsCtx */

export const SLEEP_MINUTES = [15, 30, 45, 60, 90];
const HALVES = [5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1, 0.5];
/** Stars as drawn: ★★★½ for 3.5. @param {number} n */
export const stars = (n) => '★'.repeat(Math.floor(n)) + (n % 1 ? '½' : '');

/** @param {PlaylistsCtx} P @returns {(() => void)[]} */
export function registerPlayCommands(P) {
  const { commands, t, transport: X } = P;
  /** @type {(() => void)[]} */
  const offs = [];
  /** @param {Omit<import('../../contracts/commands.js').CommandSpec, 'labelKey'> & {labelKey?: string}} spec */
  const reg = (spec) => offs.push(commands.register({ labelKey: `playlists:cmd.${spec.id.slice(10)}`, ...spec }));
  const L = () => /** @type {import('../library/index.js').LibraryUi} */ (P.ui());

  /** Rates the picked tracks on the library screen, or the playing track elsewhere.
   * @param {number} n @param {{tracks?: {id: string}[]}} [a] */
  async function rate(n, a = {}) {
    const api = P.api();
    if (!api) return L().say('playlists:note.noDb');
    const list = a.tracks || (L().showing() ? await L().pickedTracks() : []);
    const ids = (list.length ? list : [P.engine.current()].filter((x) => !!x)).map((x) => /** @type {{id: string}} */ (x).id);
    if (!ids.length) return;
    const before = await api.setRating(ids, n);
    L().undo.push({ key: 'playlists:note.rated', undo: async () => { for (const [id, r] of before) await api.setRating([id], r ?? 0); } });
    L().say(n ? 'playlists:note.rated' : 'playlists:note.unrated', { count: ids.length, stars: stars(n) }, true);
    P.ratingChanged(ids, n);
  }
  for (let n = 0; n <= 5; n++) reg({ id: `playlists.rate-${n}`, keys: [`Alt+${n}`], when: () => true, run: (a) => rate(n, a) });
  /* {stars} rates what is picked; {stars, current: true} the playing track; {stars, tracks} those */
  reg({
    id: 'playlists.rate',
    hidden: true,
    run: (/** @type {any} */ a) => rate(Number(a?.stars ?? a) || 0, a?.current ? { tracks: [P.engine.current()].filter((x) => !!x).map((x) => ({ id: /** @type {any} */ (x).id })) } : a?.tracks ? a : {}),
  });
  /** @param {number} d */
  const nudge = (d) => async () => {
    const cur = P.engine.current();
    if (!cur) return;
    const now = P.ratingOf(cur.id) ?? cur.rating ?? 0;
    return rate(Math.max(0, Math.min(5, now + d)), { tracks: [cur] });
  };
  reg({ id: 'playlists.rate-up', keys: ['Alt+='], run: nudge(0.5) });
  reg({ id: 'playlists.rate-down', keys: ['Alt+-'], run: nudge(-0.5) });
  reg({
    id: 'playlists.rate-menu',
    hidden: true,
    run: () => {
      const box = L().root.querySelector('.lb-menu')?.getBoundingClientRect();
      L().menu.open(box?.left ?? 200, box?.top ?? 200, [...HALVES.map((n) => ({ label: stars(n), id: 'playlists.rate', args: n })), '-', { label: t('playlists:rate.clear'), id: 'playlists.rate', args: 0 }]);
    },
  });
  /* the heart beside the stars: B10's favourite is a 5-star rating; this one is for the playing track */
  reg({
    id: 'playlists.favourite-current',
    run: async () => {
      const cur = P.engine.current();
      if (!cur) return;
      return rate((P.ratingOf(cur.id) ?? cur.rating ?? 0) >= 5 ? 0 : 5, { tracks: [cur] });
    },
  });

  /* ---- shuffle ---- */
  reg({
    id: 'playlists.shuffle-mode',
    toggled: () => X.mode() !== 'off',
    run: (m) => {
      const next = typeof m === 'string' && MODES.includes(/** @type {any} */ (m)) ? m : MODES[(MODES.indexOf(X.mode()) + 1) % MODES.length];
      X.setShuffle(/** @type {any} */ (next));
      const note = `playlists:shuffle.${next}`;
      L().say(note);
      P.redrawBar();
    },
  });
  for (const m of MODES) reg({ id: `playlists.shuffle-${m}`, run: () => commands.run('playlists.shuffle-mode', m) });

  /* ---- sleep timer, stop after current ---- */
  /** @param {number | 'album' | null} what */
  const sleep = (what) => {
    const s = X.sleep(what);
    L().say(!s ? 'playlists:sleep.off' : s.kind === 'album' ? 'playlists:sleep.album' : 'playlists:sleep.minutes', { minutes: typeof what === 'number' ? what : 0 });
    P.redrawBar();
  };
  for (const n of SLEEP_MINUTES) reg({ id: `playlists.sleep-${n}`, run: () => sleep(n) });
  reg({ id: 'playlists.sleep', hidden: true, run: (a) => sleep(a === 'album' ? 'album' : a == null || a === 'off' ? null : Number(a)) });
  reg({ id: 'playlists.sleep-album', run: () => sleep('album') });
  reg({ id: 'playlists.sleep-off', run: () => sleep(null) });
  reg({
    id: 'playlists.sleep-menu',
    run: () => {
      const r = L().root.querySelector('.pl-bar')?.getBoundingClientRect();
      L().menu.open(r?.left ?? 200, (r?.top ?? 400) - 200, [
        ...SLEEP_MINUTES.map((n) => ({ label: t('playlists:cmd.sleep-n', { minutes: n }), id: 'playlists.sleep', args: n })),
        { label: t('playlists:cmd.sleep-album'), id: 'playlists.sleep', args: 'album' },
        '-',
        { label: t('playlists:cmd.stop-after'), id: 'playlists.stop-after' },
        { label: t('playlists:cmd.sleep-off'), id: 'playlists.sleep', args: 'off' },
      ]);
    },
  });
  reg({
    id: 'playlists.stop-after',
    toggled: () => X.state().after,
    run: (on) => {
      const v = X.stopAfter(typeof on === 'boolean' ? on : !X.state().after);
      L().say(v ? 'playlists:sleep.after' : 'playlists:sleep.afterOff');
      P.redrawBar();
    },
  });

  /* the right-click menu over rows: add to a playlist, rate, and in a playlist remove */
  const menu = (/** @type {string} */ place) => [
    /** @type {'-'} */ ('-'),
    { label: t('playlists:cmd.add-to'), id: 'playlists.add-to' },
    { label: t('playlists:cmd.rate-menu'), id: 'playlists.rate-menu' },
    ...(place.startsWith('playlist:') ? [{ label: t('playlists:cmd.remove-items'), id: 'playlists.remove-items' }] : []),
  ];
  MENU_EXTRA.push(menu);
  offs.push(() => MENU_EXTRA.splice(MENU_EXTRA.indexOf(menu), 1));
  return offs;
}
