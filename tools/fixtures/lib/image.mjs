/* Cover art without image libraries: a binary PPM that ffmpeg turns into PNG or JPEG. */

/**
 * Diagonal two-colour gradient with a centred square, so covers are recognisable.
 * @param {number} w @param {number} h @param {[number, number, number]} a @param {[number, number, number]} b
 * @returns {Buffer}
 */
export function ppm(w, h, a, b) {
  const head = Buffer.from(`P6\n${w} ${h}\n255\n`, 'latin1');
  const px = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const t = (x + y) / (w + h - 2);
      const inside = Math.abs(x - w / 2) < w / 6 && Math.abs(y - h / 2) < h / 6;
      for (let c = 0; c < 3; c++) px[(y * w + x) * 3 + c] = inside ? 255 - a[c] : Math.round(a[c] + (b[c] - a[c]) * t);
    }
  return Buffer.concat([head, px]);
}
