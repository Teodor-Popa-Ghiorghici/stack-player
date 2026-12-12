/* Reads a folder of .lrc files for the import: names and header tags only ([ar:], [ti:],
   [length:]), a few folders deep, capped, so a huge folder cannot stall the app. */
import { readdir, open } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { headerTags } from '../lyrics/find.js';

export const MAX_FILES = 5000;
const MAX_DEPTH = 4;
const HEAD_BYTES = 4096;

/** @typedef {import('../../shared/lyrics/match.js').LrcCandidate} LrcCandidate */

/**
 * @param {string} dir
 * @returns {Promise<{files: LrcCandidate[], capped: boolean}>}
 */
export async function scanFolder(dir) {
  /** @type {string[]} */
  const paths = [];
  let capped = false;
  /** @param {string} d @param {number} depth */
  async function walk(d, depth) {
    /** @type {import('node:fs').Dirent[]} */
    let list;
    try {
      list = await readdir(d, { withFileTypes: true });
    } catch {
      return;
    }
    list.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of list) {
      if (paths.length >= MAX_FILES) return void (capped = true);
      const p = join(d, e.name);
      if (e.isFile() && extname(e.name).toLowerCase() === '.lrc') paths.push(p);
      else if (e.isDirectory() && depth < MAX_DEPTH && !e.name.startsWith('.')) await walk(p, depth + 1);
    }
  }
  await walk(dir, 0);
  return { files: await scanFiles(paths), capped };
}

/**
 * @param {string[]} paths
 * @returns {Promise<LrcCandidate[]>}
 */
export async function scanFiles(paths) {
  /** @type {LrcCandidate[]} */
  const out = [];
  for (let i = 0; i < paths.length; i += 32) out.push(...(await Promise.all(paths.slice(i, i + 32).map(head))));
  return out;
}

/** @param {string} path @returns {Promise<LrcCandidate>} */
async function head(path) {
  try {
    const fh = await open(path, 'r');
    try {
      const b = Buffer.alloc(HEAD_BYTES);
      const { bytesRead } = await fh.read(b, 0, HEAD_BYTES, 0);
      return { path, ...headerTags(b.subarray(0, bytesRead).toString('utf8')) };
    } finally {
      await fh.close();
    }
  } catch {
    return { path };
  }
}
