/* The listen harness's side of the app: launch it in test mode (reusing the e2e launcher)
   and move audio between Node and the page as base64 float32. */
import { launch } from '../../tests/e2e/helpers.mjs';

export { launch };

/** @param {Float32Array} a */
export const f32ToB64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
/** @param {string} s */
export const b64ToF32 = (s) => {
  const b = Buffer.from(s, 'base64');
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4).slice();
};

/**
 * Records `seconds` of the tap in the running app.
 * @param {import('playwright').Page} page @param {number} seconds
 * @returns {Promise<{sampleRate: number, channels: Float32Array[]}>}
 */
export async function recordTap(page, seconds) {
  const r = await page.evaluate(async (s) => {
    const hook = /** @type {any} */ (window).__stack;
    await hook.tap.start({ seconds: s });
    const rec = await hook.tap.stop();
    const enc = (/** @type {Float32Array} */ a) => {
      const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
      let bin = '';
      for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode(...u.subarray(i, i + 0x8000));
      return btoa(bin);
    };
    return { sampleRate: rec.sampleRate, channels: rec.channels.map(enc) };
  }, seconds);
  return { sampleRate: r.sampleRate, channels: r.channels.map(b64ToF32) };
}
