/* B13 lyrics panel: the lit line always equals the B06 picker at the clock it was drawn at,
   through seek, pause and 0.5x / 2x speed; no frames while paused; sources and offset save.
   LYRICS_SHOTS=<dir> also saves a screenshot of every state in a dark and a light theme. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, closeApp, readLog } from './helpers.mjs';
import { parseLrc, pickLine } from '../../src/shared/lyrics/index.js';

const SECONDS = 40;
/** A quiet 220 Hz tone, 16-bit mono WAV. */
function wav(seconds, rate = 22050) {
  const n = seconds * rate;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(2000 * Math.sin((2 * Math.PI * 220 * i) / rate)), 44 + i * 2);
  return b;
}
const st = (/** @type {number} */ s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(2).padStart(5, '0')}`;
/** Enhanced LRC (invented words): a line every 1.5 s, a 7 s instrumental gap, a translation, a duet, RTL. */
function enhanced() {
  const words = ['Paper lanterns over the harbour', 'Counting signals in the static', 'Every engine hums a quiet tide',
    'Ăstra, Kōri, nordlys: light', 'v2: Answer from the other shore', 'שלום לך ירח', 'Back to the lanterns again'];
  const out = ['[ti:Lanterns (lyrics e2e)]', '[ar:Cobalt Harbour]', `[length:${st(SECONDS)}]`];
  let t = 1;
  for (let round = 0; round < 3; round++) {
    for (const w of words) {
      const voice = w.startsWith('v2: ') ? 'v2: ' : '';
      const text = w.replace(/^v2: /, '');
      out.push(`[${st(t)}]${voice}${text.split(' ').map((x, i) => `<${st(t + i * 0.25)}>${x}`).join(' ')}`);
      if (round === 0 && w.startsWith('Every')) out.push('[tr:Fiecare motor fredonează un val liniștit]');
      t += 1.5;
    }
    if (round === 0) { out.push(`[${st(t)}]`); t += 7; }
  }
  return out.join('\n') + '\n';
}

const dir = mkdtempSync(join(tmpdir(), 'stack-lyrics-e2e-'));
const song = join(dir, 'Lanterns.wav');
writeFileSync(song, wav(SECONDS));
const LRC = enhanced();
writeFileSync(join(dir, 'Lanterns.lrc'), LRC);
const plainSong = join(dir, 'Plain.wav');
writeFileSync(plainSong, wav(10));
writeFileSync(join(dir, 'Plain.lrc'), 'first plain line\nsecond plain line\nthird plain line\n');
const bare = join(dir, 'Bare.wav');
writeFileSync(bare, wav(5));
const DOC = parseLrc(LRC);
const track = (/** @type {string} */ path, /** @type {number} */ duration) => ({ id: `lyr-${path}`, path, title: path.split(/[\\/]/).pop(), artist: 'Cobalt Harbour', album: '', duration });

/** @param {import('playwright').Page} page */
const hook = (page) => page.evaluate(() => /** @type {any} */ (window).__stack.lyrics());
/** @param {import('playwright').Page} page @param {string} expr @param {any} [arg] */
const run = (page, expr, arg) => page.evaluate(/** @type {any} */ (new Function('a', `const h = window.__stack, e = h.engine; return (${expr});`)), arg);

/** Waits up to 8 s for a file change (antivirus makes Windows writes slow); shows the app's lyrics log if it never comes.
 * @param {() => boolean} ok @param {string} what @param {string} logFile */
async function until(ok, what, logFile) {
  for (let k = 0; k < 80 && !ok(); k++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(ok(), `${what}; log: ${JSON.stringify(readLog(logFile).filter((l) => /lyrics/.test(JSON.stringify(l))).slice(-6))}`);
}

/** The lit line must equal the picker at the clock the frame used (skip moments next to a change). */
async function agree(page, label, samples = 12) {
  let checked = 0;
  for (let k = 0; k < samples; k++) {
    await page.waitForTimeout(170);
    const h = await hook(page);
    const p = pickLine(DOC, h.pos, h.offset, { length: SECONDS });
    const near = DOC.lines.some((l) => Math.abs(h.pos + h.offset - l.t) < 0.02);
    if (near) continue;
    assert.equal(h.lit, p.active ? p.index : -1, `${label}: lit line at ${h.pos.toFixed(3)} s`);
    assert.equal(h.gap, p.gap, `${label}: gap at ${h.pos.toFixed(3)} s`);
    checked++;
  }
  assert.ok(checked >= samples / 2, `${label}: enough samples away from line changes`);
}

test('lyrics panel follows the audio clock through seek, pause and speed', async () => {
  const { app, page, profile, logFile } = await launch();
  try {
    await page.evaluate(async () => void (await /** @type {any} */ (window).__stack.layout));
    await run(page, 'h.run("lyrics.show")');
    await page.waitForSelector('[data-panel="lyrics"] .lyr', { timeout: 10000 });
    await run(page, 'e.queue.set([a], 0)', track(song, SECONDS));
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.lyrics().state === 'synced', null, { timeout: 10000 });
    assert.equal((await hook(page)).source, 'sidecar');
    await run(page, 'e.play()');
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.engine.clock() > 1.2, null, { timeout: 10000 });
    await agree(page, 'playing');
    const h0 = await hook(page);
    assert.ok(h0.rendered > 0 && h0.rendered < 45, `only visible lines exist (${h0.rendered} of ${h0.lines})`);
    assert.ok(Math.abs(h0.pos - (await run(page, 'e.clock()'))) < 0.25, 'the panel draws at the current clock');

    await run(page, 'e.seek(14)');
    await agree(page, 'after seek into the gap');
    assert.ok((await hook(page)).gap, 'dots in the 7 s instrumental gap');
    await run(page, 'e.seek(24.3)');
    await agree(page, 'after seek');

    for (const speed of [0.5, 2]) {
      await run(page, 'e.setParam("amp", "speed", a)', speed);
      const c0 = await run(page, 'e.clock()');
      await agree(page, `speed ${speed}`);
      const c1 = await run(page, 'e.clock()');
      assert.ok(c1 > c0, `clock moves at ${speed}x`);
    }
    await run(page, 'e.setParam("amp", "speed", 1)');

    await run(page, 'e.pause()');
    await page.waitForTimeout(400);
    const p0 = await hook(page);
    await page.waitForTimeout(1200);
    const p1 = await hook(page);
    assert.equal(p1.frames, p0.frames, 'no animation frames while paused');
    const exp = pickLine(DOC, await run(page, 'e.clock()'), p1.offset, { length: SECONDS });
    assert.equal(p1.lit, exp.active ? exp.index : -1, 'paused: lit line matches the picker');

    /* click a line seeks there, even while paused */
    await page.locator('.lyr-line[data-i="3"]').click().catch(async () => run(page, 'h.run("lyrics.seek-line", 3)'));
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.lyrics().lit === 3, null, { timeout: 3000 });

    /* wheel pauses following; Back to now resumes it */
    await run(page, 'h.run("lyrics.scroll", 6)');
    assert.equal((await hook(page)).following, false);
    await page.locator('.lyr-now').waitFor({ state: 'visible', timeout: 2000 });
    /* Enter on the focused view plays from the cued line */
    await page.locator('.lyr-view').focus();
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(200);
    const cued = await page.evaluate(() => Number(/** @type {HTMLElement} */ (document.querySelector('.lyr-line.cue'))?.dataset.i ?? -1));
    assert.ok(cued > 3, `a line is cued while scrolled (${cued})`);
    await page.keyboard.press('Enter');
    await page.waitForFunction((i) => /** @type {any} */ (window).__stack.lyrics().lit === i, cued, { timeout: 3000 });
    await run(page, 'h.run("lyrics.scroll", 2)');
    await run(page, 'h.run("lyrics.back")');
    assert.equal((await hook(page)).following, true);
    await page.locator('.lyr-now').waitFor({ state: 'hidden', timeout: 2000 });

    /* offset: saved into the .lrc after the slider settles */
    const lrcNow = () => readFileSync(join(dir, 'Lanterns.lrc'), 'utf8');
    await run(page, 'h.run("lyrics.offset", 0.25)');
    await until(() => /^\[offset:\+250\]$/m.test(lrcNow()), 'offset saved into the .lrc', logFile);
    await run(page, 'h.run("lyrics.offset", 0)');
    await until(() => lrcNow() === LRC, 'offset 0 removes the tag again', logFile);

    /* reduced motion jumps */
    assert.ok(parseFloat(await page.evaluate(() => getComputedStyle(/** @type {Element} */ (document.querySelector('.lyr-strip'))).transitionDuration)) > 0.1, 'the strip glides');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    /* B22's reduced motion may leave a 0.01 ms transition (so transitionend still fires): a jump */
    await page.waitForFunction(() => parseFloat(getComputedStyle(/** @type {Element} */ (document.querySelector('.lyr-strip'))).transitionDuration) < 0.01, null, { timeout: 2000 });
    await page.emulateMedia({ reducedMotion: null });

    /* other states */
    await run(page, 'e.queue.set([a], 0)', track(plainSong, 10));
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.lyrics().state === 'unsynced', null, { timeout: 10000 });
    await run(page, 'e.queue.set([a], 0)', track(bare, 5));
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.lyrics().state === 'none', null, { timeout: 10000 });
    assert.match(await page.locator('.lyr-badge').innerText(), /\S/);
    if (process.env.LYRICS_SHOTS) await shots(page, process.env.LYRICS_SHOTS);
  } finally {
    await closeApp(app);
    void profile;
  }
});

/** Every state in a dark and a light theme (O1 evidence). @param {import('playwright').Page} page @param {string} out */
async function shots(page, out) {
  mkdirSync(out, { recursive: true });
  for (const theme of ['holytron-rack', 'paper-light']) {
    await run(page, 'h.run("theme.set", a)', theme);
    await page.waitForTimeout(300);
    const states = /** @type {const} */ ([['synced', song, SECONDS, 6.6], ['unsynced', plainSong, 10, 5], ['none', bare, 5, 0]]);
    for (const [state, path, len, at] of states) {
      await run(page, 'e.queue.set([a], 0)', track(path, len));
      await page.waitForFunction((s) => /** @type {any} */ (window).__stack.lyrics().state === s, state, { timeout: 10000 });
      await run(page, 'e.seek(a)', at);
      await page.waitForTimeout(700);
      await page.screenshot({ path: join(out, `${theme}-${state}.png`) });
    }
    await run(page, 'h.lyricsHold(3000)');
    await run(page, 'e.queue.set([a], 0)', track(song, SECONDS));
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(out, `${theme}-loading.png`) });
    await run(page, 'h.lyricsHold(0)');
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.lyrics().state === 'synced', null, { timeout: 10000 });
  }
}
