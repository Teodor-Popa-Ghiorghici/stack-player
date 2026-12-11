/* worker_threads entry: reads tags for batches of files so the library service's own
   thread stays free for queries while a scan runs. */
import { parentPort, workerData } from 'node:worker_threads';
import { readOne } from './read-file.js';

parentPort?.on('message', async (/** @type {{id: number, files: import('./read-file.js').FileStat[]}} */ m) => {
  const out = [];
  for (const f of m.files) out.push(await readOne(f, workerData.coverDir));
  parentPort?.postMessage({ id: m.id, results: out });
});
