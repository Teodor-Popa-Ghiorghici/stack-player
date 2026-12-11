/* Labels (B14): labels.json in userData, the user's own names for buttons and labels.
   The renderer owns the overlay; main only stores the file (atomically, like settings). */
import { ipcMain } from 'electron';
import { join } from 'node:path';
import { userData } from '../paths.js';
import { readSettingsFile, writeSettingsFile } from '../../src/main/settings/store.js';
import { log } from '../log.js';

const labelsFile = () => join(userData(), 'labels.json');
const MAX_BYTES = 256 * 1024;

export function registerLabelsIpc() {
  ipcMain.handle('stack:labels:load', () => readSettingsFile(labelsFile()));
  ipcMain.handle('stack:labels:save', (_e, all) => {
    if (!all || typeof all !== 'object' || Array.isArray(all))
      throw new Error('labels must be an object');
    if (JSON.stringify(all).length > MAX_BYTES) throw new Error('labels file too large');
    writeSettingsFile(labelsFile(), all);
    log('debug', 'ipc:labels', 'saved', { n: Object.keys(all.labels || {}).length });
  });
}
