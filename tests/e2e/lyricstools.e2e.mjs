/* B15 lyrics tools: the AI workflow on a fixture album (a reply with a refusal and a
   timestamp past the end), tap-to-sync accuracy, and the G5 flow against a simulated
   user clock. LT_SHOTS=<dir> also saves screenshots of the review and the tap editor. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, closeApp } from './helpers.mjs';
import { album, aiReply } from './helpers/lyricstools.mjs';
import { parseLrcDetailed } from '../../src/shared/lyrics/index.js';

const SHOTS = process.env.LT_SHOTS;
/** @param {import('playwright').Page} page @param {string} expr @param {any} [arg] */
const run = (page, expr, arg) => page.evaluate(/** @type {any} */ (new Function('a', `const h = window.__stack, e = h.engine; return (${expr});`)), arg);
/** @param {import('playwright').Page} page */
const tools = (page) => page.evaluate(() => /** @type {any} */ (window).__stack.lyricsTools());
/** @param {import('playwright').Page} page @param {string} expr @param {number} [ms] */
const until = (page, expr, ms = 10000) => page.waitForFunction(/** @type {any} */ (new Function(`const h = window.__stack; return (${expr});`)), null, { timeout: ms });
/** @param {import('playwright').ElectronApplication} app @param {string} text */
const setClipboard = (app, text) => app.evaluate(({ clipboard }, t) => clipboard.writeText(t), text);
/** @param {import('playwright').ElectronApplication} app */
const getClipboard = (app) => app.evaluate(({ clipboard }) => clipboard.readText());

/** @param {import('playwright').Page} page */
async function prepare(page) {
  await page.evaluate(async () => void (await /** @type {any} */ (window).__stack.layout));
  await run(page, 'h.run("lyrics.show")');
  await page.waitForSelector('[data-panel="lyrics"] .lyr', { timeout: 10000 });
}

test('AI workflow: review shows the right statuses, Save writes valid .lrc files, the panel shows them', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'stack-lt-ai-'));
  const SECONDS = 20;
  const songs = album(dir, 5, SECONDS);
  const { app, page, consoleErrors } = await launch();
  try {
    await prepare(page);
    const opened = await run(page, 'h.run("lyricstools.ai", {tracks: a})', songs);
    assert.deepEqual(opened, { songs: 5, batches: 1 });
    await page.locator('.lt-ai').waitFor();

    await page.locator('.lt-dialog').getByRole('button', { name: 'Copy prompt', exact: true }).click();
    await page.locator('.lt-note.ok').waitFor();
    const prompt = await getClipboard(app);
    assert.match(prompt, /^LYRICPACK v1$/m);
    assert.match(prompt, /S0005 \| Cobalt Harbour \| Night Ferry \| Fixture Album \| 5 \| 00:20\.00/);
    assert.ok(!prompt.includes(dir), 'no file path reaches the AI');

    /* the reply: synced, late timestamp, unsynced, instrumental, refused (left out) */
    await setClipboard(app, aiReply(['synced', 'late', 'unsynced', 'instrumental', 'refuse'], SECONDS));
    await page.locator('.lt-dialog').getByRole('button', { name: 'Paste reply', exact: true }).click();
    await page.locator('.lt-song').nth(4).waitFor();
    const h = await tools(page);
    assert.deepEqual(h.rows.map((/** @type {any} */ r) => r.category), ['synced', 'problems', 'unsynced', 'instrumental', 'notfound']);
    assert.deepEqual(h.rows.map((/** @type {any} */ r) => r.save), [true, false, true, false, false]);
    assert.deepEqual(h.rows[1].problems, ['lyricstools:problem.late']);
    assert.deepEqual(h.rows[4].problems, ['lyricstools:problem.missing']);
    assert.equal(await page.locator('.lt-song.cat-problems .lt-problems li').innerText(), '1 timestamp is past the end of the song.');
    /* pasted text is shown as text, never as markup */
    assert.equal(await page.locator('.lt-dialog script, .lt-dialog a, .lt-dialog img').count(), 0);

    /* preview the first song: it plays and the strip follows the clock */
    await page.locator('.lt-song[data-id="S0001"]').getByRole('button', { name: 'Preview' }).click();
    await until(page, 'h.engine.clock() > 2.6 && h.lyricsTools().preview >= 1');
    await run(page, 'h.run("lyricstools.offset", {id: "S0001", s: 0.25})');
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'ai-review.png') });

    await page.locator('.lt-save').click();
    await until(page, 'h.lyricsTools().written.length === 2');
    const lrc1 = join(dir, '01 Paper Lanterns.lrc');
    const lrc3 = join(dir, '03 Quiet Tide.lrc');
    for (const f of [lrc1, lrc3]) {
      assert.ok(existsSync(f), `${f} written`);
      const p = parseLrcDetailed(readFileSync(f, 'utf8'));
      assert.deepEqual(p.problems, [], `${f} is valid LRC`);
    }
    const d1 = parseLrcDetailed(readFileSync(lrc1, 'utf8')).doc;
    assert.equal(d1.kind, 'synced');
    assert.equal(d1.lines.length, 6);
    assert.equal(d1.offset, 0.25);
    assert.equal(d1.meta.title, 'Paper Lanterns');
    assert.equal(d1.meta.source, 'https://lrclib.net/api/get/1');
    assert.equal(parseLrcDetailed(readFileSync(lrc3, 'utf8')).doc.kind, 'unsynced');
    assert.ok(!existsSync(join(dir, '02 Static Harbour.lrc')), 'the song with problems is not saved unticked');
    assert.equal((await tools(page)).rows.filter((/** @type {any} */ r) => r.saved).length, 2);

    /* the panel shows them */
    await run(page, 'h.run("lyricstools.close")');
    await run(page, 'e.pause(), e.queue.set([a], 0)', songs[0]);
    await until(page, 'h.lyrics().state === "synced"');
    const p1 = await run(page, 'h.lyrics()');
    assert.equal(p1.source, 'sidecar');
    assert.equal(p1.lines, 6);
    assert.equal(p1.offset, 0.25);
    assert.ok(p1.rendered > 0);
    await run(page, 'e.queue.set([a], 0)', songs[2]);
    await until(page, 'h.lyrics().state === "unsynced"');
    /* a second run finds only the songs still missing synced lyrics */
    assert.deepEqual(await run(page, 'h.run("lyricstools.ai", {tracks: a})', songs), { songs: 4, batches: 1 });
    assert.deepEqual(consoleErrors.filter((e) => !/Autofill|DevTools/.test(e)), []);
  } finally {
    await closeApp(app);
  }
});

