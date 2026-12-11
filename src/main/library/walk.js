/* Lists audio files (with size and mtime) and folder images under a root. Symlinked
   folders are not followed: a loop would never end and a library is rarely spread that way. */
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { AUDIO_EXTENSIONS } from '../../shared/tags/index.js';
import { extOf, toSlash } from '../../shared/library-model/paths.js';

const AUDIO = new Set(AUDIO_EXTENSIONS);
const IMAGE = /^(cover|folder|front|album|albumart|albumartsmall)\.(jpe?g|png|webp)$/i;

/**
 * @param {string} root
 * @param {{shouldStop?: () => boolean}} [o]
 * @returns {Promise<{files: {path: string, size: number, mtime: number}[], images: Map<string, string>}>}
 *   images: folder -> best cover image path in it
 */
export async function walk(root, o = {}) {
  /** @type {{path: string, size: number, mtime: number}[]} */
  const files = [];
  /** @type {Map<string, string>} */
  const images = new Map();
  const dirs = [root];
  while (dirs.length && !o.shouldStop?.()) {
    const dir = /** @type {string} */ (dirs.pop());
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      continue; /* unreadable folder: skip, keep scanning */
    }
    /** @type {string[]} */
    const audio = [];
    for (const e of entries) {
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        if (!e.name.startsWith('.')) dirs.push(p);
      } else if (e.isFile()) {
        if (AUDIO.has(extOf(e.name))) audio.push(p);
        else if (IMAGE.test(e.name)) {
          const cur = images.get(toSlash(dir));
          if (!cur || rank(e.name) < rank(cur)) images.set(toSlash(dir), p);
        }
      }
    }
    for (let i = 0; i < audio.length; i += 64) {
      const st = await Promise.all(audio.slice(i, i + 64).map((p) => stat(p).catch(() => null)));
      st.forEach((s, j) => {
        if (s) files.push({ path: toSlash(audio[i + j]), size: s.size, mtime: s.mtimeMs });
      });
    }
  }
  return { files, images };
}

/** @param {string} name lower is better */
const rank = (name) => ['cover', 'folder', 'front', 'album', 'albumart', 'albumartsmall'].indexOf(name.toLowerCase().replace(/^.*[\\/]/, '').replace(/\..*$/, ''));
