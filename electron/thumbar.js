/* Windows taskbar thumbnail buttons (B24): previous, play/pause, next under the preview. The
   buttons run the same renderer commands as the tray and media keys. The pixels come from
   src/shared/shell/thumbicons.js; labels are the tray's (already translated by the renderer). */
import { nativeImage } from 'electron';
import { thumbIcon } from '../src/shared/shell/thumbicons.js';

/** @type {Map<string, Electron.NativeImage>} */
const cache = new Map();
/** @param {'play' | 'pause' | 'next' | 'prev'} name */
function icon(name) {
  let img = cache.get(name);
  if (!img) {
    const g = thumbIcon(name, 32);
    // createFromBitmap wants BGRA; scaleFactor 2 makes the 32 px glyph a 16 px (logical) button
    const bgra = Buffer.alloc(g.rgba.length);
    for (let i = 0; i < g.rgba.length; i += 4) {
      bgra[i] = g.rgba[i + 2];
      bgra[i + 1] = g.rgba[i + 1];
      bgra[i + 2] = g.rgba[i];
      bgra[i + 3] = g.rgba[i + 3];
    }
    img = nativeImage.createFromBitmap(bgra, { width: g.width, height: g.height, scaleFactor: 2 });
    cache.set(name, img);
  }
  return img;
}

/**
 * @param {Electron.BrowserWindow | null} win
 * @param {{playing: boolean, labels: {toggle: string, next: string, prev: string}, send: (action: string) => void}} o
 * @returns {boolean} whether the buttons were set (Windows only)
 */
export function setThumbar(win, o) {
  if (process.platform !== 'win32' || !win || win.isDestroyed()) return false;
  return win.setThumbarButtons([
    { tooltip: o.labels.prev, icon: icon('prev'), click: () => o.send('prev') },
    { tooltip: o.labels.toggle, icon: icon(o.playing ? 'pause' : 'play'), click: () => o.send('toggle') },
    { tooltip: o.labels.next, icon: icon('next'), click: () => o.send('next') },
  ]);
}
