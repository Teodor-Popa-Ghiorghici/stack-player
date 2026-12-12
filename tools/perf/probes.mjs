/* One function per budget. Each returns {value, note}; value null means "cannot be
   measured yet" (the area it needs has not landed), never an invented number. */
import { readFileSync } from 'node:fs';
import { pickCommand } from '../observe/lib/scenario.mjs';
import { commandIds } from '../observe/lib/steps.mjs';
import { firstSoundMs, longestGapMs, wavChannel0 } from './lib/budgets.mjs';
import { treeMemoryMb } from './lib/procs.mjs';

export const PLAY = ['player.play', 'transport.play', 'engine.play', 'player.toggle'];
export const NEXT = ['player.next', 'transport.next', 'engine.next'];
export const PAUSE = ['player.pause', 'transport.pause', 'engine.pause'];

/** @typedef {import('playwright').Page} Page @typedef {import('playwright').ElectronApplication} App */
/** @typedef {import('./lib/budgets.mjs').Probe} Probe */

/** @param {Page} page @param {string} id @param {unknown} [args] */
const run = (page, id, args) =>
  page.evaluate(([c, a]) => /** @type {any} */ (window).__stack.run(c, a), [id, args]);

/** @param {Page} page */
async function tapWorks(page) {
  return page.evaluate(async () => {
    const h = /** @type {any} */ (window).__stack;
    try {
      await h.tap.start({ seconds: 0.05 });
      await h.tap.stop();
      return true;
    } catch {
      return false;
    }
  });
}

/** Records the output while `act` runs. Accepts either tap.stop() shape (channels or WAV path). @param {Page} page @param {() => Promise<void>} act */
async function record(page, act) {
  await page.evaluate(() => /** @type {any} */ (window).__stack.tap.start({ seconds: 5 }));
  await act();
  const r = await page.evaluate(async () => {
    const out = await /** @type {any} */ (window).__stack.tap.stop();
    if (typeof out === 'string') return { path: out };
    return { sampleRate: out.sampleRate, samples: Array.from(out.channels[0] || []) };
  });
  if ('path' in r) return wavChannel0(readFileSync(/** @type {string} */ (r.path)));
  return {
    sampleRate: /** @type {number} */ (r.sampleRate),
    samples: /** @type {number[]} */ (r.samples),
  };
}

/**
 * B09: the engine reports play or seek to its first sample out, plus the device's output
 * latency ('audible' events). Ten warm tries each (paused long enough for the context to
 * sleep, so a resume is included); p95 is reported.
 * @param {Page} page @param {'play' | 'seek'} what @returns {Promise<Probe | null>}
 */
export async function engineLatency(page, what) {
  const r = await page.evaluate(async (what) => {
    const e = /** @type {any} */ (window).__stack.engine;
    const wait = (/** @type {number} */ ms) => new Promise((res) => setTimeout(res, ms));
    /* files given with --library arrive through the shell just after ready */
    for (let i = 0; i < 30 && e && !e.current(); i++) await wait(100);
    if (!e || !e.current()) return null;
    const heard = () =>
      new Promise((res) => {
        const off = e.events.on('audible', (/** @type {any} */ x) => {
          off();
          res(x.ms);
        });
        setTimeout(() => (off(), res(null)), 2000);
      });
    /** @type {number[]} */
    const ms = [];
    for (let i = 0; i < 10; i++) {
      if (what === 'play') {
        e.pause();
        await wait(700);
        const h = heard();
        await e.play();
        const v = await h;
        if (v !== null) ms.push(v);
      } else {
        if (e.state() !== 'playing') await e.play();
        await wait(300);
        const h = heard();
        e.seek(1 + ((i * 1.7) % 6));
        const v = await h;
        if (v !== null) ms.push(v);
      }
    }
    return ms;
  }, what);
  if (!r || !r.length) return null;
  const s = [...r].sort((a, b) => a - b);
  const p95 = s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)];
  return { value: p95, note: `p95 of ${s.length} (median ${s[Math.floor(s.length / 2)].toFixed(0)} ms), incl. output latency` };
}

/** @param {Page} page @returns {Promise<Probe>} */
export async function playToAudio(page) {
  const fromEngine = await engineLatency(page, 'play');
  if (fromEngine) return fromEngine;
  const play = pickCommand(PLAY, await commandIds(page));
  if (!play) return { value: null, note: 'no play command yet (B02/B09)' };
  if (!(await tapWorks(page)))
    return { value: null, note: 'output tap not in the engine yet (B04 follow-up, B09)' };
  const rec = await record(page, async () => {
    await run(page, play);
    await page.waitForTimeout(800);
  });
  const ms = firstSoundMs(rec.samples, rec.sampleRate);
  return ms === null
    ? { value: null, note: 'no sound within 0.8 s (library loaded?)' }
    : { value: ms };
}

/** @param {Page} page @returns {Promise<Probe>} */
export async function nextGap(page) {
  const ids = await commandIds(page);
  const play = pickCommand(PLAY, ids);
  const next = pickCommand(NEXT, ids);
  if (!play || !next) return { value: null, note: 'no play/next commands yet (B02/B09)' };
  if (!(await tapWorks(page)))
    return { value: null, note: 'output tap not in the engine yet (B04 follow-up, B09)' };
  const rec = await record(page, async () => {
    await run(page, play);
    await page.waitForTimeout(500);
    await run(page, next);
    await page.waitForTimeout(800);
  });
  const ms = longestGapMs(rec.samples, rec.sampleRate);
  return ms === null ? { value: null, note: 'no sound recorded (library loaded?)' } : { value: ms };
}

/** @param {Page} page @returns {Promise<Probe>} */
export async function seekToAudio(page) {
  return (await engineLatency(page, 'seek')) || { value: null, note: 'nothing loaded to seek in (run with --library)' };
}

/**
 * Process creation to the app being usable (the renderer's stack:ready), so the harness's
 * own launch time (Playwright attaching) is not counted. @param {Page} page @param {App} app @returns {Promise<Probe>}
 */
export async function coldStart(page, app) {
  const created = await app.evaluate(() => process.getCreationTime());
  const m = await page.evaluate(() => ({
    origin: performance.timeOrigin,
    ready: /** @type {any} */ (window).__stack.perf().marks['stack:ready'] || 0,
  }));
  if (!created || !m.ready) return { value: null, note: 'no creation time or ready mark' };
  return { value: m.origin + m.ready - created, note: 'process creation to stack:ready' };
}

/**
 * Private memory of the whole process tree after 3 s of playback, in MB (lib/procs.mjs).
 * @param {Page} page @param {App} app @returns {Promise<Probe>}
 */
export async function memory(page, app) {
  const play = pickCommand(PLAY, await commandIds(page));
  if (!play) return { value: null, note: 'no play command' };
  await run(page, play);
  await page.waitForTimeout(3000);
  const pid = /** @type {number} */ (app.process().pid);
  const m = treeMemoryMb(pid);
  return { value: m.mb, note: `${m.processes} processes, ${process.platform === 'win32' ? 'private bytes' : 'PSS'}, playing` };
}
