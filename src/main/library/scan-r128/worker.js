/* Worker thread of the loudness scan: the meter's arithmetic stays off the library
   process's main thread, so queries answer while an album is measured.
   In: {bin, items: [{id, path, rate}]}. Out: {id, m} or {id, error} per item, then {done}. */
import { parentPort } from 'node:worker_threads';
import { measureFile } from './measure.js';

parentPort?.on('message', async (/** @type {{bin: string, items: {id: number, path: string, rate: number}[]}} */ job) => {
  for (const it of job.items) {
    try {
      const m = await measureFile(job.bin, it.path, { rate: it.rate });
      parentPort?.postMessage({ id: it.id, m });
    } catch (e) {
      parentPort?.postMessage({ id: it.id, error: String(/** @type {Error} */ (e)?.message || e) });
    }
  }
  parentPort?.postMessage({ done: true });
});
