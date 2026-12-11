/* B10: the system folder picker for "Where is your music?" and "Move to folder". Only the
   app page may ask; the answer is a path or null. */
import { ipcMain, dialog, BrowserWindow } from 'electron';
import { ORIGIN } from '../resolve.js';

export function registerDialogIpc() {
  ipcMain.handle('stack:dialog:folder', async (e) => {
    if (!e.senderFrame?.url.startsWith(ORIGIN + '/')) throw new Error('dialogs are only for the app page');
    const win = BrowserWindow.fromWebContents(e.sender);
    const opts = /** @type {Electron.OpenDialogOptions} */ ({ properties: ['openDirectory'] });
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
  });
}
