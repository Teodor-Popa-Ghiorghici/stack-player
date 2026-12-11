/* The face's switches, EQ, knobs, search slot and tray as commands (B11). The switch
   bodies are the gift's press() (press.js); this file names them. */
import { EQ_BANDS } from '../engine/legacy/chain.js';

/** A face button id -> its command. The gestures use it; tests read it. */
export const BUTTONS = /** @type {Record<string, string>} */ ({
  play: 'player.toggle',
  stop: 'player.stop',
  prev: 'player.prev',
  next: 'player.next',
  shuffle: 'player.shuffle',
  repeat: 'player.repeat',
  fade: 'face.fade',
  auto: 'face.autoplay',
  tray: 'face.load',
  eqon: 'face.eq-bypass',
  loud: 'face.loudness',
  bass: 'face.bass-boost',
  mono: 'face.mono',
  tex: 'face.texture',
  scan: 'face.scan',
  style: 'face.style',
  roomsel: 'face.room',
  search: 'face.search',
  sort: 'face.sort',
});

/**
 * @param {(spec: any) => unknown} reg  registers with the face's scope and label key
 * @param {any} X  the face's scope (face/index.js)
 */
export function registerMoreFaceCommands(reg, X) {
  const { S } = X.F;
  const press = (/** @type {string} */ id) => () => X.press.press(id);

  /* ---- the switches on the face ---- */
  reg({ id: 'player.shuffle', icon: 'shuffle', toggled: () => S.shuffle, run: press('shuffle') });
  reg({ id: 'player.repeat', icon: 'repeat', toggled: () => S.repeat > 0, run: press('repeat') });
  reg({ id: 'face.fade', icon: 'fade', toggled: () => S.fade, run: press('fade') });
  reg({ id: 'face.autoplay', icon: 'autoplay', toggled: () => S.auto, run: press('auto') });
  /* toggled = bypassed, as the key's name says */
  reg({
    id: 'face.eq-bypass',
    icon: 'eq',
    keys: ['B'],
    toggled: () => !S.eqOn,
    run: press('eqon'),
  });
  reg({
    id: 'face.loudness',
    icon: 'loudness',
    keys: ['L'],
    toggled: () => S.loud,
    run: press('loud'),
  });
  reg({ id: 'face.bass-boost', icon: 'bass', toggled: () => S.bassBoost, run: press('bass') });
  reg({ id: 'face.mono', icon: 'mono', keys: ['M'], toggled: () => S.mono, run: press('mono') });
  reg({ id: 'face.texture', icon: 'texture', run: press('tex') });
  reg({ id: 'face.scan', icon: 'scan', toggled: () => S.scan, run: press('scan') });
  reg({ id: 'face.style', icon: 'style', keys: ['V'], run: press('style') });
  reg({ id: 'face.room', icon: 'room', run: press('roomsel') });
  /* args: true while A/B is held down, false when let go */
  reg({ id: 'face.ab', hidden: true, run: (on) => (S.ab = !!on) });

  /* ---- the equaliser ---- */
  for (let n = 1; n <= 9; n++)
    reg({
      id: `face.eq-preset-${n}`,
      icon: 'eq',
      keys: [String(n)],
      run: () => X.knobs.preset(String(n)),
    });
  /* args: 1..9 */
  reg({ id: 'face.eq-preset', hidden: true, run: (n) => X.knobs.preset(String(n)) });
  reg({
    id: 'face.eq-flat',
    icon: 'eq',
    run: () => {
      for (let i = 0; i < EQ_BANDS.length; i++) S.eq[i] = 0;
      X.say('face:note.eqFlat');
    },
  });
  /* the EQ is saved with the disc in the face's settings (the gift kept it in browser storage) */
  reg({
    id: 'face.eq-save',
    icon: 'save',
    run: () => {
      const t = S.list[S.ix];
      if (!t) return;
      X.settings.set('face.discEq', { ...X.settings.get('face.discEq'), [t.id]: S.eq.slice() });
      X.say('face:note.eqSaved', { name: t.name });
    },
  });

  /* ---- knobs: args {id, value} (a drag) or {id, by} (the wheel, in steps) ---- */
  reg({
    id: 'face.knob',
    hidden: true,
    run: (/** @type {{id: string, value?: number, by?: number}} */ a) => {
      const k = X.knobs.KNOBS[a.id];
      if (!k) return;
      if (a.by != null) X.knobs.nudge(a.id, a.by);
      else if (a.value != null) k.set(a.value);
      if (a.id === 'vol') X.persist();
    },
  });

  /* ---- the shelf list and its search slot ---- */
  reg({
    id: 'face.search',
    icon: 'search',
    keys: ['/'],
    run: () => (X.startSearch(), X.say('face:note.search')),
  });
  reg({
    id: 'face.sort',
    icon: 'sort',
    run: () => {
      S.sort = (S.sort + 1) % 4;
      S.userScrolled = false;
      X.say('face:note.sort', { order: X.list.SORTS[S.sort] });
    },
  });
  /* args: rows to scroll the list by (the wheel) */
  reg({
    id: 'face.scroll',
    hidden: true,
    run: (by) => {
      S.userScrolled = true;
      S.scroll += +by || 0;
    },
  });
  /* the search slot's own keys and text: these run while it has focus, so no `when` */
  reg({
    id: 'face.filter',
    hidden: true,
    when: undefined,
    run: (text) => {
      S.filter = String(text ?? '');
      S.scroll = 0;
      S.userScrolled = false;
    },
  });
  reg({
    id: 'face.search-escape',
    hidden: true,
    when: undefined,
    run: () => {
      if (S.filter) {
        S.filter = '';
        X.search.value = '';
      } else X.endSearch();
      S.userScrolled = false;
    },
  });
  reg({
    id: 'face.search-play',
    hidden: true,
    when: undefined,
    run: () => {
      const v = X.list.view();
      X.endSearch();
      if (v.length) return X.transport.playAt(v[0], v);
    },
  });

  /* ---- the tray ---- */
  reg({
    id: 'face.load',
    icon: 'load',
    run: () => {
      S.trayDir = 1;
      X.pick.click();
    },
  });
  /* args: File[] from the tray's picker or a drop */
  reg({
    id: 'face.import',
    hidden: true,
    when: undefined,
    run: (files) => {
      X.pick.value = '';
      if (files && files.length) return X.importFiles([...files]);
      S.trayDir = -1;
    },
  });
}
