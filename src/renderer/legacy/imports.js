/* Files brought in by hand (the file picker, a drop on the window). They are kept in
   memory for this session and served through the library contract, never written to
   browser storage: B05 adds the real, persistent library and folder scanning. */
import { createFakeLibrary } from '../../contracts/library.js';

/** @typedef {import('../../contracts/library.js').Track} Track */

const AUDIO = /\.(flac|mp3|wav|ogg|oga|opus|m4a|aac|wma|aif|aiff|webm)$/i;
/** @param {File} f */
export const isAudio = (f) => /^audio\//.test(f.type) || AUDIO.test(f.name);

/** FNV-1a, 32-bit: a short stable id, not a security hash. @param {string} s */
const hash = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
};

export function createImports() {
  /** @type {Map<string, File>} */
  const files = new Map();
  /** @type {Track[]} */
  const tracks = [];
  let lib = createFakeLibrary({ tracks });
  return {
    /** @param {File[]} list @returns {Track[]} the tracks added */
    add(list) {
      const added = [];
      for (const f of list) {
        if (!isAudio(f)) continue;
        const rel = /** @type {any} */ (f).webkitRelativePath || f.name;
        // Stable across sessions so per-disc EQ saved under this id finds the same file again.
        const id = `imp-${hash(`${rel}|${f.size}|${f.lastModified}`)}`;
        if (files.has(id)) continue;
        files.set(id, f);
        added.push({
          id,
          path: `/imported/${rel}`,
          title: f.name.replace(/\.[^.]+$/, ''),
          artist: '',
          album: '',
          duration: 0,
        });
      }
      tracks.push(...added);
      lib = createFakeLibrary({ tracks });
      return added;
    },
    library: () => lib,
    /** @param {Track} t */
    async bytes(t) {
      const f = files.get(t.id);
      return f ? f.arrayBuffer() : null;
    },
  };
}
