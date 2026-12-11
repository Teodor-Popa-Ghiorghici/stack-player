/* Keys (B11): keys.json in userData, and the optional global hotkeys. The renderer owns the
   keymap; main only stores the file and holds the system-wide shortcuts it is handed, then
   tells the window which command a pressed one stands for. */
import { app, globalShortcut, ipcMain } from 'electron';
import { join } from 'node:path';
import { userData } from '../paths.js';
import { readSettingsFile, writeSettingsFile } from '../../src/main/settings/store.js';
import { log } from '../log.js';

const keysFile = () => join(userData(), 'keys.json');
const ID = /^[a-z][a-z0-9]*(\.[a-z0-9-]+)+$/;
/* accelerators are names and "+": nothing else reaches globalShortcut */
const ACCEL = /^[A-Za-z0-9+\-=[\];',./\\`*]+$/;

export function registerKeysIpc() {
  ipcMain.handle('stack:keys:load', () => readSettingsFile(keysFile()));
  ipcMain.handle('stack:keys:save', (_e, all) => {
    if (!all || typeof all !== 'object' || Array.isArray(all))
      throw new Error('keys must be an object');
    writeSettingsFile(keysFile(), all);
    log('debug', 'ipc:keys', 'saved');
  });
  /* list: [{accel, id}]; replaces every shortcut held before. Returns the accels refused
     (taken by another app, or not a key the system can hold). */
  ipcMain.handle('stack:keys:global', (e, list) => {
    globalShortcut.unregisterAll();
    if (!Array.isArray(list)) return [];
    const sender = e.sender;
    /** @type {string[]} */
    const refused = [];
    for (const it of list.slice(0, 64)) {
      if (!it || typeof it.accel !== 'string' || !ACCEL.test(it.accel) || !ID.test(String(it.id)))
        continue;
      let ok = false;
      try {
        ok = globalShortcut.register(it.accel, () => {
          if (!sender.isDestroyed()) sender.send('stack:keys:fired', it.id);
        });
      } catch {
        ok = false;
      }
      if (!ok) refused.push(it.accel);
    }
    log('info', 'ipc:keys', 'global hotkeys', { held: list.length - refused.length, refused });
    return refused;
  });
  app.on('will-quit', () => globalShortcut.unregisterAll());
}
