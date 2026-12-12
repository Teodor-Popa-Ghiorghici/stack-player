/* The layout document (B19): where every panel goes and what every button does. A tree of
   splits and tab sets with panels and toolbars at the leaves, plus the toolbars' buttons.
   Two toolbars are docked in the rack face rather than in the tree: `face` (the buttons
   drawn on the canvas, each in its own slot) and `chin` (the bar under the face). */
import { FACE_SLOTS, CHIN_BUTTONS } from './slots.js';

/**
 * @typedef {{k: 'split', dir: 'row' | 'col', sizes: number[], kids: LayoutNode[]}} SplitNode
 * @typedef {{k: 'tabs', active: number, kids: LayoutNode[]}} TabsNode
 * @typedef {{k: 'panel', panel: string}} PanelNode
 * @typedef {{k: 'toolbar', bar: string}} ToolbarNode
 * @typedef {SplitNode | TabsNode | PanelNode | ToolbarNode} LayoutNode
 * @typedef {{items: string[], dock?: 'face' | 'chin', size?: number}} Bar
 * @typedef {object} Button
 * @property {string} cmd             primary command id
 * @property {string} [alt]           right-click command (default: the rename menu)
 * @property {string[]} [seq]         a short sequence run in order instead of cmd
 * @property {string} [slot]          the face's own button this is (drawn in its slot when docked in `face`)
 * @property {string} [label]         label key (default: the command's label)
 * @property {string} [shape]  @property {string} [fill]  @property {string} [texture]  @property {string} [icon]
 * @property {number} [w]             width in CSS pixels (default: fits the label)
 * @typedef {{v: 1, id: string, root: LayoutNode, bars: Record<string, Bar>, buttons: Record<string, Button>}} LayoutDoc
 */

export const PANELS = ['rack', 'transport', 'art', 'nowplaying', 'lyrics', 'queue', 'library', 'eq', 'meters', 'spectrum', 'waveform', 'now-playing', 'visuals'];
export const SHAPES = ['square', 'round', 'pill'];
export const FILLS = ['metal', 'accent', 'glass', 'dark', 'danger'];
export const TEXTURES = ['none', 'brushed', 'grain', 'lines'];
export const ICONS = ['none', 'play', 'pause', 'stop', 'prev', 'next', 'shuffle', 'repeat', 'eq', 'heart', 'star', 'list', 'mic', 'disc', 'folder', 'search'];
export const DOCKS = ['face', 'chin'];
export const MAX_SEQ = 8;
export const BAR_SIZE = 36;

const ID = /^[a-z0-9][a-z0-9.-]{0,63}$/;

/** @param {unknown} v @returns {any} */
const clone = (v) => JSON.parse(JSON.stringify(v));

/** Every toolbar node in the tree, in order. @param {LayoutNode} n @param {string[]} [out] */
export function treeBars(n, out = []) {
  if (n.k === 'toolbar') out.push(n.bar);
  if (n.k === 'split' || n.k === 'tabs') n.kids.forEach((c) => treeBars(c, out));
  return out;
}
/** @param {LayoutNode} n @param {string[]} [out] */
export function treePanels(n, out = []) {
  if (n.k === 'panel') out.push(n.panel);
  if (n.k === 'split' || n.k === 'tabs') n.kids.forEach((c) => treePanels(c, out));
  return out;
}

/** The node at a path of child indices. @param {LayoutDoc} doc @param {number[]} path */
export function nodeAt(doc, path) {
  /** @type {LayoutNode | undefined} */
  let n = doc.root;
  for (const i of path) n = n && (n.k === 'split' || n.k === 'tabs') ? n.kids[i] : undefined;
  return n;
}

/** Where a button is: its bar and index, or null when it is in the tray. @param {LayoutDoc} doc @param {string} id */
export function whereIs(doc, id) {
  for (const [bar, b] of Object.entries(doc.bars)) {
    const i = b.items.indexOf(id);
    if (i >= 0) return { bar, index: i };
  }
  return null;
}

/* panels that show a part of the face's canvas, and so its docked buttons */
export const FACE_VIEWS = ['rack', 'transport', 'art', 'nowplaying', 'eq', 'meters', 'spectrum', 'waveform'];

/** Bars drawn in this layout: the tree's, the face's dock while a face view shows, the chin's with the rack. @param {LayoutDoc} doc */
export function shownBars(doc) {
  const panels = treePanels(doc.root);
  const face = panels.some((p) => FACE_VIEWS.includes(p));
  return [...treeBars(doc.root), ...(face ? ['face'] : []), ...(panels.includes('rack') ? ['chin'] : [])];
}

/**
 * Fills what a document may leave out (the face's own buttons and the docks), so every
 * slot button exists exactly once: a face button not placed in a shown toolbar is drawn
 * in its slot. Returns a new document; the input is not changed.
 * @param {LayoutDoc} input @returns {LayoutDoc}
 */
export function normalize(input) {
  const doc = clone(input);
  doc.v = 1;
  doc.bars = doc.bars || {};
  doc.buttons = doc.buttons || {};
  /* a face button the document already names and does not place is hidden (in the tray) */
  const named = new Set(Object.keys(doc.buttons));
  for (const [id, cmd] of Object.entries(FACE_SLOTS)) doc.buttons[id] = { ...doc.buttons[id], slot: id, cmd: doc.buttons[id]?.cmd || cmd };
  for (const [id, b] of Object.entries(CHIN_BUTTONS)) if (!doc.buttons[id]) doc.buttons[id] = { ...b };
  if (!doc.bars.face) doc.bars.face = { dock: 'face', items: [] };
  if (!doc.bars.chin) doc.bars.chin = { dock: 'chin', items: [] };
  const placed = new Set(Object.values(doc.bars).flatMap((b) => b.items));
  for (const id of Object.keys(FACE_SLOTS)) if (!placed.has(id) && !named.has(id)) doc.bars.face.items.push(id);
  return doc;
}

