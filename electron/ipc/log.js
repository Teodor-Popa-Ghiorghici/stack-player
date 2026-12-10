import { ipcMain } from 'electron';
import { log } from '../log.js';

const LEVELS = new Set(['debug', 'info', 'warn', 'error']);

export function registerLogIpc() {
  ipcMain.on('stack:log', (_e, lvl, msg, data) => {
    const safe = data && typeof data === 'object' ? data : undefined;
    log(LEVELS.has(lvl) ? lvl : 'info', 'renderer', String(msg).slice(0, 4000), safe);
  });
}
