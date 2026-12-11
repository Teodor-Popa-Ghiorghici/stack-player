/* Wearing a theme: one <style> rewrite for every CSS custom property and page texture,
   a few classes on <html>, and the face's inks, font, text scale and texture painter.
   Nothing reloads; the next frame is in the new theme. */
import { resolveTheme, cssText } from '../../shared/theme/resolve.js';
import { tileOf, domTexture, facePainter } from './textures.js';

/** @typedef {import('./catalog.js').Entry} Entry */

const PAGE = ['window', 'chrome', 'panel'];
const FACE = ['metal', 'glass'];
const MODES = ['off', 'accents', 'full', 'blurred'];

/**
 * @param {{face: () => any, albumOverride: () => string, onArt: (on: boolean) => void}} o
 */
export function createApplier(o) {
  const style = document.createElement('style');
  style.id = 'stack-theme';
  document.head.appendChild(style);
  const html = document.documentElement;
  let seq = 0;

  /**
   * @param {Entry} entry
   * @returns {Promise<{ms: number, album: string}>}
   */
  async function apply(entry) {
    const t0 = performance.now(), mine = ++seq;
    const r = resolveTheme(entry.theme);
    const over = o.albumOverride();
    const album = MODES.includes(over) ? over : r.album;
    /* tiles first (cached after the first time); a newer apply wins if this one is slow */
    /** @type {Record<string, {t: any, tile: any}>} */
    const tex = {};
    for (const [s, t] of Object.entries(r.textures)) tex[s] = { t, tile: await tileOf(t, entry.images, entry.id).catch(() => null) };
    if (mine !== seq) return { ms: performance.now() - t0, album };
    const css = [cssText(r)];
    for (const s of PAGE) {
      const d = tex[s] && domTexture(tex[s].t, tex[s].tile);
      if (d) css.push(`--tex-${s}: ${d.image}; --tex-${s}-size: ${d.size}; --tex-${s}-blend: ${d.blend};`);
    }
    style.textContent = `:root { ${css.join(' ')} }`; // i18n-ok: a stylesheet, not words
    for (const s of PAGE) html.classList.toggle(`tx-${s}`, !!tex[s]);
    for (const m of MODES) html.classList.toggle(`album-${m}`, m === album);
    html.dataset.theme = entry.id;
    const face = o.face();
    if (face) {
      /** @type {Record<string, any>} */
      const ft = {};
      for (const s of FACE) if (tex[s]) ft[s] = tex[s];
      face.look({
        inks: r.inks, album, FS: Number(r.tokens['face.textScale']), font: String(r.tokens['font.face']),
        texture: Object.keys(ft).length ? facePainter(ft, face.scope.F) : undefined,
      });
    }
    o.onArt(album === 'blurred');
    return { ms: performance.now() - t0, album };
  }
  return { apply };
}
