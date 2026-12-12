/* The playing track's picture, for the Now Playing card, Theater, the visuals and the mini
   player: the library's cover at 512 px when it has one, else the disc's own label (the
   rack's picture or the art nobody drew), else a picture made from the title. */
import { makeArt } from '../face/art.js';

/** @typedef {HTMLImageElement | HTMLCanvasElement} Pic */

/**
 * @param {{engine: any, face: () => any, library: () => any}} o
 */
export function createArt(o) {
  /** @type {Pic | null} */
  let pic = null;
  let url = '';
  /** @type {Pic | null} */
  let urlOf = null;
  let seq = 0;
  /** @type {Set<() => void>} */
  const subs = new Set();
  const tell = () => subs.forEach((f) => f());

  /** the disc in the rack's tray when it is this track, else a made-up one */
  function fallback(/** @type {any} */ t) {
    const S = o.face()?.S;
    const d = S && S.list[S.ix];
    if (d && d.art && (d.id === t.id || d.title === t.title)) return d.art;
    return makeArt(`${t.artist || ''}\u0000${t.album || t.title || ''}`, '#ffb43c');
  }

  async function update() {
    const my = ++seq;
    const t = o.engine.current();
    if (!t) { pic = null; return tell(); }
    pic = fallback(t);
    tell();
    const lib = o.library();
    if (!t.coverId || !lib?.cover) return;
    const u = await lib.cover(t.coverId, 512).catch(() => null);
    if (!u || my !== seq) return;
    const img = new Image();
    img.decoding = 'async';
    img.src = u;
    await img.decode().catch(() => null);
    if (my !== seq || !img.naturalWidth) return;
    pic = img;
    tell();
  }
  o.engine.events.on('track', () => void update());
  void update();

  return {
    get: () => pic,
    /** the picture as a small PNG data: URL another window can load ('' with none); made once per picture */
    url() {
      if (!pic) return '';
      if (url && urlOf === pic) return url;
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 160;
        /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')).drawImage(pic, 0, 0, 160, 160);
        url = c.toDataURL('image/png');
        urlOf = pic;
      } catch { url = ''; }
      return url;
    },
    /** @param {() => void} f */
    on(f) { subs.add(f); return () => subs.delete(f); },
    refresh: () => void update(),
  };
}
