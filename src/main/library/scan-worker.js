/* worker_threads entry: reads tags for batches of files so the library service's own
   thread stays free for queries while a scan runs. */
import { parentPort, workerData } from 'node:worker_threads';
import { readOne } from './read-file.js';

parentPort?.on('message', async (/** @type {{id: number, files: import('./read-file.js').FileStat[]}} */ m) => {
  /* several files in flight per worker: opening a file is mostly waiting (antivirus
     hooks on Windows make each open slow), so overlap the waits */
  const out = new Array(m.files.length);
  let next = 0;
  const lane = async () => {
    for (let i = next++; i < m.files.length; i = next++) out[i] = await readOne(m.files[i], workerData.coverDir);
  };
  await Promise.all(Array.from({ length: Math.min(8, m.files.length) }, lane));
  parentPort?.postMessage({ id: m.id, results: out });
});
