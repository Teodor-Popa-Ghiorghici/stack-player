/* The face's state: the gift's `S` (apps/hifi/index.js "state"), less what the kernel kept
   (trophies, the remote, the vault). Knobs and switches start from the face's settings. */
import { EQ_BANDS } from '../engine/legacy/chain.js';

/* what the engine is handed each frame (chain.js ChainParams), and the transport's switches */
export const PARAM_KEYS = ['vol', 'pre', 'bal', 'width', 'speed', 'room', 'roomIx', 'eqOn', 'bassBoost', 'loud', 'mono', 'texture', 'ab', 'eq'];
export const TRANSPORT_KEYS = ['repeat', 'shuffle', 'fade', 'auto'];

/** @param {import('../../contracts/settings.js').Settings} settings @returns {Record<string, any>} */
export function initialState(settings) {
  const s = (/** @type {string} */ k) => settings.get(`face.${k}`);
  return {
    list: [], ix: -1, playing: false,
    pos: 0, dur: 0,
    vol: s('vol'), pre: 0, bal: 0, width: 1, speed: 1, room: 0, roomIx: 2, exp: false, ab: false,
    eqOn: true, bassBoost: false, loud: false, mono: false,
    texture: 'off', scan: false, style: 0, repeat: s('repeat'), shuffle: s('shuffle'), fade: s('fade'), auto: s('auto'),
    tray: 0, trayDir: 0, disc: 0, spin: 0, sheen: 0, touched: false,
    vuL: 0, vuR: 0, vuLv: 0, vuRv: 0, peakL: 0, peakR: 0, corr: 0,
    glow: 0, marquee: 0, drag: null, note: '', noteT: 0, loading: 0,
    filter: '', sort: 0, scroll: 0, folder: null, searching: false, userScrolled: false, preset: null,
    userDirs: [], tab: s('tab'), view: s('view'), hover: -1,
    eq: EQ_BANDS.map(() => 0),
  };
}
