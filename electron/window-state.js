/* Remembers size, position, maximized and fullscreen state per display. The pure
   rules are in window-place.js; this file reads displays and the window. */
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';
import { screen } from 'electron';
import { normalizeState, pickPlacement, remember, displayKey } from './window-place.js';

export { MIN_W, MIN_H } from './window-place.js';

/** @param {string} file */
export function loadWindowState(file) {
  /** @type {unknown} */
  let raw = null;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    /* first run or unreadable: defaults */
  }
  const displays = screen.getAllDisplays();
  const st = normalizeState(raw, displays);
  return { st, place: pickPlacement(st, displays, screen.getPrimaryDisplay()) };
}

/** @param {string} file @param {import('./window-place.js').WinState} st */
function write(file, st) {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file + '.tmp', JSON.stringify(st));
    renameSync(file + '.tmp', file);
  } catch {
    /* losing window geometry is harmless */
  }
}

/**
 * Tracks the windowed bounds, so quitting from fullscreen or maximized restores them,
 * and saves on close. @param {Electron.BrowserWindow} win @param {string} file
 * @param {import('./window-place.js').WinState} st
 */
export function trackWindowState(win, file, st) {
  let normal = win.getBounds();
  const track = () => {
    if (!win.isFullScreen() && !win.isMaximized() && !win.isMinimized()) normal = win.getBounds();
  };
  win.on('resize', track);
  win.on('move', track);
  const save = () => {
    if (win.isDestroyed()) return;
    const key = displayKey(screen.getDisplayMatching(normal));
    st = remember(st, key, {
      ...normal,
      maximized: win.isMaximized(),
      fullscreen: win.isFullScreen(),
    });
    write(file, st);
  };
  /* 'close' can be cancelled (close-to-tray, flush on quit); saving twice is harmless */
  win.on('close', save);
  return save;
}
