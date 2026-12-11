/* Open requests from the command line, a second instance or the OS ("Open with",
   drag onto the icon). Paths are resolved to tracks here (main side, it has the file
   system) and sent to the renderer once it says it is listening. */
import { ipcMain } from 'electron';
import { resolveOpen } from '../src/main/app/open-items.js';
import { log } from './log.js';

/** @typedef {import('./args.js').OpenRequest} OpenRequest */
/** @typedef {import('../src/main/app/open-items.js').OpenItems & {mode: 'play' | 'enqueue'}} OpenPayload */

/** @type {OpenPayload[]} */
const pending = [];
/** @type {Electron.WebContents | null} */
let target = null;
/* resolve requests one at a time so a slow folder walk cannot reorder them */
let chain = Promise.resolve();

/**
 * @param {OpenRequest} req
 * @param {'play' | 'enqueue'} fallback  what 'default' means (first launch plays)
 */
export function requestOpen(req, fallback) {
  if (!req.paths.length) return;
  const mode = req.mode === 'default' ? fallback : req.mode;
  chain = chain.then(async () => {
    const t0 = performance.now();
    const items = await resolveOpen(req.paths).catch((e) => {
      log('error', 'main', 'open failed', { err: String(e) });
      return null;
    });
    if (!items) return;
    log('info', 'main', 'open', {
      mode,
      tracks: items.tracks.length,
      lyrics: items.lyrics.length,
      themes: items.themes.length,
      skipped: items.skipped.length,
      ms: Math.round(performance.now() - t0),
    });
    deliver({ ...items, mode });
  });
}

/** @param {OpenPayload} p */
function deliver(p) {
  if (target && !target.isDestroyed()) target.send('stack:shell:open', p);
  else pending.push(p);
}

export function registerOpenIpc() {
  /* the renderer calls this once its shell is mounted; later opens are pushed */
  ipcMain.handle('stack:shell:listen', (e) => {
    target = e.sender;
    return pending.splice(0);
  });
}
