/* Runs ffmpeg for the fixture builders. STACK_FFMPEG overrides the binary on PATH. */
import { spawn, execFileSync } from 'node:child_process';
import { cpus } from 'node:os';

export const FFMPEG = process.env.STACK_FFMPEG || 'ffmpeg';
export const FFPROBE = process.env.STACK_FFPROBE || FFMPEG.replace(/ffmpeg(\.exe)?$/i, (m, ext) => `ffprobe${ext || ''}`);

/* deterministic output: no encoder strings, no timestamps */
export const QUIET = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y'];
export const EXACT = ['-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact'];

/** @returns {string} first line of `ffmpeg -version`, or '' when ffmpeg is missing */
export function ffmpegVersion() {
  try {
    return execFileSync(FFMPEG, ['-version'], { encoding: 'utf8' }).split('\n')[0];
  } catch {
    return '';
  }
}

/**
 * @param {string[]} args
 * @param {{bin?: string}} [o]
 * @returns {Promise<Buffer>} stdout
 */
export function run(args, o = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(o.bin || FFMPEG, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    /** @type {Buffer[]} */
    const out = [];
    let err = '';
    p.stdout.on('data', (d) => out.push(d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) =>
      code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`${o.bin || FFMPEG} ${args.join(' ')}\n${err}`)),
    );
  });
}

/**
 * Runs async jobs with at most `limit` in flight.
 * @template T
 * @param {(() => Promise<T>)[]} jobs
 * @returns {Promise<T[]>}
 */
export async function pool(jobs, limit = Math.max(2, cpus().length)) {
  /** @type {T[]} */
  const out = new Array(jobs.length);
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const i = next++;
      out[i] = await jobs[i]();
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, worker));
  return out;
}
