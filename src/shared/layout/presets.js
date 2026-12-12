/* The starting layouts (B19, and B21's Now Playing). Hi-Fi Rack is today's face as it is (the rack panel,
   its buttons in their slots, the chin's in the chin). The others rearrange the face's
   units as panels beside the library, queue and lyrics; the transport buttons they show
   in a toolbar are the face's own buttons, moved off the canvas. */
import { normalize } from './doc.js';

/** @typedef {import('./doc.js').LayoutNode} N */
const P = (/** @type {string} */ panel) => /** @type {N} */ ({ k: 'panel', panel });
const T = (/** @type {string} */ bar) => /** @type {N} */ ({ k: 'toolbar', bar });
const row = (/** @type {number[]} */ sizes, /** @type {N[]} */ ...kids) => /** @type {N} */ ({ k: 'split', dir: 'row', sizes, kids });
const col = (/** @type {number[]} */ sizes, /** @type {N[]} */ ...kids) => /** @type {N} */ ({ k: 'split', dir: 'col', sizes, kids });
const tabs = (/** @type {N[]} */ ...kids) => /** @type {N} */ ({ k: 'tabs', active: 0, kids });
/* toolbar nodes need a size slot in their split; it is not used (toolbars take their own) */
const _ = 1;

const TRANSPORT = ['prev', 'play', 'stop', 'next', 'shuffle', 'repeat'];

/** @type {Record<string, Omit<import('./doc.js').LayoutDoc, 'v' | 'buttons'> & {buttons?: Record<string, import('./doc.js').Button>}>} */
const RAW = {
  'hifi-rack': { id: 'hifi-rack', root: P('rack'), bars: { chin: { dock: 'chin', items: ['load', 'save', 'flat'] } } },
  minimal: {
    id: 'minimal',
    root: col([3, _, 1], row([1, 2], P('art'), P('nowplaying')), T('main'), P('waveform')),
    bars: { main: { items: ['prev', 'play', 'next'] } },
  },
  'lyrics-first': {
    id: 'lyrics-first',
    root: row([3, 1], P('lyrics'), col([2, 1, _, 3], P('art'), P('nowplaying'), T('main'), P('queue'))),
    bars: { main: { items: ['prev', 'play', 'next'] } },
  },
  'library-manager': {
    id: 'library-manager',
    root: col([_, 5, 1], T('main'), row([3, 1], P('library'), col([1, 2], P('nowplaying'), P('queue'))), P('waveform')),
    bars: { main: { items: [...TRANSPORT] } },
  },
  turntable: {
    id: 'turntable',
    root: col([3, _, 1], row([2, 1], P('art'), P('meters')), T('main'), P('spectrum')),
    bars: { main: { items: ['prev', 'play', 'stop', 'next', 'repeat'] } },
  },
  'cassette-deck': {
    id: 'cassette-deck',
    root: col([1, 1, _, 2], P('nowplaying'), P('meters'), T('main'), P('eq')),
    bars: { main: { items: ['prev', 'stop', 'play', 'next', 'fade', 'auto'] } },
  },
  pocket: {
    id: 'pocket',
    root: col([1, _, 2], P('nowplaying'), T('main'), P('queue')),
    bars: { main: { items: ['prev', 'play', 'next'] } },
  },
  'big-screen': {
    id: 'big-screen',
    root: col([4, _, 1], row([1, 1], col([2, 1], P('art'), P('nowplaying')), tabs(P('lyrics'), P('queue'), P('library'), P('eq'))), T('main'), P('spectrum')),
    bars: { main: { items: [...TRANSPORT] } },
  },
  /* B21: the Now Playing card beside the visual, the queue and the library a tab away */
  'now-playing': {
    id: 'now-playing',
    root: col([5, _, 2], row([3, 2], P('now-playing'), tabs(P('visuals'), P('queue'), P('library'))), T('main'), P('waveform')),
    bars: { main: { items: [...TRANSPORT] } },
  },
};

export const PRESET_IDS = Object.keys(RAW);
export const DEFAULT_PRESET = 'hifi-rack';

/** A fresh copy of a preset's document, normalized (null for an unknown id). @param {string} id */
export function preset(id) {
  const r = RAW[id];
  return r ? normalize(/** @type {any} */ ({ v: 1, buttons: {}, ...JSON.parse(JSON.stringify(r)) })) : null;
}
