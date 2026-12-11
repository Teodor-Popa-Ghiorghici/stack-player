/* Files brought in by hand (the file picker, a drop on the window). They are kept in
   memory for this session and served through the library contract, never written to
   browser storage: B05 adds the real, persistent library and folder scanning. */
import { createFakeLibrary } from '../../contracts/library.js';

/** @typedef {import('../../contracts/library.js').Track} Track */

const AUDIO = /\.(flac|mp3|wav|ogg|oga|opus|m4a|aac|wma|aif|aiff|webm)$/i;
/** @param {File} f */
export const isAudio = (f) => /^audio\//.test(f.type) || AUDIO.test(f.name);

export function createImports() {
  /** @type {Map<string, File>} */
  const files = new Map();
  /** @type {Track[]} */
  const tracks = [];
  let n = 0;
  let lib = createFakeLibrary({ tracks });
  return {
    /** @param {File[]} list @returns {Track[]} the tracks added */
    add(list) {
      const added = [];
      for (const f of list) {
        if (!isAudio(f)) continue;
        const id = `imp${String(++n).padStart(5, '0')}`;
        const rel = /** @type {any} */ (f).webkitRelativePath || f.name;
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
