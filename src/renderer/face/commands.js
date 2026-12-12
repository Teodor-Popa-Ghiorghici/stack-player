/* Every action on the face is a command (B11). The buttons, knobs, wheel, chin and keys
   only translate an event into commands.run(id, args); the bodies live here and in
   commands_more.js. Keys reach these only while the face is in front and nothing is being
   typed into the search slot (`when`), so the library tab keeps its own keys. */
import { createFakeLibrary } from '../../contracts/library.js';
import { registerMoreFaceCommands } from './commands_more.js';

/** @typedef {import('../../contracts/commands.js').Commands} Commands */
/** @typedef {import('../../contracts/commands.js').CommandSpec} CommandSpec */

/**
 * @param {{commands: Commands, engine: any, stack: any, lib: {current: any}, testMode: boolean}} o
 */
export function registerFaceCommands({ commands, engine, stack, lib, testMode }) {
  const face = stack.face;
  const X = face.scope;
  const S = face.S;
  const T = face.transport;
  X.cmd = commands;
  /* B09: the face draws only on change; any command may change what it shows (and its hit areas) */
  commands.events.on('ran', () => X.kick?.());
  const front = () => S.tab === 'player' && !S.searching;
  /** @param {Omit<CommandSpec, 'labelKey'> & {labelKey?: string}} spec */
  const reg = (spec) =>
    commands.register({ labelKey: `commands:${spec.id}`, when: front, scope: 'face', ...spec });
  const playing = () => engine.state() === 'playing';
  /* B26 quick skip: the jump lengths are the listener's (playback.skipShort / skipLong) */
  const jump = (/** @type {'Short' | 'Long'} */ k) => +(X.settings?.get?.(`playback.skip${k}`) ?? (k === 'Short' ? 5 : 30));
  const touch = () => {
    S.touched = true;
  };

  /* ---- the transport ---- */
  reg({
    id: 'player.toggle',
    icon: 'play',
    keys: ['Space'],
    toggled: playing,
    run: () => (touch(), T.toggle()),
  });
  reg({ id: 'player.stop', icon: 'stop', run: () => (touch(), T.stop()) });
  /* |<< goes to the start of the disc first, then back a disc (the face's button) */
  reg({
    id: 'player.prev',
    icon: 'prev',
    keys: ['P'],
    run: () => (touch(), S.pos > 3 ? T.seek(0) : T.skip(-1)),
  });
  reg({ id: 'player.next', icon: 'next', keys: ['N'], run: () => (touch(), T.skip(1)) });
  reg({
    id: 'player.seek-forward',
    icon: 'forward',
    keys: ['ArrowRight'],
    run: () => T.seek(S.pos + jump('Short')),
  });
  reg({
    id: 'player.seek-back',
    icon: 'rewind',
    keys: ['ArrowLeft'],
    run: () => T.seek(Math.max(0, S.pos - jump('Short'))),
  });
  reg({
    id: 'player.seek-forward-long',
    icon: 'forward',
    keys: ['Shift+ArrowRight'],
    run: () => T.seek(S.pos + jump('Long')),
  });
  reg({
    id: 'player.seek-back-long',
    icon: 'rewind',
    keys: ['Shift+ArrowLeft'],
    run: () => T.seek(Math.max(0, S.pos - jump('Long'))),
  });
  /* args: seconds */
  reg({ id: 'player.seek', hidden: true, run: (t) => T.seek(Math.max(0, +t || 0)) });
  reg({
    id: 'player.volume-up',
    icon: 'volume-up',
    keys: ['ArrowUp'],
    run: () => (X.knobs.nudge('vol', 2.5), X.persist()),
  });
  reg({
    id: 'player.volume-down',
    icon: 'volume-down',
    keys: ['ArrowDown'],
    run: () => (X.knobs.nudge('vol', -2.5), X.persist()),
  });
  /* args: 0..1 */
  reg({
    id: 'player.volume',
    hidden: true,
    run: (v) => {
      S.vol = Math.max(0, Math.min(1, +v || 0));
      X.persist();
    },
  });

  /* ---- what plays: rows, discs, and the library's albums, artists and tracks ---- */
  /* args: a position in the face's list as it stands (0 is the first disc shown) */
  reg({
    id: 'face.play-row',
    hidden: true,
    run: (k) => {
      const v = face.view();
      if (v[k] != null) return T.playAt(v[k], v);
    },
  });
  /* args: {i, order}: a disc index in the shelf, and the order it was picked from */
  reg({ id: 'face.play-disc', hidden: true, run: (a) => T.playAt(a.i, a.order) });
  /** Plays library tracks that are on the shelf, in the order given. @param {string[]} ids */
  const playIds = (ids) => {
    const at = new Map(S.list.map((/** @type {any} */ d, /** @type {number} */ i) => [d.id, i]));
    const idxs = ids.map((id) => at.get(id)).filter((i) => i != null);
    if (idxs.length) return T.playAt(idxs[0], idxs);
  };
  /** @param {import('../../contracts/library.js').Query} q */
  const idsOf = async (q) => {
    const p = await lib.current.tracks({ ...q, limit: 5000 });
    return p.items.map((/** @type {any} */ t) => t.id);
  };
  /* args: an album id from the library contract; plays it in album order */
  reg({
    id: 'player.play-album',
    hidden: true,
    when: undefined,
    run: async (id) => playIds(await idsOf({ albumId: id, sort: 'artist' })),
  });
  reg({
    id: 'player.play-artist',
    hidden: true,
    when: undefined,
    run: async (id) => playIds(await idsOf({ artistId: id, sort: 'artist' })),
  });
  reg({ id: 'player.play-track', hidden: true, when: undefined, run: (id) => playIds([id]) });

  /* ---- the shelf on the face ---- */
  /* args: a folder name as the face's list shows it, or null for the top of the shelf */
  reg({
    id: 'face.open-folder',
    hidden: true,
    run: (name) => {
      S.folder = name || null;
      S.scroll = 0;
      S.filter = '';
      S.userScrolled = !!name;
    },
  });
  reg({
    id: 'face.tab',
    icon: 'tab',
    keys: ['Tab'],
    run: (id) =>
      stack.setTab(typeof id === 'string' ? id : S.tab === 'player' ? 'library' : 'player'),
  });
  reg({
    id: 'face.show-player',
    icon: 'player',
    when: undefined,
    run: () => stack.setTab('player'),
  });
  reg({
    id: 'face.show-library',
    icon: 'library',
    when: undefined,
    run: () => stack.setTab('library'),
  });

  registerMoreFaceCommands(reg, X);

  if (testMode)
    reg({
      id: 'legacy.load-fake-library',
      labelKey: 'face:cmd.loadFake',
      hidden: true,
      when: undefined,
      run: async (data) => {
        lib.current = createFakeLibrary(data);
        await stack.reload();
        return S.list.length;
      },
    });
}
