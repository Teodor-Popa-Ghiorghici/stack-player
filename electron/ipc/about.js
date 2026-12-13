/* B24: the licence texts the About page shows. Only a fixed list of ids is readable, each
   from where the packaged app (or the source tree) keeps it; the page never names a path. */
import { app, ipcMain } from 'electron';
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { ORIGIN } from '../resolve.js';
import { ROOT } from '../paths.js';

const MAX = 200_000;

/** @returns {Record<string, string[]>} candidate files, first that exists wins */
function sources() {
  const plat = `${process.platform}-${process.arch}`;
  const beside = dirname(process.execPath);
  return {
    ffmpeg: [join(process.resourcesPath || '', 'ffmpeg', 'COPYING.LGPLv2.1'), join(ROOT, 'vendor', 'ffmpeg', plat, 'COPYING.LGPLv2.1')],
    electron: [join(beside, 'LICENSE.electron.txt'), join(beside, 'LICENSE')],
  };
}

export function registerAboutIpc() {
  /** the answer: the text and the folder it was read from, or null when no file was found */
  ipcMain.handle('stack:about:licence', async (e, id) => {
    if (!e.senderFrame?.url.startsWith(ORIGIN + '/')) throw new Error('only the app page may ask');
    const list = sources()[String(id)];
    for (const file of list || []) {
      try {
        return { text: (await readFile(file, 'utf8')).slice(0, MAX), file, packaged: app.isPackaged };
      } catch {
        /* try the next place */
      }
    }
    return null;
  });
  ipcMain.handle('stack:about:folder', (e) => {
    if (!e.senderFrame?.url.startsWith(ORIGIN + '/')) throw new Error('only the app page may ask');
    return dirname(process.execPath);
  });
}
