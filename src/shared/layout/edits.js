/* The edits edit mode makes (B19). Each takes a document and returns a new one, or throws
   an Error whose message names what is wrong; the input is never changed, so the
   history can keep every step. */
import { nodeAt, whereIs, buttonErrors, normalize } from './doc.js';

/** @param {unknown} v @returns {any} */
const clone = (v) => JSON.parse(JSON.stringify(v));
/** @param {string} msg @returns {never} */
const fail = (msg) => { throw new Error(msg); };

/** @param {import('./doc.js').LayoutDoc} doc @param {string} id */
function take(doc, id) {
  const at = whereIs(doc, id);
  if (at) doc.bars[at.bar].items.splice(at.index, 1);
  return at;
}

/**
 * Put a button into a toolbar at an index (the end when left out); from another toolbar
 * or from the tray. The face's dock takes only the face's own buttons.
 * @param {import('./doc.js').LayoutDoc} input @param {string} id @param {string} bar @param {number} [index]
 */
export function moveButton(input, id, bar, index) {
  const doc = clone(input);
  const b = doc.buttons[id] || fail(`no button ${id}`);
  const to = doc.bars[bar] || fail(`no toolbar ${bar}`);
  if (to.dock === 'face' && !b.slot) fail(`${id} has no place on the face`);
  const from = take(doc, id);
  let i = index == null ? to.items.length : Math.max(0, Math.min(to.items.length, index));
  /* moving right within the same bar: the removal shifted the target left */
  if (from && from.bar === bar && index != null && from.index < index) i = Math.max(0, i - 1);
  to.items.splice(i, 0, id);
  return doc;
}

/** Take a button off every toolbar; it waits in the tray. @param {import('./doc.js').LayoutDoc} input @param {string} id */
export function hideButton(input, id) {
  const doc = clone(input);
  if (!doc.buttons[id]) fail(`no button ${id}`);
  take(doc, id);
  return doc;
}

/**
 * Change what a button does or looks like. A field set to null or '' goes back to its default.
 * @param {import('./doc.js').LayoutDoc} input @param {string} id
 * @param {Partial<import('./doc.js').Button>} patch
 * @param {{commands?: (id: string) => boolean}} [o]
 */
export function setButton(input, id, patch, o = {}) {
  const doc = clone(input);
  const b = doc.buttons[id] || fail(`no button ${id}`);
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'slot') fail('the slot is fixed');
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) {
      if (k === 'cmd') fail('a button needs a command');
      delete b[k];
    } else b[k] = v;
  }
  const errs = buttonErrors(id, b, o);
  if (errs.length) fail(errs[0]);
  return doc;
}

/**
 * A new button for a command, placed in a toolbar (or the tray when bar is null).
 * @param {import('./doc.js').LayoutDoc} input @param {string} cmd @param {string | null} bar @param {number} [index]
 * @returns {{doc: import('./doc.js').LayoutDoc, id: string}}
 */
export function addButton(input, cmd, bar, index) {
  let doc = clone(input);
  const base = 'b-' + cmd.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 50);
  let id = base;
  for (let n = 2; doc.buttons[id]; n++) id = `${base}-${n}`;
  doc.buttons[id] = { cmd };
  const errs = buttonErrors(id, doc.buttons[id]);
  if (errs.length) fail(errs[0]);
  if (bar) doc = moveButton(doc, id, bar, index);
  return { doc, id };
}

/**
 * Move the border between children i and i+1 of a split by a share of the free space.
 * @param {import('./doc.js').LayoutDoc} input @param {number[]} path @param {number} i @param {number} share  -1..1
 */
export function resizeSplit(input, path, i, share) {
  const doc = clone(input);
  const n = /** @type {import('./doc.js').SplitNode} */ (nodeAt(doc, path));
  if (!n || n.k !== 'split' || i < 0 || i >= n.kids.length - 1) fail('no such border');
  if (n.kids[i].k === 'toolbar' || n.kids[i + 1].k === 'toolbar') fail('a toolbar keeps its own size');
  const grow = n.kids.map((c) => c.k !== 'toolbar');
  const total = n.sizes.reduce((a, s, j) => a + (grow[j] ? s : 0), 0);
  const MIN = total * 0.08;
  const d = share * total;
  const a = Math.max(MIN, n.sizes[i] + d), b = Math.max(MIN, n.sizes[i + 1] - (a - n.sizes[i]));
  const sum = n.sizes[i] + n.sizes[i + 1];
  n.sizes[i] = +(sum - b).toFixed(4);
  n.sizes[i + 1] = +b.toFixed(4);
  return doc;
}

/** @param {import('./doc.js').LayoutDoc} input @param {number[]} path @param {number} i */
export function showTab(input, path, i) {
  const doc = clone(input);
  const n = /** @type {import('./doc.js').TabsNode} */ (nodeAt(doc, path));
  if (!n || n.k !== 'tabs' || !(i >= 0 && i < n.kids.length)) fail('no such tab');
  n.active = i;
  return doc;
}

/**
 * One button back as the preset has it: what it does, how it looks and where it sits.
 * A button the preset does not have is removed.
 * @param {import('./doc.js').LayoutDoc} input @param {import('./doc.js').LayoutDoc} preset @param {string} id
 */
export function resetButton(input, preset, id) {
  const p = normalize(preset);
  let doc = clone(input);
  if (!doc.buttons[id]) fail(`no button ${id}`);
  take(doc, id);
  if (!p.buttons[id]) {
    delete doc.buttons[id];
    return doc;
  }
  doc.buttons[id] = clone(p.buttons[id]);
  const at = whereIs(p, id);
  if (at && doc.bars[at.bar]) {
    /* its old neighbour on the left, if still there, keeps it beside the same button */
    const left = p.bars[at.bar].items[at.index - 1];
    const j = left ? doc.bars[at.bar].items.indexOf(left) : -1;
    doc = moveButton(doc, id, at.bar, left && j >= 0 ? j + 1 : at.index);
  }
  return doc;
}

/**
 * The commands a button runs on a press: its sequence, or its one command.
 * @param {import('./doc.js').Button} b @returns {string[]}
 */
export const pressOf = (b) => (b.seq && b.seq.length ? b.seq : [b.cmd]);
