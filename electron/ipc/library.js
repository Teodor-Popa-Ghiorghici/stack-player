/* Library IPC: the renderer reaches the library service (src/main/library/) only
   through 'stack:library:call' with a fixed method list. Events are pushed to every
   window on 'stack:library:event'. */
import { app, ipcMain, BrowserWindow } from 'electron';
import { createLibraryHost } from '../../src/main/library/host.js';
import { METHODS } from '../../src/main/library/methods.js';
import { userData } from '../paths.js';
import { log } from '../log.js';

/* coverFile returns disk paths: main-side only */
const RENDERER_METHODS = new Set(METHODS.filter((m) => m !== 'coverFile'));

export function registerLibraryIpc() {
  const host = createLibraryHost({ dir: userData(), log: (lvl, msg, data) => log(lvl, 'library', msg, data) });
  host.on((event, data) => {
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('stack:library:event', event, data);
  });
  ipcMain.handle('stack:library:call', (_e, method, args) => {
    if (typeof method !== 'string' || !RENDERER_METHODS.has(method)) throw new Error(`unknown library method ${method}`);
    if (!Array.isArray(args)) throw new Error('library args must be an array');
    return host.call(method, args);
  });
  ipcMain.handle('stack:library:cover', (_e, id, size) => host.cover(String(id), Number(size) || 128));
  app.on('will-quit', () => host.stop());
}
