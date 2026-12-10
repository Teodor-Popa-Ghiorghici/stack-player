/* Remembers the window's size, position and fullscreen state between runs. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { screen } from 'electron';

export const MIN_W = 640;
export const MIN_H = 400;

/** @typedef {{width?: number, height?: number, x?: number, y?: number, fullscreen?: boolean}} WinState */

/** @param {string} file @returns {WinState} */
export function loadWindowState(file) {
  try {
    const s = JSON.parse(readFileSync(file, 'utf8'));
    const ok = (/** @type {unknown} */ n) => typeof n === 'number' && Number.isFinite(n);
    if (!ok(s.width) || !ok(s.height)) return {};
    /* drop a saved position that is no longer on any display */
    const onScreen =
      ok(s.x) &&
      ok(s.y) &&
      screen.getAllDisplays().some((d) => {
        const b = d.workArea;
        return (
          s.x < b.x + b.width - 40 &&
          s.x + s.width > b.x + 40 &&
          s.y >= b.y - 10 &&
          s.y < b.y + b.height - 40
        );
      });
    return {
      width: Math.max(MIN_W, s.width),
      height: Math.max(MIN_H, s.height),
      ...(onScreen ? { x: s.x, y: s.y } : {}),
      fullscreen: s.fullscreen === true,
    };
  } catch {
    return {};
  }
}

/** @param {string} file @param {Electron.BrowserWindow} win @param {Electron.Rectangle} normal */
export function saveWindowState(file, win, normal) {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({ ...normal, fullscreen: win.isFullScreen() }));
  } catch {
    /* losing window geometry is harmless */
  }
}

/** Tracks the windowed bounds, so quitting from fullscreen or maximized restores them.
 * @param {Electron.BrowserWindow} win @param {string} file */
export function trackWindowState(win, file) {
  let normal = win.getBounds();
  const track = () => {
    if (!win.isFullScreen() && !win.isMaximized() && !win.isMinimized()) normal = win.getBounds();
  };
  win.on('resize', track);
  win.on('move', track);
  win.on('close', () => saveWindowState(file, win, normal));
}
