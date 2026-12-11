/* B18: themes. Switching re-skins the face, the page and the overlays within 100 ms with
   no reload; a .stacktheme exported and imported again gives back the same theme.json
   bytes; a theme carrying a script or an address is refused with a clear message; the
   editor copies a starter on the first edit, undoes, saves, and the choice survives a restart. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { launch, closeApp, ROOT } from './helpers.mjs';
import { packTheme, unpackTheme } from '../../src/shared/theme/pack.js';
import { serializeTheme } from '../../src/shared/theme/resolve.js';
import { FORMAT } from '../../src/shared/theme/schema.js';
import { writeZip } from '../../src/shared/theme/zip.js';

const enc = new TextEncoder();
const inflate = (raw, size) => new Uint8Array(inflateRawSync(raw, { maxOutputLength: size }));
const STARTERS = JSON.parse(readFileSync(join(ROOT, 'themes', 'index.json'), 'utf8')).themes;
/* a 1x1 png, so the theme carries a picture through the round trip */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const mine = { format: FORMAT, id: 'e2e-felt', name: 'E2E Felt', albumColour: 'off',
  tokens: { 'face.amber': '#ff00aa', 'ui.bg': '#102030' }, textures: { panel: { kind: 'image', src: 'images/felt.png', opacity: 0.5 } } };

const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const note = (page) => page.evaluate(() => document.querySelector('.th-note')?.textContent || '');
const worn = (page) => page.evaluate(() => document.documentElement.dataset.theme);

