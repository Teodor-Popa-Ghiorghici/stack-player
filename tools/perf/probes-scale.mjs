/* The 20,000-track budgets: import, search keystroke, library scroll (B23). The scan and the
   draws go through the app's own commands, as the B05 and B10 specs do. */
import { frameStats } from './lib/budgets.mjs';

/** @typedef {import('playwright').Page} Page @typedef {import('./lib/budgets.mjs').Probe} Probe */

/**
 * Adds the folder and waits until every track is in the library and on the face's shelf.
 * @param {Page} page @param {string} folder @param {number} n @returns {Promise<Probe>}
 */
export async function importTime(page, folder, n) {
  const t0 = Date.now();
  await page.evaluate(([c, a]) => /** @type {any} */ (window).__stack.run(c, a), ['library.add-folder', folder]);
  await page.evaluate(() => /** @type {any} */ (window).stack.library.call('scan'));
  await page.waitForFunction((n) => /** @type {any} */ (window).__stack.state().face.discs === n, n, { timeout: 180000 });
  const s = (Date.now() - t0) / 1000;
  return { value: (s / n) * 1000, note: `${n} files in ${s.toFixed(1)} s (${Math.round(n / s)} files/s), the app usable meanwhile (B05 spec)` };
}

/** Keystroke to results drawn, p95 of the best of three rounds after a warm-up. @param {Page} page @returns {Promise<Probe>} */
export async function search(page) {
  await page.waitForTimeout(3000);
  const r = await page.evaluate(async () => {
    const L = /** @type {any} */ (document.querySelector('.lb')).stackLibrary;
    const words = ['n', 'ni', 'nig', 'nigh', 'night', 'night ', 'night c', 'night ca', 'night caf', 'night café', 'r', 'rí', 'río', 'río 1', 'río 12', 's', 'さ', 'サク', 'サクラ', 'サクラ 1'];
    const round = async () => {
      const ms = [];
      for (let k = 0; k < 3; k++)
        for (const w of words) {
          const t0 = performance.now();
          await /** @type {any} */ (window).__stack.run('library.search', w);
          L.view.drawNow();
          void document.body.offsetHeight;
          ms.push(performance.now() - t0);
        }
      return [...ms].sort((a, b) => a - b)[Math.floor(ms.length * 0.95)];
    };
    await round();
    const rounds = [await round(), await round(), await round()];
    return { best: Math.min(...rounds), rounds, total: L.view.total() };
  });
  await page.evaluate(() => /** @type {any} */ (window).__stack.run('library.search', ''));
  return { value: r.best, note: `best of 3 rounds (${r.rounds.map((x) => x.toFixed(1)).join(', ')} ms), keystroke to rows drawn` };
}

/** Scrolls the whole track list one screen-ish step per frame. @param {Page} page @returns {Promise<Probe>} */
export async function scrollFps(page) {
  await page.evaluate(() => /** @type {any} */ (window).__stack.run('library.show', 'tracks'));
  await page.waitForTimeout(800);
  const r = await page.evaluate(async () => {
    const L = /** @type {any} */ (document.querySelector('.lb')).stackLibrary;
    const sc = L.view.scroller;
    const frames = 600;
    const step = Math.ceil((sc.scrollHeight - sc.clientHeight) / frames);
    const gaps = [];
    const work = [];
    let last = performance.now();
    for (let f = 0; f < frames; f++) {
      await new Promise((res) => requestAnimationFrame(res));
      const t0 = performance.now();
      gaps.push(t0 - last);
      last = t0;
      sc.scrollTop += step;
      L.view.drawNow();
      void sc.getBoundingClientRect().height;
      work.push(performance.now() - t0);
    }
    return { gaps, workP95: [...work].sort((a, b) => a - b)[Math.floor(work.length * 0.95)], end: sc.scrollTop };
  });
  const f = frameStats(r.gaps.slice(1));
  return f
    ? { value: f.fps, note: `p95 frame ${f.p95.toFixed(1)} ms, work p95 ${r.workP95.toFixed(1)} ms, end ${Math.round(r.end)}px` }
    : { value: null, note: 'no frames' };
}
