/* B26: speed with pitch kept (a 440 Hz tone at speed 1.25 stays at 440 with the switch on,
   rises to 550 with it off) and quick skip lengths (the face's arrow jumps by the setting). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, closeApp } from './helpers.mjs';

const SR = 44100;
/** 16-bit stereo WAV of a sine. @param {number} hz @param {number} sec */
function sineWav(hz, sec) {
  const n = SR * sec;
  const b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); // prettier-ignore
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24); // prettier-ignore
  b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40); // prettier-ignore
  for (let i = 0; i < n; i++) {
    const v = Math.round(0.4 * 32767 * Math.sin((2 * Math.PI * hz * i) / SR));
    b.writeInt16LE(v, 44 + i * 4);
    b.writeInt16LE(v, 46 + i * 4);
  }
  return b;
}
const dir = mkdtempSync(join(tmpdir(), 'stack-playback-e2e-'));
const song = join(dir, 'Tone A.wav');
writeFileSync(song, sineWav(440, 40));
const TRACK = { id: 'pb-1', path: song, title: 'Tone A', artist: 'Generated', album: 'Tones', duration: 40, codec: 'wav', sampleRate: SR, bitDepth: 16 };

/** @param {import('playwright').Page} page @param {string} expr @param {any} [arg] */
const run = (page, expr, arg) => page.evaluate(/** @type {any} */ (new Function('a', `const h = window.__stack, e = h.engine; return (${expr});`)), arg);

/** The tone heard now, in Hz (strongest DFT bin, 2 Hz steps, 300-700 Hz). */
const heardHz = (/** @type {import('playwright').Page} */ page) =>
  page.evaluate(async () => {
    const h = /** @type {any} */ (window).__stack;
    await h.tap.start({ seconds: 0.5 });
    await new Promise((r) => setTimeout(r, 600));
    const rec = await h.tap.stop();
    const x = rec.channels[0].subarray(rec.channels[0].length - 8192);
    const sr = rec.sampleRate;
    let best = 0, bestP = -1; // prettier-ignore
    for (let f = 300; f <= 700; f += 2) {
      let re = 0, im = 0; // prettier-ignore
      for (let n = 0; n < x.length; n++) {
        re += x[n] * Math.cos((2 * Math.PI * f * n) / sr);
        im -= x[n] * Math.sin((2 * Math.PI * f * n) / sr);
      }
      if (re * re + im * im > bestP) (bestP = re * re + im * im), (best = f);
    }
    return best;
  });

test('speed keeps pitch; quick skip follows the setting', async () => {
  const { app, page, consoleErrors } = await launch();
  try {
    await run(page, 'h.layout');
    await run(page, 'e.queue.set([a], 0)', TRACK);
    await run(page, 'e.play()');
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.engine.clock() > 0.5, null, { timeout: 15000 });
    assert.ok(Math.abs((await heardHz(page)) - 440) <= 4, 'speed 1');

    await run(page, 'e.setParam("chain", "speed", 1.25)');
    await new Promise((r) => setTimeout(r, 300));
    const moved = await heardHz(page);
    assert.ok(Math.abs(moved - 550) <= 6, `speed 1.25, pitch moves: ${moved}`);

    await run(page, 'h.run("playback.keep-pitch")');
    assert.equal((await run(page, 'h.playback()')).keepPitch, true);
    await new Promise((r) => setTimeout(r, 300));
    const kept = await heardHz(page);
    assert.ok(Math.abs(kept - 440) <= 6, `speed 1.25, pitch kept: ${kept}`);
    const st = await run(page, 'e.stages().find((s) => s.id === "speed").detail');
    assert.match(st, /pitch kept/);

    /* quick skip: 5 -> 10 s, and the right arrow's command jumps 10 */
    await run(page, 'e.setParam("chain", "speed", 1)');
    await run(page, 'h.run("playback.skip-short")');
    assert.equal((await run(page, 'h.playback()')).short, 10);
    await run(page, 'e.seek(5)');
    await new Promise((r) => setTimeout(r, 300));
    const before = await run(page, 'e.clock()');
    await run(page, 'h.run("player.seek-forward")');
    await page.waitForFunction((b) => /** @type {any} */ (window).__stack.engine.clock() > b + 8, before, { timeout: 5000 });
    const after = await run(page, 'e.clock()');
    assert.ok(after - before >= 9 && after - before < 12, `jumped ${after - before}`);
    assert.deepEqual(consoleErrors, []);
  } finally {
    await closeApp(app);
  }
});