test('themes: switch fast with no reload, round-trip, refuse scripts and URLs, edit, persist', async () => {
  let { app, page, profile, consoleErrors } = await launch();
  try {
    await page.evaluate(() => /** @type {any} */ (window).__stack.theme);
    await page.evaluate(() => { /** @type {any} */ (window).__noReload = 1; });

    /* every starter: the page's tokens, the face's inks, under 100 ms */
    const times = {};
    for (const id of [...STARTERS.slice(1), STARTERS[0]]) {
      times[id] = await page.evaluate(async (id) => {
        const t0 = performance.now();
        await /** @type {any} */ (window).__stack.run('theme.set', id);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        return Math.round(performance.now() - t0);
      }, id);
      assert.equal(await worn(page), id);
    }
    for (const [id, ms] of Object.entries(times)) assert.ok(ms < 100, `${id} took ${ms} ms`);
    await page.evaluate(() => /** @type {any} */ (window).__stack.run('theme.set', 'phosphor-terminal'));
    await settle(page);
    const look = await page.evaluate(() => ({
      bg: getComputedStyle(document.documentElement).getPropertyValue('--ui-bg').trim(),
      reload: /** @type {any} */ (window).__noReload,
    }));
    const ink = await page.evaluate(async () => (await /** @type {any} */ (window).__stack.theme).faceInks().amber);
    assert.equal(look.bg, '#010603');
    assert.equal(ink, '#66ff8c', 'the face wears it too');
    assert.equal(look.reload, 1, 'no reload');
    console.log('switch ms', JSON.stringify(times));

    /* import from a file (Open with goes the same way), then export: the same theme.json */
    const json = enc.encode(serializeTheme(mine));
    const file = packTheme(json, { 'images/felt.png': new Uint8Array(PNG) });
    const src = join(profile, 'mine.stacktheme');
    writeFileSync(src, file);
    await page.evaluate((p) => /** @type {any} */ (window).__stack.run('theme.install-paths', [p]), src);
    assert.equal(await worn(page), 'e2e-felt');
    assert.match(await note(page), /imported/);
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ui-bg').trim()), '#102030');
    assert.ok(existsSync(join(profile, 'themes', 'e2e-felt.stacktheme')));
    const out = join(profile, 'exported.stacktheme');
    await app.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }); }, out);
    await page.evaluate(() => /** @type {any} */ (window).__stack.run('theme.export'));
    const back = unpackTheme(new Uint8Array(readFileSync(out)), { inflate });
    assert.ok(back.ok, JSON.stringify(back.errors));
    assert.deepEqual(Buffer.from(back.json), Buffer.from(json), 'theme.json byte-identical after export');
    assert.deepEqual(Buffer.from(readFileSync(out)), Buffer.from(file), 'the whole file too');
    /* and the exported file imports again to the same bytes */
    await page.evaluate((p) => /** @type {any} */ (window).__stack.run('theme.install-paths', [p]), out);
    assert.equal(await page.evaluate(async () => (await /** @type {any} */ (window).__stack.theme).catalog.get('e2e-felt').json), new TextDecoder().decode(json));

    /* a dropped file is a theme too */
    const dropped = packTheme(enc.encode(serializeTheme({ ...mine, id: 'e2e-drop', name: 'Dropped', textures: undefined })));
    await page.evaluate((bytes) => {
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array(bytes)], 'dropped.stacktheme'));
      document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, [...dropped]);
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'e2e-drop');

    /* a picture that passes its header check but does not decode: worn without that texture */
    const broken = join(profile, 'broken.stacktheme');
    writeFileSync(broken, packTheme(enc.encode(serializeTheme({ ...mine, id: 'e2e-broken', name: 'Broken' })), { 'images/felt.png': new Uint8Array(PNG.subarray(0, 20)) }));
    await page.evaluate((p) => /** @type {any} */ (window).__stack.run('theme.install-paths', [p, p.replace('broken', 'gone')]), broken);
    assert.equal(await worn(page), 'e2e-broken');
    assert.match(await note(page), /could not be read/);
    await page.evaluate(() => /** @type {any} */ (window).__stack.run('theme.set', 'e2e-drop'));

    /* refused: an address, a script inside theme.json, a script file in the zip */
    /** @type {Array<[any, RegExp]>} */
    const bad = [
      [{ ...mine, id: 'e2e-url', textures: undefined, description: 'see www.example.org' }, /web address or link/],
      [{ ...mine, id: 'e2e-js', textures: undefined, name: '<script>alert(1)</script>' }, /contains script/],
    ];
    for (const [theme, msg] of bad) {
      const p = join(profile, `${theme.id}.stacktheme`);
      writeFileSync(p, packTheme(enc.encode(JSON.stringify(theme))));
      await page.evaluate((p) => /** @type {any} */ (window).__stack.run('theme.install-paths', [p]), p);
      assert.match(await note(page), msg);
      assert.equal(await worn(page), 'e2e-drop', 'the worn theme stays');
    }
    const withJs = join(profile, 'with-js.stacktheme');
    writeFileSync(withJs, writeZip([{ name: 'theme.json', bytes: json }, { name: 'images/felt.png', bytes: new Uint8Array(PNG) }, { name: 'run.js', bytes: enc.encode('alert(1)') }]));
    await page.evaluate((p) => /** @type {any} */ (window).__stack.run('theme.install-paths', [p]), withJs);
    assert.match(await note(page), /run\.js is a script or program/);
    assert.deepEqual(readdirSync(join(profile, 'themes')).sort(), ['e2e-broken.stacktheme', 'e2e-drop.stacktheme', 'e2e-felt.stacktheme']);

    /* the editor: a starter is copied on the first edit; undo; the copy is saved */
    await page.evaluate(() => /** @type {any} */ (window).__stack.run('theme.set', 'studio-dark'));
    await page.evaluate(() => /** @type {any} */ (window).__stack.run('dialog.theme'));
    await page.waitForSelector('.th-editor:not([hidden]) .th-row');
    await page.evaluate(() => /** @type {any} */ (window).__stack.run('theme.edit', { path: ['tokens', 'ui.bg'], value: '#223344' }));
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'studio-dark-copy');
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ui-bg').trim()), '#223344');
    await page.evaluate(() => /** @type {any} */ (window).__stack.run('theme.edit', { path: ['tokens', 'ui.text'], value: '#202020' }));
    assert.match(await page.evaluate(() => document.querySelector('.th-warn')?.textContent || ''), /ui\.text on ui\.surface/);
    await page.evaluate(() => /** @type {any} */ (window).__stack.run('theme.undo'));
    await page.evaluate(() => /** @type {any} */ (window).__stack.run('theme.edit', { path: ['tokens', 'ui.bg'], value: 'url(x)' }));
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ui-bg').trim()), '#223344', 'an invalid value is not worn');
    await page.evaluate(() => /** @type {any} */ (window).__stack.run('theme.close'));
    await page.waitForTimeout(600);
    const saved = readFileSync(join(profile, 'themes', 'studio-dark-copy.stacktheme'));
    const copy = unpackTheme(new Uint8Array(saved), { inflate });
    assert.ok(copy.ok);
    assert.equal(copy.theme.tokens?.['ui.bg'], '#223344');
    assert.equal(copy.theme.tokens?.['ui.text'], '#c3c9d4', 'undone');
    assert.deepEqual(consoleErrors, []);
  } finally {
    await page.evaluate(() => /** @type {any} */ (window).__stack.settings?.flush?.()).catch(() => {});
    await closeApp(app);
  }

  /* after a restart the copy is still worn */
  ({ app, page } = await launch({ profile }));
  try {
    await page.evaluate(() => /** @type {any} */ (window).__stack.theme);
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'studio-dark-copy');
  } finally {
    await closeApp(app);
  }
});
