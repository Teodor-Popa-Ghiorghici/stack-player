#!/usr/bin/env node
/* B02: the rack face beside the gift's, at 1x and 2x. The gift's Stack (apps/hifi of the
   Holytron repo, a read-only checkout given as GIFT_DIR) is mounted alone in plain Chromium
   with its kernel imports stubbed by the same names this app dropped them under; ours runs
   in Electron. Both faces are shot idle with an empty shelf at 480 x 386 CSS pixels, and
   artifacts/face/ gets each shot, a side-by-side with the differing pixels in red, and a
   JSON summary of how many differ.  Usage: GIFT_DIR=../Stefan-A-Davis node tools/observe/face-compare.mjs */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join, extname, resolve } from 'node:path';
import { chromium } from 'playwright';
import { launch, ROOT } from '../../tests/e2e/helpers.mjs';

const GIFT = resolve(process.env.GIFT_DIR || join(ROOT, '..', 'gift'));
const OUT = join(ROOT, 'artifacts', 'face');
/* plain Chromium: Playwright's own, or STACK_CHROMIUM=<path to a chromium binary> */
const BROWSER = process.env.STACK_CHROMIUM ? { executablePath: process.env.STACK_CHROMIUM } : {};
const SIZE =
  'canvas.hificv { width: 480px !important; height: 386px !important; margin: 0 !important; }';

/* the kernel and game modules the gift's Stack imports, as the least that lets it mount */
const STUBS = {
  '/apps/buffs_scope.js': 'export const buffs = () => ({ has: () => false });',
  '/kernel/wm.js': 'export const createWindow = () => {}; export const raise = () => {};',
  '/kernel/snd.js': 'export const Snd = { ctx: new AudioContext(), wake() {}, tick() {} };',
  '/kernel/cos.js': 'export const Cos = {};',
  '/kernel/vfs.js': 'export const fs = {};',
  '/kernel/vault.js':
    'export const Vault = { get: async () => null, put: async () => null, del() {}, keys: async () => [] };',
  '/apps/lifecycle.js':
    'export const scopedListeners = () => ({ on(t, y, f, o) { t.addEventListener(y, f, o); } }); export const whenGone = () => {};',
  '/kernel/studio.js': 'export const Studio = {};',
  '/kernel/style_track.js':
    'export const loadTrack = async () => null; export const unlocked = () => false;',
  '/apps/hifi/library.js': 'export const stackFolders = () => [];',
  '/apps/trophy_scope.js': 'export const trophies = () => new Proxy({}, { get: () => () => {} });',
};
const PAGE = `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="/kernel/fonts.css"><style>body{margin:0;background:#000}${SIZE}</style></head>
<body><div id="root"></div><script>window.CRT = { on: true };</script><script type="module">
import hifi from './apps/hifi/index.js';
hifi.mount(document.getElementById('root'), {});
window.ready = true;
</script></body></html>`;
const MIME = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.html': 'text/html',
};

function serveGift() {
  return new Promise((ok) => {
    const srv = createServer(async (req, res) => {
      const p = decodeURIComponent((req.url || '/').split('?')[0]);
      if (p === '/') return res.end(PAGE);
      if (p in STUBS) {
        res.setHeader('Content-Type', 'text/javascript');
        return res.end(STUBS[/** @type {keyof typeof STUBS} */ (p)]);
      }
      try {
        const body = await readFile(join(GIFT, p));
        res.setHeader(
          'Content-Type',
          MIME[/** @type {keyof typeof MIME} */ (extname(p))] || 'application/octet-stream',
        );
        res.end(body);
      } catch {
        res.statusCode = 404;
        res.end();
      }
    });
    srv.listen(0, '127.0.0.1', () => ok(srv));
  });
}

