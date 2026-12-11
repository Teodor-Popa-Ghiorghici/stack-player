/* The face's commands (new code, B02). The gift's own handlers stay as they are until B11
   moves them; these give tests, the palette and keys a way in. Ids follow the contract:
   player.* for the transport, face.* for what is only the face's. */
import { createFakeLibrary } from '../../contracts/library.js';

/**
 * @param {{commands: import('../../contracts/commands.js').Commands, engine: any,
 *   stack: ReturnType<typeof import('./stack.js').mountStack>, lib: {current: any}, testMode: boolean}} o
 */
export function registerFaceCommands({ commands, engine, stack, lib, testMode }) {
  const T = stack.face.transport,
    S = stack.face.S;
  const playing = () => engine.state() === 'playing';
  commands.register({
    id: 'player.toggle',
    labelKey: 'face:cmd.toggle',
    keys: ['Space'],
    run: () => T.toggle(),
    toggled: playing,
  });
  commands.register({
    id: 'player.next',
    labelKey: 'face:cmd.next',
    keys: ['N'],
    run: () => T.skip(1),
  });
  commands.register({
    id: 'player.prev',
    labelKey: 'face:cmd.prev',
    keys: ['P'],
    run: () => T.skip(-1),
  });
  commands.register({ id: 'player.stop', labelKey: 'face:cmd.stop', run: () => T.stop() });
  /* args: 1..9 */
  commands.register({
    id: 'face.eq-preset',
    labelKey: 'face:cmd.eqPreset',
    keys: ['1', '2', '3', '4', '5', '6', '7', '8', '9'],
    run: (n) => {
      /** @type {any} */ (stack.face).preset(String(n));
    },
  });
  /* args: a folder name as the face's list shows it, or null for the top of the shelf */
  commands.register({
    id: 'face.open-folder',
    labelKey: 'face:cmd.openFolder',
    run: (name) => {
      S.folder = name || null;
      S.scroll = 0;
      S.filter = '';
      S.userScrolled = !!name;
    },
  });
  /* args: a position in the face's list as it stands (0 is the first disc shown) */
  commands.register({
    id: 'face.play-row',
    labelKey: 'face:cmd.playRow',
    run: (k) => {
      const v = stack.face.view();
      if (v[k] != null) return T.playAt(v[k], v);
    },
  });
  commands.register({
    id: 'face.tab',
    labelKey: 'face:cmd.tab',
    keys: ['Tab'],
    run: (id) => stack.setTab(id || (S.tab === 'player' ? 'library' : 'player')),
  });
  if (testMode)
    commands.register({
      id: 'legacy.load-fake-library',
      labelKey: 'face:cmd.loadFake',
      run: async (data) => {
        lib.current = createFakeLibrary(data);
        await stack.reload();
        return S.list.length;
      },
    });
}
