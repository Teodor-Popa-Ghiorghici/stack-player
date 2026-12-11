#!/usr/bin/env node
/* B19 (G6): the face under a layout against reference shots. Wears the layout (default
   hifi-rack), shoots the face canvas at 480 x 386 CSS pixels at 1x and 2x as face-compare.mjs
   does, and counts the pixels that differ from each reference PNG given for that scale.
   Usage: node tools/observe/face-parity.mjs [--layout hifi-rack] [--out dir] 1x=<png> 2x=<png> ...
   (several references per scale are fine: e.g. the B02 gift shots and a shot of main). */
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join, basename } from 'node:path';
import { chromium } from 'playwright';
import { launch, closeApp, ROOT } from '../../tests/e2e/helpers.mjs';

const argv = process.argv.slice(2);
const opt = (/** @type {string} */ k, /** @type {string} */ d) => { const i = argv.indexOf(k); return i >= 0 ? argv.splice(i, 2)[1] : d; };
const layout = opt('--layout', 'hifi-rack');
const OUT = opt('--out', join(ROOT, 'artifacts', 'face-parity'));
const refs = argv.map((a) => /^(\d)x=(.+)$/.exec(a)).filter(Boolean).map((m) => ({ scale: Number(m?.[1]), file: String(m?.[2]) }));
const SIZE = 'canvas.hificv { width: 480px !important; height: 386px !important; margin: 0 !important; }';

/** @param {number} scale */
async function shoot(scale) {
  const { app, page } = await launch({ args: [`--force-device-scale-factor=${scale}`], env: { STACK_AUDIO_SINK: 'none' } });
  try {
    await page.evaluate(() => /** @type {any} */ (window).__stack.layout);
    await page.evaluate((id) => /** @type {any} */ (window).__stack.run('layout.preset', id), layout);
    await page.addStyleTag({ content: SIZE });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1500);
    return await page.locator('canvas.hificv').screenshot();
  } finally {
    await closeApp(app);
  }
}

/** Pixels whose RGB moved by more than 48 in total (face-compare's measure). @param {Buffer} a @param {Buffer} b */
async function diff(a, b) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    return await page.evaluate(async ([ua, ub]) => {
      const img = async (/** @type {string} */ u) => { const i = new Image(); i.src = u; await i.decode(); return i; };
      const [A, B] = [await img(ua), await img(ub)];
      if (A.width !== B.width || A.height !== B.height) return { differing: -1, pixels: A.width * A.height };
      const px = (/** @type {HTMLImageElement} */ I) => { const c = document.createElement('canvas'); c.width = I.width; c.height = I.height; const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')); g.drawImage(I, 0, 0); return g.getImageData(0, 0, I.width, I.height).data; };
      const pa = px(A), pb = px(B);
      let n = 0;
      for (let i = 0; i < pa.length; i += 4) if (Math.abs(pa[i] - pb[i]) + Math.abs(pa[i + 1] - pb[i + 1]) + Math.abs(pa[i + 2] - pb[i + 2]) > 48) n++;
      return { differing: n, pixels: A.width * A.height };
    }, [`data:image/png;base64,${a.toString('base64')}`, `data:image/png;base64,${b.toString('base64')}`]);
  } finally {
    await browser.close();
  }
}

await mkdir(OUT, { recursive: true });
const summary = /** @type {Record<string, unknown>} */ ({ layout });
for (const scale of [1, 2]) {
  const ours = await shoot(scale);
  await writeFile(join(OUT, `${layout}-${scale}x.png`), ours);
  for (const r of refs.filter((x) => x.scale === scale)) {
    const d = await diff(ours, await readFile(r.file));
    summary[`${scale}x vs ${basename(r.file)}`] = { ...d, share: +(d.differing / d.pixels).toFixed(5) };
  }
}
await writeFile(join(OUT, 'summary.json'), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
