/* Tray icon and its menu. Shown only while close-to-tray is on. Labels come from the
   renderer (t() lives there) and every item runs a renderer command. */
import { Tray, Menu, nativeImage } from 'electron';
import { join } from 'node:path';
import { ROOT } from './paths.js';

/** @typedef {{show: string, toggle: string, next: string, prev: string, quit: string, tip: string}} TrayLabels */

/** @type {Tray | null} */
let tray = null;

/**
 * @param {boolean} on
 * @param {TrayLabels} labels
 * @param {{show: () => void, command: (id: string) => void, quit: () => void}} act
 */
export function setTray(on, labels, act) {
  if (!on) {
    tray?.destroy();
    tray = null;
    return;
  }
  if (!tray) {
    const img = nativeImage.createFromPath(join(ROOT, 'electron', 'assets', 'tray.png'));
    tray = new Tray(process.platform === 'win32' ? img.resize({ width: 16, height: 16 }) : img);
    tray.on('click', () => act.show());
  }
  tray.setToolTip(labels.tip);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: labels.show, click: act.show },
      { type: 'separator' },
      { label: labels.toggle, click: () => act.command('toggle') },
      { label: labels.next, click: () => act.command('next') },
      { label: labels.prev, click: () => act.command('prev') },
      { type: 'separator' },
      { label: labels.quit, click: act.quit },
    ]),
  );
}

export const hasTray = () => !!tray;
