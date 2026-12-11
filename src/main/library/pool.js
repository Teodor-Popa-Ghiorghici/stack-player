/* A small worker_threads pool for tag reading. Falls back to reading in-thread when
   workers cannot start (so a packaging problem slows a scan instead of breaking it). */
import { Worker } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { readOne } from './read-file.js';

/** @typedef {import('./read-file.js').FileStat} FileStat */
/** @typedef {import('./read-file.js').ReadResult} ReadResult */

/** @param {string} coverDir @param {number} [size] */
export function createPool(coverDir, size = Math.max(1, Math.min(4, availableParallelism() - 1))) {
  /** @type {Worker[]} */
  const workers = [];
  /** @type {Map<number, (r: ReadResult[]) => void>} */
  const waiting = new Map();
  /** @type {Worker[]} */
  const idle = [];
  /** @type {Array<() => void>} */
  const queue = [];
  let seq = 0;
  let inline = false;
  /** @type {Map<Worker, {id: number, files: FileStat[]}>} */
  const busy = new Map();
  try {
    for (let i = 0; i < size; i++) {
      const w = new Worker(new URL('./scan-worker.js', import.meta.url), { workerData: { coverDir } });
      w.on('message', (m) => {
        busy.delete(w);
        waiting.get(m.id)?.(m.results);
        waiting.delete(m.id);
        idle.push(w);
        queue.shift()?.();
      });
      w.on('error', async () => {
        /* finish the dead worker's batch here; later batches run in-thread */
        inline = true;
        const job = busy.get(w);
        busy.delete(w);
        if (job) {
          const out = [];
          for (const f of job.files) out.push(await readOne(f, coverDir));
          waiting.get(job.id)?.(out);
          waiting.delete(job.id);
        }
        for (const next of queue.splice(0)) next();
      });
      workers.push(w);
      idle.push(w);
    }
  } catch {
    inline = true;
  }

  /** @param {FileStat[]} files @returns {Promise<ReadResult[]>} */
  async function run(files) {
    if (inline) {
      const out = [];
      for (const f of files) out.push(await readOne(f, coverDir));
      return out;
    }
    while (!idle.length && !inline) await new Promise((r) => queue.push(() => r(undefined)));
    if (inline) return run(files);
    const w = /** @type {Worker} */ (idle.pop());
    const id = ++seq;
    return new Promise((resolve) => {
      waiting.set(id, resolve);
      busy.set(w, { id, files });
      w.postMessage({ id, files });
    });
  }

  return {
    run,
    size: () => (inline ? 1 : workers.length),
    close: () => Promise.all(workers.map((w) => w.terminate())),
  };
}
