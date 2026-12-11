/* Layout (B19): layout.json in userData, the user's layouts and profiles. The renderer
   checks the document (src/shared/layout/file.js); main only stores it atomically. */
import { ipcMain } from 'electron';
import { join } from 'node:path';
import { userData } from '../paths.js';
import { readSettingsFile, writeSettingsFile } from '../../src/main/settings/store.js';
import { log } from '../log.js';

const layoutFile = () => join(userData(), 'layout.json');
const MAX_BYTES = 1024 * 1024;

export function registerLayoutIpc() {
  ipcMain.handle('stack:layout:load', () => readSettingsFile(layoutFile()));
  ipcMain.handle('stack:layout:save', (_e, all) => {
    if (!all || typeof all !== 'object' || Array.isArray(all)) throw new Error('layout must be an object');
    if (JSON.stringify(all).length > MAX_BYTES) throw new Error('layout file too large');
    writeSettingsFile(layoutFile(), all);
    log('debug', 'ipc:layout', 'saved', { preset: all.preset });
  });
}
