import { ipcMain } from 'electron';
import { settingsFile } from '../paths.js';
import { readSettingsFile, writeSettingsFile } from '../../src/main/settings/store.js';
import { log } from '../log.js';

export function registerSettingsIpc() {
  ipcMain.handle('stack:settings:load', () => readSettingsFile(settingsFile()));
  ipcMain.handle('stack:settings:save', (_e, all) => {
    if (!all || typeof all !== 'object' || Array.isArray(all))
      throw new Error('settings must be an object');
    writeSettingsFile(settingsFile(), all);
    log('debug', 'ipc:settings', 'saved');
  });
}
