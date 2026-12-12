/* B02: the rack face plays through the engine contract. A fixture folder is opened from the
   fake library, the face's own buttons play, skip and go back, 1-9 change the EQ, and a real
   file dropped in the tray is decoded and heard by the meters. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, readLog } from './helpers.mjs';
import { makeFakeLibraryData } from '../../tools/fixtures/library-fake.mjs';

/** @param {import('playwright').Page} page */
const state = (page) => page.evaluate(() => /** @type {any} */ (window).__stack.state());
/** @param {import('playwright').Page} page @param {string} id @param {unknown} [args] */
const run = (page, id, args) =>
  page.evaluate(([i, a]) => /** @type {any} */ (window).__stack.run(i, a), [id, args]);
/** Clicks a point of the face's 480 x 386 room. @param {import('playwright').Page} page @param {number} x @param {number} y */
async function press(page, x, y) {
  const b = await page.locator('canvas.hificv').boundingBox();
  if (!b) throw new Error('no face');
  await page.mouse.click(b.x + (x * b.width) / 480, b.y + (y * b.height) / 386);
}
/** Waits until fn(state) holds. @param {import('playwright').Page} page @param {(s: any) => boolean} fn */
async function until(page, fn, ms = 5000) {
  const t0 = Date.now();
  for (;;) {
    const s = await state(page);
    if (fn(s)) return s;
    if (Date.now() - t0 > ms) throw new Error(`timed out; last state ${JSON.stringify({ engine: s.engine, pos: s.pos, ...s.face })}`);
    await page.waitForTimeout(50);
  }
}
/** A 4 s 440 Hz stereo WAV, so the decode path is tested without a fixture on disk. @param {string} file */
function wav(file) {
  const rate = 44100,
    n = rate * 4,
    b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 4, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(2, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 4, 28);
  b.writeUInt16LE(4, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    const v = Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 12000);
    b.writeInt16LE(v, 44 + i * 4);
    b.writeInt16LE(v, 46 + i * 4);
  }
  writeFileSync(file, b);
}

test('a fixture folder plays from the face: play, clock, next, previous, EQ presets', async () => {
  const { app, page, consoleErrors, logFile } = await launch();
  try {
    const data = makeFakeLibraryData(120);
    assert.equal(await run(page, 'legacy.load-fake-library', data), 120);
    const first = data.tracks[0];
    const folder = first.path.split('/').slice(-2, -1)[0].toUpperCase();
    await run(page, 'face.open-folder', folder);
    await until(page, (s) => s.face.folder === folder);
    /* the face's click targets are laid out when it draws: a press before the next frame
       lands on the shelf's old rows (the CI flake on main, B10). Let it draw first. */
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.waitForTimeout(300);
    /* the first row under BACK TO SHELF, clicked on the face itself */
    await press(page, 400, 44 + 11 + 5);
    let s = await until(page, (x) => x.engine === 'playing');
    assert.equal(s.face.current, first.id);
    const inFolder = data.tracks.filter((t) =>
      t.path.startsWith(first.path.replace(/[^/]+$/, '')),
    ).length;
    assert.equal(s.face.queue, inFolder, 'the queue is the folder');
    const p0 = s.pos;
    await page.waitForTimeout(1200);
    s = await state(page);
    assert.ok(s.pos > p0 + 0.8, `the clock advances (${p0} -> ${s.pos})`);

    await press(page, 245, 90); /* >>| */
    s = await until(page, (x) => x.face.current === data.tracks[1].id);
    await press(page, 143, 90); /* |<< within 3 s of the start goes back a disc */
    s = await until(page, (x) => x.face.current === first.id);
    await press(page, 179, 90); /* the play button pauses */
    await until(page, (x) => x.engine === 'paused');
    await press(page, 179, 90);
    await until(page, (x) => x.engine === 'playing');
    /* skips that land while a track still loads keep playing; the toggle then pauses (main's
       CI flake after B09: >>| then |<< during the load dropped the play) */
    await page.evaluate(() => {
      const h = /** @type {any} */ (window).__stack;
      void h.run('player.next');
      void h.run('player.prev');
    });
    await until(page, (x) => x.engine === 'playing' && x.face.current === first.id);
    await page.evaluate(() => {
      const h = /** @type {any} */ (window).__stack;
      void h.run('player.next');
      void h.run('player.toggle');
    });
    await until(page, (x) => x.engine === 'paused');

    await page.locator('canvas.hificv').focus();
    for (const [key, want] of /** @type {[string, number[]][]} */ ([
      ['Digit3', [7, 5, 1, -2, -1.5, 1, 3, 5]],
      ['Digit1', [0, 0, 0, 0, 0, 0, 0, 0]],
      ['Numpad9', [2, 1, 0, 0, 1, 2, 3, 3]],
    ])) {
      await page.keyboard.press(key);
      s = await until(page, (x) => x.face.eq.join() === want.join());
      assert.equal(s.face.eqOn, true);
    }
    await page.waitForTimeout(200);
    assert.deepEqual(consoleErrors, []);
    assert.deepEqual(
      readLog(logFile).filter((l) => l.lvl === 'error'),
      [],
    );
  } finally {
    await app.close();
  }
});

test('a real file loaded into the tray is decoded and heard by the meters', async () => {
  const { app, page, profile, consoleErrors } = await launch();
  try {
    const file = join(profile, 'tone.wav');
    wav(file);
    await page.locator('.hifipane input[type=file]').setInputFiles(file);
    let s = await until(page, (x) => x.engine === 'playing' && x.face.discs === 1);
    await page.waitForTimeout(800);
    s = await state(page);
    assert.ok(s.pos > 0.4, `the clock advances on the decoded file (${s.pos})`);
    const level = await page.evaluate(() => {
      const an = /** @type {any} */ (window).__stack.debugAnalyser();
      const buf = new Float32Array(an.fftSize);
      an.getFloatTimeDomainData(buf);
      return Math.max(...buf.map(Math.abs));
    });
    assert.ok(level > 0.05, `the master carries the tone (${level})`);
    assert.deepEqual(consoleErrors, []);
  } finally {
    await app.close();
  }
});
