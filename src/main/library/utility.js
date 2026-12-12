/* Electron utility-process entry for the library service. Messages from the main
   process: {type: 'init', dir} once, then {id, method, args}. Replies {id, result} or
   {id, error}; service events go up as {type: 'event'} and logs as {type: 'log'}. */
import { createLibraryService } from './service.js';
import { METHODS } from './methods.js';

const port = /** @type {any} */ (process).parentPort;
/** @type {ReturnType<typeof createLibraryService> | null} */
let svc = null;

port?.on('message', async (/** @type {{data: any}} */ e) => {
  const m = e.data;
  if (m.type === 'init') {
    svc = createLibraryService({
      dir: m.dir,
      ffmpeg: m.ffmpeg,
      emit: (event, data) => port.postMessage({ type: 'event', event, data }),
      log: (lvl, msg, data) => port.postMessage({ type: 'log', lvl, msg, data }),
    });
    port.postMessage({ type: 'ready' });
    return;
  }
  if (m.type === 'close') {
    await svc?.close();
    process.exit(0);
  }
  try {
    if (!svc) throw new Error('library not initialised');
    if (!METHODS.includes(m.method)) throw new Error(`unknown library method ${m.method}`);
    /* B12: the background loudness scan pauses while the library is being used */
    if (!m.method.startsWith('r128')) svc.r128Touch();
    const result = await /** @type {any} */ (svc)[m.method](...(m.args || []));
    port.postMessage({ type: 'reply', id: m.id, result });
  } catch (err) {
    port.postMessage({ type: 'reply', id: m.id, error: String(/** @type {Error} */ (err)?.message || err) });
  }
});
