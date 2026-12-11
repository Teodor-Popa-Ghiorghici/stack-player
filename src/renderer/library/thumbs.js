/* Album pictures, lazy: a cell asks when it is drawn, the library's cover cache answers
   (a blob: URL made once per cover), and the picture is set only if the cell still shows
   that album. Albums without one get a tint from their name. */

const TINTS = ['#5bff9e', '#4fe3ff', '#ffb43c', '#e8ecf2', '#ff5c5c'];
/** @param {string} s */
const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** @param {() => import('../../contracts/library.js').Library} lib */
export function createThumbs(lib) {
  /** @type {Map<string, string | null>} */
  const ready = new Map();
  /** @type {Map<string, Promise<string | null>>} */
  const asked = new Map();
  /** @param {HTMLElement} box @param {string | undefined} coverId @param {string} seed */
  return function cover(box, coverId, seed) {
    box.style.setProperty('--tint', TINTS[hash(seed) % TINTS.length]);
    box.dataset.cover = coverId || '';
    box.classList.remove('has');
    box.style.backgroundImage = '';
    if (!coverId) return;
    const url = ready.get(coverId);
    if (url !== undefined) return url && set(box, url);
    let p = asked.get(coverId);
    if (!p) {
      p = lib().cover(coverId, 128).catch(() => null);
      asked.set(coverId, p);
      p.then((u) => ready.set(coverId, u));
    }
    p.then((u) => {
      if (u && box.dataset.cover === coverId) set(box, u);
    });
  };
}
/** @param {HTMLElement} box @param {string} url */
function set(box, url) {
  box.style.backgroundImage = `url("${url}")`;
  box.classList.add('has');
}