/** @param {number} scale @returns {Promise<Buffer>} */
async function shootGift(scale) {
  const srv = /** @type {import('node:http').Server} */ (await serveGift());
  const port = /** @type {import('node:net').AddressInfo} */ (srv.address()).port;
  const browser = await chromium.launch(BROWSER);
  try {
    const page = await browser.newPage({
      viewport: { width: 900, height: 700 },
      deviceScaleFactor: scale,
    });
    const errs = /** @type {string[]} */ ([]);
    page.on('pageerror', (e) => errs.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errs.push(m.text());
    });
    page.on('response', (r) => {
      if (r.status() >= 400) errs.push(`${r.status()} ${r.url()}`);
    });
    await page.goto(`http://127.0.0.1:${port}/`);
    await page
      .waitForFunction(() => /** @type {any} */ (window).ready, null, { timeout: 15000 })
      .catch((e) => {
        console.log(errs);
        throw e;
      });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1500);
    if (errs.length) console.log('gift page errors:', errs);
    return await page.locator('canvas.hificv').screenshot();
  } finally {
    await browser.close();
    srv.close();
  }
}

/** @param {number} scale @returns {Promise<Buffer>} */
async function shootOurs(scale) {
  const { app, page } = await launch({ args: [`--force-device-scale-factor=${scale}`] });
  try {
    await page.addStyleTag({ content: SIZE });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1500);
    return await page.locator('canvas.hificv').screenshot();
  } finally {
    await app.close();
  }
}

/** Side by side plus a diff panel, worked out in a browser canvas. @param {Buffer} a @param {Buffer} b */
async function compose(a, b) {
  const browser = await chromium.launch(BROWSER);
  try {
    const page = await browser.newPage();
    return await page.evaluate(
      async ([ua, ub]) => {
        const img = async (/** @type {string} */ u) => {
          const i = new Image();
          i.src = u;
          await i.decode();
          return i;
        };
        const [A, B] = [await img(ua), await img(ub)];
        const w = A.width,
          h = A.height,
          c = document.createElement('canvas');
        c.width = w * 3 + 16;
        c.height = h;
        const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
        g.drawImage(A, 0, 0);
        g.drawImage(B, w + 8, 0);
        const pa = (() => {
          g.drawImage(A, 0, 0);
          return g.getImageData(0, 0, w, h);
        })();
        const pb = g.getImageData(w + 8, 0, w, h);
        const d = g.createImageData(w, h);
        let diff = 0;
        for (let i = 0; i < pa.data.length; i += 4) {
          const dd =
            Math.abs(pa.data[i] - pb.data[i]) +
            Math.abs(pa.data[i + 1] - pb.data[i + 1]) +
            Math.abs(pa.data[i + 2] - pb.data[i + 2]);
          const v = (pa.data[i] + pa.data[i + 1] + pa.data[i + 2]) / 9;
          if (dd > 48) {
            diff++;
            d.data.set([255, 40, 40, 255], i);
          } else d.data.set([v, v, v, 255], i);
        }
        g.putImageData(d, w * 2 + 16, 0);
        return { png: c.toDataURL('image/png'), diff, total: w * h };
      },
      [
        `data:image/png;base64,${a.toString('base64')}`,
        `data:image/png;base64,${b.toString('base64')}`,
      ],
    );
  } finally {
    await browser.close();
  }
}

await mkdir(OUT, { recursive: true });
const summary = /** @type {Record<string, unknown>} */ ({});
for (const scale of [1, 2]) {
  const gift = await shootGift(scale);
  const ours = await shootOurs(scale);
  await writeFile(join(OUT, `gift-${scale}x.png`), gift);
  await writeFile(join(OUT, `face-${scale}x.png`), ours);
  const r = await compose(gift, ours);
  await writeFile(join(OUT, `compare-${scale}x.png`), Buffer.from(r.png.split(',')[1], 'base64'));
  summary[`${scale}x`] = {
    differing: r.diff,
    pixels: r.total,
    share: +(r.diff / r.total).toFixed(5),
  };
}
await writeFile(join(OUT, 'summary.json'), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary));
