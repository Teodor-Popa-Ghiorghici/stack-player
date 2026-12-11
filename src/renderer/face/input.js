/* The mouse and the wheel on the face (B11): every handler turns its event into one
   command through gestures.js and runs it. Keys are not handled here at all: the keymap
   (src/renderer/keys/) runs the face's commands while the face is in front. */
import { createGestures } from './gestures.js';

const WHEEL = { passive: false };

/** @param {any} X  the face's scope (face/index.js) */
export function attachInput(X) {
  const { cv } = X;
  const G = createGestures(X);
  X.gestures = G;
  cv.addEventListener('mousedown', (/** @type {MouseEvent} */ ev) => {
    ev.stopPropagation();
    const c = G.down(ev);
    if (c) X.commands.run(c.id, c.args);
  });
  /* the drag goes on outside the canvas, so the window hears it */
  const onMove = (/** @type {MouseEvent} */ ev) => {
    const c = G.move(ev);
    if (c) X.commands.run(c.id, c.args);
  };
  const onUp = () => {
    const c = G.up();
    if (c) X.commands.run(c.id, c.args);
  };
  X.listen.on(window, 'mousemove', onMove);
  X.listen.on(window, 'mouseup', onUp);
  /* ui-only: the hovered row is drawn lighter; nothing runs */
  cv.addEventListener('mousemove', (/** @type {MouseEvent} */ ev) => G.hover(ev));
  cv.addEventListener('mouseleave', () => (X.F.S.hover = -1));
  /* B14: a right-click on a word of the face offers to rename it */
  cv.addEventListener('contextmenu', (/** @type {MouseEvent} */ ev) => {
    ev.preventDefault();
    const c = G.rename(ev);
    if (c) X.commands.run(c.id, c.args);
  });
  cv.addEventListener(
    'wheel',
    (/** @type {WheelEvent} */ ev) => {
      const c = G.wheel(ev);
      if (c) ev.preventDefault();
      if (c) X.commands.run(c.id, c.args);
    },
    WHEEL,
  );
}
