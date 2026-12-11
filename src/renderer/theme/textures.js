/* Textures as the page and the face's canvas use them. Generated tiles and a theme's
   pictures become small canvases once and are kept (a theme switched back to costs
   nothing); the page gets a data: URL of the same tile, the face a canvas pattern. */
import { generateTexture, gradientCss, TILE } from '../../shared/theme/generate.js';
import { crc32 } from '../../shared/theme/zip.js';

/** @typedef {import('../../shared/theme/schema.js').Texture} Texture */

/** @type {Map<string, {canvas: HTMLCanvasElement, url: string}>} */
const CACHE = new Map();
const MAX = 48;

/** @param {Texture} t */
const keyOf = (t) => JSON.stringify([t.kind, t.pattern, t.seed, t.tint, t.opacity, t.src]);

/** @param {{w: number, h: number, data: Uint8ClampedArray}} px */
function toCanvas(px) {
  const c = document.createElement('canvas');
  c.width = px.w; c.height = px.h;
  /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')).putImageData(new ImageData(new Uint8ClampedArray(px.data), px.w, px.h), 0, 0);
  return c;
}

/**
 * The tile for a pattern or picture texture, made once.
 * @param {Texture} t @param {Record<string, Uint8Array>} images @param {string} owner the theme id, for pictures
 * @returns {Promise<{canvas: HTMLCanvasElement, url: string} | null>}
 */
export async function tileOf(t, images, owner) {
  /* a picture is known by its bytes, so a re-imported theme with a new picture shows it */
  const bytes = t.kind === 'image' ? images[t.src] : null;
  const key = (bytes ? `${owner}:${bytes.length}:${crc32(bytes)}:` : '') + keyOf(t);
  const hit = CACHE.get(key);
  if (hit) return hit;
  let canvas;
  if (t.kind === 'pattern') canvas = toCanvas(generateTexture(/** @type {any} */ (t), TILE));
  else if (t.kind === 'image') {
    if (!bytes) return null;
    /* a picture whose header passed but whose data does not decode: that surface goes plain */
    const bmp = await createImageBitmap(new Blob([/** @type {BlobPart} */ (bytes)])).catch(() => null);
    if (!bmp) return null;
    canvas = document.createElement('canvas');
    canvas.width = bmp.width; canvas.height = bmp.height;
    const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    g.globalAlpha = t.opacity ?? 1;
    g.drawImage(bmp, 0, 0);
    bmp.close();
  } else return null;
  const e = { canvas, url: canvas.toDataURL('image/png') };
  if (CACHE.size >= MAX) CACHE.delete(/** @type {string} */ (CACHE.keys().next().value));
  CACHE.set(key, e);
  return e;
}

/** Colour with the texture's opacity, as rgba(). @param {string} c @param {number} op */
function rgba(c, op) {
  let h = c.slice(1);
  if (h.length === 3) h = h.split('').map((x) => x + x).join('');
  const a = (h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1) * op;
  return `rgba(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)}, ${Math.round(a * 1000) / 1000})`;
}

/**
 * CSS for one page surface: background-image, size and blend.
 * @param {Texture} t @param {{url: string, canvas: HTMLCanvasElement} | null} tile
 */
export function domTexture(t, tile) {
  const blend = t.blend || 'normal';
  if (t.kind === 'color') { const c = rgba(t.color, t.opacity ?? 1); return { image: `linear-gradient(${c}, ${c})`, size: 'auto', blend }; }
  if (t.kind === 'gradient') return { image: gradientCss(/** @type {any} */ (t)), size: 'auto', blend };
  if (!tile) return null;
  const s = Math.round(tile.canvas.width * (t.scale ?? 1));
  return { image: `url("${tile.url}")`, size: `${s}px ${Math.round(tile.canvas.height * (t.scale ?? 1))}px`, blend };
}

const OPS = /** @type {Record<string, GlobalCompositeOperation>} */ ({ normal: 'source-over' });

/**
 * A painter the face calls for its metal and glass: fills the rectangle with the texture.
 * @param {Record<string, {t: Texture, tile: {canvas: HTMLCanvasElement} | null}>} bySurface
 * @param {{g: CanvasRenderingContext2D, K: number}} F the face
 */
export function facePainter(bySurface, F) {
  /** @type {Map<string, CanvasPattern | null>} */
  const patterns = new Map();
  return (/** @type {string} */ surface, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h) => {
    const s = bySurface[surface];
    if (!s) return;
    const { g } = F, t = s.t;
    g.save();
    g.globalCompositeOperation = OPS[t.blend || 'normal'] || /** @type {GlobalCompositeOperation} */ (t.blend);
    if (t.kind === 'color') g.fillStyle = rgba(t.color, t.opacity ?? 1);
    else if (t.kind === 'gradient') {
      const a = ((t.angle - 90) * Math.PI) / 180, cx = x + w / 2, cy = y + h / 2, r = (Math.abs(Math.cos(a)) * w + Math.abs(Math.sin(a)) * h) / 2;
      const gr = g.createLinearGradient(cx - Math.cos(a) * r, cy - Math.sin(a) * r, cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      for (const [c, at] of t.stops) gr.addColorStop(at, rgba(c, t.opacity ?? 1));
      g.fillStyle = gr;
    } else {
      if (!s.tile) { g.restore(); return; }
      if (!patterns.has(surface)) patterns.set(surface, g.createPattern(s.tile.canvas, 'repeat'));
      const p = patterns.get(surface);
      if (!p) { g.restore(); return; }
      /* one tile pixel per screen pixel, whatever size the face is shown at */
      p.setTransform(new DOMMatrix().scale((t.scale ?? 1) / F.K));
      g.fillStyle = p;
    }
    g.fillRect(x, y, w, h);
    g.restore();
  };
}