test('tap-to-sync: 10 lines stamped within 50 ms of the taps', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'stack-lt-tap-'));
  const [song] = album(dir, 1, 30);
  const text = Array.from({ length: 10 }, (_, i) => `tapped invented line ${i + 1}`).join('\n');
  const { app, page } = await launch();
  try {
    await prepare(page);
    await run(page, 'h.run("lyricstools.tap", {track: a.song, text: a.text})', { song, text });
    await page.locator('.lt-tap').waitFor();
    await page.locator('.lt-dialog').getByRole('button', { name: 'Start', exact: true }).click();
    await until(page, 'h.engine.clock() > 0.5');
    await page.locator('.lt-tap-lines').focus();
    /** @type {{before: number, after: number}[]} */
    const taps = [];
    for (let k = 0; k < 10; k++) {
      await page.waitForTimeout(250 + ((k * 137) % 200));
      const before = await run(page, 'e.clock()');
      await page.keyboard.press(k % 2 ? 'Enter' : 'Space');
      const after = await run(page, 'e.clock()');
      taps.push({ before, after });
    }
    const got = (await tools(page)).tap;
    let worst = 0;
    taps.forEach((w, k) => {
      const mid = (w.before + w.after) / 2;
      worst = Math.max(worst, Math.abs(got[k] - mid));
      /* the key went down somewhere between the two clock reads */
      assert.ok(Math.abs(got[k] - mid) <= 0.05, `line ${k + 1}: stamped ${got[k]}, tapped at ${mid.toFixed(3)} (window ${w.before}-${w.after})`);
    });
    console.log(`tap-to-sync: worst distance from the tap's clock window midpoint ${(worst * 1000).toFixed(1)} ms`);
    for (let k = 1; k < 10; k++) assert.ok(got[k] > got[k - 1], 'taps increase');

    /* Backspace takes one back, Left moves the chosen line by 0.05 s */
    await page.keyboard.press('Backspace');
    assert.equal((await tools(page)).tap[9], null);
    await page.keyboard.press('Space');
    const t9 = (await tools(page)).tap[9];
    await page.keyboard.press('ArrowLeft');
    assert.ok(Math.abs((await tools(page)).tap[9] - (t9 - 0.05)) < 1e-6);
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'tap.png') });

    await page.locator('.lt-dialog').getByRole('button', { name: 'Save', exact: true }).click();
    await until(page, 'h.lyricsTools().written.length === 1');
    const doc = parseLrcDetailed(readFileSync(join(dir, '01 Paper Lanterns.lrc'), 'utf8')).doc;
    assert.equal(doc.lines.length, 10);
    assert.equal(doc.lines[0].text, 'tapped invented line 1');
    await until(page, 'h.lyrics().state === "synced" && h.lyrics().lines === 10');
  } finally {
    await closeApp(app);
  }
});

