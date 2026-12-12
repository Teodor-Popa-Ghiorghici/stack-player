/* B17 parametric EQ: an AutoEq file pasted into the editor becomes the playing profile;
   a double-click adds a band and a drag moves it (the sound follows: stages and plan);
   the face's knobs are the graphic view; A/B takes the EQ out; a profile pinned to the
   output device and to an album wins as it should; everything survives a restart.
   EQ_SHOTS=<dir> saves a screenshot of the editor. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, closeApp, ROOT } from './helpers.mjs';

const AUTOEQ = readFileSync(join(ROOT, 'src/shared/dsp/testdata/autoeq-open-back.txt'), 'utf8');
/** @param {import('playwright').Page} page @param {string} expr @param {any} [arg] */
const run = (page, expr, arg) => page.evaluate(/** @type {any} */ (new Function('a', `const h = window.__stack, e = h.engine, q = h.eq.eq; return (async () => (${expr}))();`)), arg);
const stage = async (/** @type {import('playwright').Page} */ page, /** @type {string} */ id) => (await run(page, 'e.stages()')).find((/** @type {any} */ s) => s.id === id);

test('EQ editor: AutoEq paste, handles, knobs, A/B, pins, restart', async () => {
  let { app, page, profile, consoleErrors } = await launch({ env: { STACK_AUDIO_SINK: 'none' } });
  try {
    /* the keymap loads after ready (keys.json from disk): press until it answers */
    for (let k = 0; k < 40 && !(await page.locator('.eq-ovl:not([hidden])').count()); k++) {
      await page.keyboard.press('Control+Shift+E');
      await page.waitForTimeout(250);
    }
    await page.waitForSelector('.eq-ovl:not([hidden]) .eq-cv', { timeout: 10000 });
    await run(page, 'h.run("eq.editor", "import")');
    await page.fill('.eq-import input', 'Open back (AutoEq)');
    await page.fill('.eq-paste', AUTOEQ);
    await page.click('.eq-import button');
    await page.waitForSelector('.eq-bands tr[data-i="9"]', { timeout: 5000 });
    const a = await run(page, 'q.active()');
    assert.equal(a.profile.name, 'Open back (AutoEq)');
    assert.equal(a.profile.bands.length, 10);
    assert.equal(a.why, 'default');
    const peq = await stage(page, 'peq');
    assert.equal(peq.active, true);
    assert.equal(peq.bitPerfect, false);
    assert.match(peq.detail, /Open back \(AutoEq\), 10 bands/);
    assert.ok((await run(page, 'q.plan()')).preampDb <= a.profile.preamp);

    /* double-click an empty spot: a band there; drag it: frequency and gain follow */
    const box = /** @type {{x: number, y: number, width: number, height: number}} */ (await page.locator('.eq-cv').boundingBox());
    const x0 = box.x + box.width * 0.62, y0 = box.y + box.height * 0.2;
    await page.mouse.dblclick(x0, y0);
    await page.waitForSelector('.eq-bands tr[data-i="10"]', { timeout: 5000 });
    const added = (await run(page, 'q.active()')).profile.bands[10];
    assert.equal(added.type, 'peaking');
    assert.ok(added.gain > 5, `gain ${added.gain}`);
    /* the view may have rescaled to fit the new band: grab it where it is drawn now */
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.eq.handleAt('band', 10), null, { timeout: 5000 });
    await page.waitForTimeout(100);
    const at = await run(page, 'h.eq.handleAt("band", 10)');
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x - box.width * 0.2, at.y + box.height * 0.5, { steps: 6 });
    await page.mouse.up();
    /* commands run asynchronously: wait for the last move to land */
    await page.waitForFunction((f) => /** @type {any} */ (window).__stack.eq.eq.active().profile.bands[10].freq < f / 3, added.freq, { timeout: 5000 }).catch(() => {});
    const moved = (await run(page, 'q.active()')).profile.bands[10];
    assert.ok(moved.freq < added.freq / 3, `freq ${added.freq} -> ${moved.freq}`);
    assert.ok(moved.gain < added.gain - 5, `gain ${added.gain} -> ${moved.gain}`);
    assert.equal((await run(page, 'q.plan()')).bands.length, 11);
    await page.keyboard.press('Delete');
    await page.waitForFunction(() => !document.querySelector('.eq-bands tr[data-i="10"]'));
    if (process.env.EQ_SHOTS) {
      mkdirSync(process.env.EQ_SHOTS, { recursive: true });
      await page.screenshot({ path: join(process.env.EQ_SHOTS, 'eq-editor.png') });
    }

    /* the knobs: set from the editor, the face's knob moves; their bands join the plan */
    await run(page, 'h.run("eq.knob", {i: 0, gain: 6})');
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.engine.params().eq[0] === 6);
    assert.equal((await stage(page, 'eq')).active, true);
    assert.equal((await run(page, 'q.plan()')).bands.length, 11);

    /* A/B: the EQ out, level matched (never louder) */
    await run(page, 'h.run("eq.compare")');
    const cmp = await run(page, 'q.plan()');
    assert.deepEqual(cmp.bands, []);
    assert.ok(cmp.gain <= 1);
    assert.equal((await stage(page, 'compare')).active, true);
    assert.equal((await stage(page, 'peq')).active, false);
    await run(page, 'h.run("eq.compare")');
    await run(page, 'h.run("face.eq-flat")');

    /* pins: this device plays the profile even when the default is flat; an album's pin wins;
       picking a profile while the album's pin rules changes that pin */
    const id = a.id;
    const who = '(({id, why}) => ({id, why}))(q.active())';
    await run(page, 'h.run("eq.for-device")');
    await run(page, 'h.settings.set("eq.profile", "")');
    assert.deepEqual(await run(page, who), { id, why: 'device' });
    await run(page, 'q.setTrack({id: "t", album: "Blue Train", artist: "Coltrane", title: "x", path: "", duration: 1})');
    await run(page, 'h.settings.set("eq.albums", {"coltrane\\u0001blue train": ""})');
    assert.deepEqual(await run(page, who), { id: '', why: 'album' });
    assert.equal((await stage(page, 'peq')).active, false);
    await run(page, `h.run("eq.profile", ${JSON.stringify(id)})`);
    assert.deepEqual(await run(page, who), { id, why: 'album' });
    await run(page, 'h.run("eq.clear-album")');
    assert.deepEqual(await run(page, who), { id, why: 'device' });

    /* crossfeed, swap, polarity are stages of their own */
    await run(page, 'h.run("eq.crossfeed", 2)');
    await run(page, 'h.run("eq.swap")');
    await run(page, 'h.run("eq.invert", "left")');
    for (const s of ['crossfeed', 'swap', 'polarity']) assert.equal((await stage(page, s)).active, true, s);
    await page.keyboard.press('Escape');
    await page.waitForSelector('.eq-ovl[hidden]', { state: 'attached' });
    assert.deepEqual(consoleErrors.filter((e) => /eq/i.test(e)), []);
  } finally {
    await closeApp(app);
  }

  /* everything was saved */
  ({ app, page } = await launch({ profile, env: { STACK_AUDIO_SINK: 'none' } }));
  try {
    const s = await run(page, '({profiles: h.settings.get("eq.profiles"), devices: h.settings.get("eq.devices"), cf: h.settings.get("eq.crossfeed"), inv: h.settings.get("eq.invert")})');
    const ids = Object.keys(s.profiles);
    assert.equal(ids.length, 1);
    assert.equal(s.profiles[ids[0]].bands.length, 10);
    assert.equal(s.devices[''], ids[0]);
    assert.equal(s.cf, 2);
    assert.equal(s.inv, 'left');
    assert.equal((await run(page, 'q.active()')).why, 'device');
  } finally {
    await closeApp(app);
  }
});