/**
 * Problems with a document, as short English strings for logs and tests ([] when fine).
 * @param {any} doc @param {{commands?: (id: string) => boolean}} [o]
 * @returns {string[]}
 */
export function validate(doc, o = {}) {
  const errs = [];
  if (!doc || typeof doc !== 'object') return ['not an object'];
  if (doc.v !== 1) errs.push(`version ${doc.v}`);
  if (typeof doc.id !== 'string' || !ID.test(doc.id)) errs.push('bad id');
  if (!doc.bars || typeof doc.bars !== 'object') return [...errs, 'no bars'];
  if (!doc.buttons || typeof doc.buttons !== 'object') return [...errs, 'no buttons'];
  const seenPanels = new Set();
  const seenBars = new Set();
  /** @param {any} n @param {string} at */
  const walk = (n, at) => {
    if (!n || typeof n !== 'object') return void errs.push(`${at}: not a node`);
    if (n.k === 'split' || n.k === 'tabs') {
      if (!Array.isArray(n.kids) || !n.kids.length) return void errs.push(`${at}: no children`);
      if (n.k === 'split') {
        if (n.dir !== 'row' && n.dir !== 'col') errs.push(`${at}: dir ${n.dir}`);
        if (!Array.isArray(n.sizes) || n.sizes.length !== n.kids.length || n.sizes.some((s) => !(s > 0)))
          errs.push(`${at}: sizes`);
      } else if (!(n.active >= 0 && n.active < n.kids.length)) errs.push(`${at}: active tab`);
      n.kids.forEach((c, i) => walk(c, `${at}.${i}`));
    } else if (n.k === 'panel') {
      if (!PANELS.includes(n.panel)) errs.push(`${at}: panel ${n.panel}`);
      if (seenPanels.has(n.panel)) errs.push(`${at}: panel ${n.panel} twice`);
      seenPanels.add(n.panel);
    } else if (n.k === 'toolbar') {
      if (!doc.bars[n.bar]) errs.push(`${at}: no bar ${n.bar}`);
      else if (doc.bars[n.bar].dock) errs.push(`${at}: bar ${n.bar} is docked`);
      if (seenBars.has(n.bar)) errs.push(`${at}: bar ${n.bar} twice`);
      seenBars.add(n.bar);
    } else errs.push(`${at}: kind ${n.k}`);
  };
  walk(doc.root, 'root');
  const placed = new Set();
  for (const [bid, bar] of Object.entries(doc.bars)) {
    if (!ID.test(bid)) errs.push(`bar id ${bid}`);
    if (!bar || !Array.isArray(bar.items)) { errs.push(`bar ${bid}: items`); continue; }
    if (bar.dock && !DOCKS.includes(bar.dock)) errs.push(`bar ${bid}: dock ${bar.dock}`);
    for (const id of bar.items) {
      const b = doc.buttons[id];
      if (!b) errs.push(`bar ${bid}: no button ${id}`);
      else if (bar.dock === 'face' && !b.slot) errs.push(`bar ${bid}: ${id} has no slot on the face`);
      if (placed.has(id)) errs.push(`button ${id} placed twice`);
      placed.add(id);
    }
  }
  for (const [id, b] of Object.entries(doc.buttons)) errs.push(...buttonErrors(id, b, o));
  return errs;
}

/** @param {string} id @param {any} b @param {{commands?: (id: string) => boolean}} o */
export function buttonErrors(id, b, o = {}) {
  const errs = [];
  const known = o.commands || (() => true);
  if (!ID.test(id)) errs.push(`button id ${id}`);
  if (!b || typeof b.cmd !== 'string' || !b.cmd) return [...errs, `button ${id}: no command`];
  if (!known(b.cmd)) errs.push(`button ${id}: unknown command ${b.cmd}`);
  if (b.alt != null && (typeof b.alt !== 'string' || !known(b.alt))) errs.push(`button ${id}: alt ${b.alt}`);
  if (b.seq != null && (!Array.isArray(b.seq) || b.seq.length > MAX_SEQ || b.seq.some((c) => typeof c !== 'string' || !known(c))))
    errs.push(`button ${id}: sequence`);
  if (b.shape != null && !SHAPES.includes(b.shape)) errs.push(`button ${id}: shape ${b.shape}`);
  if (b.fill != null && !FILLS.includes(b.fill)) errs.push(`button ${id}: fill ${b.fill}`);
  if (b.texture != null && !TEXTURES.includes(b.texture)) errs.push(`button ${id}: texture ${b.texture}`);
  if (b.icon != null && !ICONS.includes(b.icon)) errs.push(`button ${id}: icon ${b.icon}`);
  if (b.w != null && !(Number.isFinite(b.w) && b.w >= 16 && b.w <= 400)) errs.push(`button ${id}: width ${b.w}`);
  if (b.label != null && (typeof b.label !== 'string' || !/^[a-z]+:[\w.-]+$/.test(b.label))) errs.push(`button ${id}: label key`);
  return errs;
}