test('G5: an album gets synced lyrics end to end in under 5 minutes of simulated user time', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'stack-lt-g5-'));
  const SECONDS = 12;
  const songs = album(dir, 10, SECONDS);
  const { app, page } = await launch();
  /* the user's own time per step is modelled (reading, switching to the AI, its answer);
     the app's time is measured and added */
  let sim = 0;
  /** @type {string[]} */
  const log = [];
  /** @param {string} what @param {number} user seconds @param {() => Promise<unknown>} fn */
  const step = async (what, user, fn) => {
    const t0 = performance.now();
    await fn();
    const app = (performance.now() - t0) / 1000;
    sim += user + app;
    log.push(`${what.padEnd(58)} user ${String(user).padStart(4)} s + app ${app.toFixed(1).padStart(5)} s`);
  };
  const dlg = () => page.locator('.lt-dialog');
  try {
    await prepare(page);
    await step('right-click the album > Get lyrics with an AI', 4, async () => {
      await run(page, 'h.run("lyricstools.ai", {tracks: a})', songs);
      await dlg().getByRole('button', { name: 'Copy prompt', exact: true }).waitFor();
    });
    await step('Copy prompt', 2, () => dlg().getByRole('button', { name: 'Copy prompt', exact: true }).click());
    await step('paste into an AI chat, wait for the reply, copy it', 10 + 90 + 5, () =>
      setClipboard(app, aiReply(['synced', 'synced', 'synced', 'late', 'synced', 'synced', 'refuse', 'synced', 'synced', 'synced'], SECONDS)));
    await step('Paste reply', 2, async () => {
      await dlg().getByRole('button', { name: 'Paste reply', exact: true }).click();
      await page.locator('.lt-song').nth(9).waitFor();
    });
    await step('read the review, preview one song', 20, async () => {
      await page.locator('.lt-song[data-id="S0002"]').getByRole('button', { name: 'Preview', exact: true }).click();
      await until(page, 'h.lyricsTools().preview >= 0');
    });
    await step('look at the song with a late timestamp, tick it', 8, () => page.locator('.lt-song[data-id="S0004"] input[type="checkbox"]').check());
    await step('Save', 2, async () => {
      await page.locator('.lt-save').click();
      await until(page, 'h.lyricsTools().written.length === 9');
    });
    await step('refused song: Tap to sync, paste lyrics the user has', 3 + 15, async () => {
      await page.locator('.lt-song[data-id="S0007"]').getByRole('button', { name: 'Tap to sync', exact: true }).click();
      await page.locator('.lt-tap-text').fill(Array.from({ length: 6 }, (_, i) => `own invented line ${i + 1}`).join('\n'));
    });
    await step('Start, tap 6 lines as the song plays', 2, async () => {
      await dlg().getByRole('button', { name: 'Start', exact: true }).click();
      await until(page, 'h.engine.clock() > 0.3');
      for (let k = 0; k < 6; k++) (await page.waitForTimeout(1400), await page.keyboard.press('Space'));
    });
    await step('Save', 2, async () => {
      await dlg().getByRole('button', { name: 'Save', exact: true }).click();
      await until(page, 'h.lyricsTools().written.length === 10');
    });
    const missing = await run(page, 'h.run("lyricstools.ai", {tracks: a})', songs);
    console.log(`G5 flow, simulated user time ${sim.toFixed(1)} s (limit 300 s):\n  ${log.join('\n  ')}`);
    assert.deepEqual(missing, { songs: 0, batches: 0 }, 'every song of the album has synced lyrics');
    assert.ok(sim < 300, `G5 took ${sim.toFixed(1)} s of simulated user time`);
  } finally {
    await closeApp(app);
  }
});

test('import a folder of .lrc files: matched by name, saved beside the song', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'stack-lt-imp-'));
  const [song] = album(dir, 1, 10);
  const lrcDir = mkdtempSync(join(tmpdir(), 'stack-lt-lrcget-'));
  writeFileSync(join(lrcDir, '01 Paper Lanterns.lrc'), '[ti:Paper Lanterns]\n[00:01.00]imported invented line\n[00:03.00]second\n');
  writeFileSync(join(lrcDir, 'Somebody - Else.lrc'), '[00:01.00]no song for this\n');
  const { app, page } = await launch();
  try {
    await prepare(page);
    await run(page, 'e.queue.set([a], 0)', song);
    assert.deepEqual(await run(page, 'h.run("lyricstools.import", a)', lrcDir), { files: 2, matched: 1 });
    const h = await tools(page);
    assert.equal(h.imports[0].by, 'name');
    assert.equal(await page.locator('.lt-import .lt-song').count(), 1);
    await page.locator('.lt-save').click();
    await until(page, 'h.lyricsTools().written.length === 1');
    assert.match(readFileSync(join(dir, '01 Paper Lanterns.lrc'), 'utf8'), /\[00:01\.00\]imported invented line/);
    await until(page, 'h.lyrics().state === "synced" && h.lyrics().lines === 2');
  } finally {
    await closeApp(app);
  }
});
