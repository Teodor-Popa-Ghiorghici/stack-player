/* The mouse and the wheel on the face (B11): every handler turns its event into one
   command through gestures.js and runs it. Keys are not handled here at all: the keymap
   (src/renderer/keys/) runs the face's commands while the face is in front.
   B19: a part of the face shown in a layout panel (views.js) is a canvas of its own with
   the same handlers; `map` turns its pointer into the face's room, and X.map remembers
   which canvas the pointer is on, for a drag that goes on outside it. */
import { createGestures } from './gestures.js';

const WHEEL = { passive: false };

/** @param {any} X  the face's scope (face/index.js) */
export function attachInput(X) {
  X.gestures = createGestures(X);
  attachCanvasInput(X, X.cv, null);
  /* the drag goes on outside the canvas, so the window hears it */
  const onMove = (/** @type {MouseEvent} */ ev) => {
    const c = X.gestures.move(ev);
    if (c) X.commands.run(c.id, c.args);
  };
  const onUp = () => {
    const c = X.gestures.up();
    if (c) X.commands.run(c.id, c.args);
  };
  X.listen.on(window, 'mousemove', onMove);
  X.listen.on(window, 'mouseup', onUp);
}

/**
 * @param {any} X @param {HTMLCanvasElement} cv
 * @param {((ev: MouseEvent) => {x: number, y: number}) | null} map  null: the face's own canvas
 * @returns {() => void}  detaches
 */
export function attachCanvasInput(X, cv, map) {
  const G = X.gestures;
  /** @type {Array<() => void>} */
  const offs = [];
  const on = (/** @type {string} */ type, /** @type {any} */ fn, /** @type {any} */ opt = undefined) => { cv.addEventListener(type, fn, opt); offs.push(() => cv.removeEventListener(type, fn, opt)); };
  /* ui-only: which canvas the pointer is on */
  const here = () => (X.map = map);
  on('mouseenter', here);
  on('mousedown', (/** @type {MouseEvent} */ ev) => {
    here();
    ev.stopPropagation();
    const c = G.down(ev);
    if (c) X.commands.run(c.id, c.args);
  });
  /* ui-only: the hovered row is drawn lighter; nothing runs */
  on('mousemove', (/** @type {MouseEvent} */ ev) => (here(), G.hover(ev)));
  on('mouseleave', () => (X.F.S.hover = -1));
  /* B14: a right-click on a word of the face offers to rename it (B19: or runs the button's right-click command) */
  on('contextmenu', (/** @type {MouseEvent} */ ev) => {
    here();
    ev.preventDefault();
    const c = G.rename(ev);
    if (c) X.commands.run(c.id, c.args);
  });
  on('wheel', (/** @type {WheelEvent} */ ev) => {
    here();
    const c = G.wheel(ev);
    if (c) ev.preventDefault();
    if (c) X.commands.run(c.id, c.args);
  }, WHEEL);
  return () => offs.forEach((f) => f());
}
