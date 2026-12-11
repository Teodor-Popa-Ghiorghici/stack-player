/* Pixel diff for visual baselines. A pixel counts as changed when any channel moves by
   more than `tolerance` (anti-aliasing noise stays under it); the image fails when the
   changed share exceeds `threshold`. The diff image shows changes in red over a faded copy. */

/** @typedef {import('./png.mjs').Image} Image */

/**
 * @param {Image} a  baseline
 * @param {Image} b  new screenshot
 * @param {{tolerance?: number, threshold?: number}} [o]
 * @returns {{changed: number, total: number, ratio: number, pass: boolean, sizeMismatch: boolean, image: Image}}
 */
export function diffImages(a, b, o = {}) {
  const tolerance = o.tolerance ?? 16;
  const threshold = o.threshold ?? 0.001;
  const width = Math.max(a.width, b.width);
  const height = Math.max(a.height, b.height);
  const data = new Uint8Array(width * height * 4);
  let changed = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o4 = (y * width + x) * 4;
      const inA = x < a.width && y < a.height;
      const inB = x < b.width && y < b.height;
      const ia = (y * a.width + x) * 4;
      const ib = (y * b.width + x) * 4;
      let diff = !inA || !inB;
      if (!diff)
        for (let c = 0; c < 4; c++)
          if (Math.abs(a.data[ia + c] - b.data[ib + c]) > tolerance) diff = true;
      if (diff) {
        changed++;
        data.set([255, 0, 0, 255], o4);
      } else {
        const g = (a.data[ia] * 0.3 + a.data[ia + 1] * 0.59 + a.data[ia + 2] * 0.11) | 0;
        const v = 255 - ((255 - g) >> 2);
        data.set([v, v, v, 255], o4);
      }
    }
  }
  const total = width * height;
  const ratio = total ? changed / total : 0;
  const sizeMismatch = a.width !== b.width || a.height !== b.height;
  return {
    changed,
    total,
    ratio,
    pass: !sizeMismatch && ratio <= threshold,
    sizeMismatch,
    image: { width, height, data },
  };
}
