/* B22 acceptance: axe finds no serious or critical violation in any view (every library
   place, dialog, edit mode, each layout preset, the first run, every starter theme), and a
   whole session works from the keyboard alone: choose the music folder, find an album,
   play it, turn the EQ, read the lyrics panel; the track change is said politely, once. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, newProfile, closeApp } from './helpers.mjs';
import { axe } from '../../tools/observe/lib/axe.mjs';
import { makeLibrary } from '../../src/main/library/testlib.js';
import { smallTargets } from '../../src/shared/a11y/scale.js';

/** @param {import('playwright').Page} page @param {string} id @param {unknown} [args] */
const run = (page, id, args) => page.evaluate(([i, a]) => /** @type {any} */ (window).__stack.run(i, a), /** @type {[string, unknown]} */ ([id, args]));
/** @param {import('playwright').Page} page */
const state = (page) => page.evaluate(() => /** @type {any} */ (window).__stack.state());
/** What has focus: its mirror key, role, name, text. @param {import('playwright').Page} page */
const focused = (page) =>
  page.evaluate(() => {
    const e = /** @type {HTMLElement} */ (document.activeElement);
    return { ctl: e.dataset.ctl || '', tag: e.tagName, role: e.getAttribute('role') || '', name: e.getAttribute('aria-label') || e.textContent || '', text: e.getAttribute('aria-valuetext') || '', cls: e.className };
  });
/** Tabs (or Shift+Tabs) until `want` holds for the focused element; fails after `max` presses. */
async function tabTo(/** @type {import('playwright').Page} */ page, /** @type {(f: any) => boolean} */ want, back = false, max = 80) {
  for (let i = 0; i < max; i++) {
    const f = await focused(page);
    if (want(f)) return f;
    await page.keyboard.press(back ? 'Shift+Tab' : 'Tab');
  }
  throw new Error(`focus never reached the target; last ${JSON.stringify(await focused(page))}`);
}
async function library(n = 60) {
  const profile = newProfile();
  const music = join(profile, 'Music');
  mkdirSync(music);
  await makeLibrary(music, n);
  return { profile, music };
}
/** @param {string} view @param {Awaited<ReturnType<typeof axe>>} r */
const report = (view, r) => (r.bad.length ? [`${view}: ${JSON.stringify(r.bad)}`] : []);

test('axe: no serious or critical violations in any view', { timeout: 300000 }, async () => {
  const { profile, music } = await library();
  const { app, page, consoleErrors } = await launch({ profile, firstRun: true });
  /** @type {string[]} */
  const bad = [];
  try {
    await page.waitForSelector('.firstrun button.on');
    bad.push(...report('first run', await axe(page)));
    await run(page, 'firstrun.pick-folder', music);
    await page.evaluate(() => Promise.all([/** @type {any} */ (window).__stack.a11y, /** @type {any} */ (window).__stack.layout]));
    await page.waitForFunction(() => !document.querySelector('.lb-status')?.textContent && document.querySelector('.lb-head .count')?.textContent?.match(/[1-9]/), null, { timeout: 60000 });
    await page.mouse.move(2, 2);
    /** @type {Array<[string, string | null, unknown?, string?]>} */
    const views = [
      ['player', null],
      ...['albums', 'artists', 'tracks', 'folders', 'genres', 'years', 'composers', 'favourites', 'recent', 'played', 'queue'].map(
        (v) => /** @type {[string, string]} */ ([`library ${v}`, `library.show-${v}`])),
      ['history', 'playlists.show-history'], ['year in review', 'playlists.show-review'], ['back to the player', 'face.show-player'],
      ['palette', 'palette.open', undefined, 'Escape'], ['keys', 'keys.edit', undefined, 'Escape'], ['language', 'labels.language', undefined, 'Escape'],
      ['theme editor', 'dialog.theme', undefined, 'Escape'], ['playlist builder', 'playlists.builder', undefined, 'Escape'],
      ['edit mode', 'layout.edit', undefined, 'layout.edit'],
      ...['minimal', 'lyrics-first', 'library-manager', 'turntable', 'cassette-deck', 'pocket', 'big-screen', 'hifi-rack'].map(
        (p) => /** @type {[string, string, string]} */ ([`layout ${p}`, 'layout.preset', p])),
    ];
    for (const [view, cmd, args, after] of views) {
      if (cmd) await run(page, cmd, args);
      await page.waitForTimeout(350);
      bad.push(...report(view, await axe(page)));
      if (after === 'Escape') await page.keyboard.press('Escape');
      else if (after) await run(page, after);
    }
    /* every starter theme: the player and the library */
    const themes = await page.evaluate(async () => (await /** @type {any} */ (window).__stack.theme).catalog.list().filter((/** @type {any} */ e) => e.starter).map((/** @type {any} */ e) => e.id));
    assert.ok(themes.length >= 9, `starter themes: ${themes}`);
    for (const id of themes) {
      await run(page, 'theme.set', id);
      await run(page, 'face.show-player');
      await page.waitForTimeout(250);
      bad.push(...report(`${id} player`, await axe(page)));
      await run(page, 'library.show-tracks');
      await page.waitForTimeout(250);
      bad.push(...report(`${id} library`, await axe(page)));
    }
    assert.deepEqual(bad, [], 'serious or critical axe violations');
    assert.deepEqual(consoleErrors, []);
  } finally {
    await closeApp(app);
  }
});

test('keyboard only: choose the folder, find an album, play, turn the EQ, read the lyrics panel', { timeout: 240000 }, async () => {
  const { profile, music } = await library();
  const { app, page, consoleErrors } = await launch({ profile, firstRun: true });
  try {
    /* the system's folder dialog cannot be driven; it answers with the music folder */
    await app.evaluate(({ dialog }, p) => {
      /** @type {any} */ (dialog).showOpenDialog = async () => ({ canceled: false, filePaths: [p] });
    }, music);
    await page.evaluate(() => /** @type {any} */ (window).__stack.a11y);
    await page.waitForSelector('.firstrun button.on');
    assert.match((await focused(page)).cls, /\bon\b/, 'the first run starts on "choose a folder"');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !document.querySelector('.firstrun'), null, { timeout: 30000 });
    await page.waitForFunction(() => !document.querySelector('.lb-status')?.textContent && document.querySelector('.lb-head .count')?.textContent?.match(/[1-9]/), null, { timeout: 60000 });

    /* find an album: the library's search, then the list, then Enter */
    await page.keyboard.press('Control+KeyF');
    assert.equal((await focused(page)).tag, 'INPUT', 'Ctrl+F is the search field');
    /* typed as a person types; a scan's last refresh can land between keys, so the field is
       checked and typed again (Ctrl+A first) until it holds the word and the place shows it */
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Control+KeyA');
      await page.keyboard.type('Mirror', { delay: 40 });
      const ok = await page.waitForFunction(() => /** @type {HTMLInputElement} */ (document.activeElement).value === 'Mirror' && /mirror/i.test(document.querySelector('.lb-head h2')?.textContent || ''), null, { timeout: 10000 }).then(() => true, () => false);
      if (ok) break;
      if (i === 3) throw new Error(`search never showed Mirror: field "${await page.evaluate(() => /** @type {HTMLInputElement} */ (document.activeElement).value)}", head "${await page.locator('.lb-head h2').textContent()}"`);
      await page.keyboard.press('Control+KeyF');
    }
    /* results arrive while typing: let the search place settle (same count for 600 ms) before
       moving in it, or a late refresh resets the row the arrows reached (seen on Linux CI) */
    await page.evaluate(async () => {
      let last = '', same = 0;
      for (let i = 0; i < 100 && same < 12; i++) {
        const now = (document.querySelector('.lb-head')?.textContent || '') + document.querySelectorAll('.lb-scroll [data-i]').length;
        same = now === last ? same + 1 : 0;
        last = now;
        await new Promise((r) => setTimeout(r, 50));
      }
    });
    const list = await tabTo(page, (f) => f.cls.includes('lb-scroll'));
    assert.equal(list.role, 'group');
    await page.keyboard.press('Home');
    /** @type {{role: string | null, text: string | null, type: string} | null} */
    let album = null;
    for (let i = 0; i < 40 && album?.type !== 'album'; i++) {
      if (i) await page.keyboard.press('ArrowDown');
      /* read the row only once the list says which one has focus (the name follows a frame later) */
      await page.waitForFunction(() => {
        const f = document.querySelector('.lb-scroll .lb-layer > .focus');
        return !!f && document.querySelector('.lb-scroll')?.getAttribute('aria-activedescendant') === f.id;
      });
      album = await page.evaluate(() => {
        const id = document.querySelector('.lb-scroll')?.getAttribute('aria-activedescendant');
        const e = id ? document.getElementById(id) : null;
        return e && { role: e.getAttribute('role'), text: e.textContent, type: e.dataset.type || '' };
      });
    }
    assert.ok(album && album.type === 'album' && album.role === 'option' && album.text?.includes('Mirror'), `the focused row is read as the album: ${JSON.stringify(album)}`);
    await page.keyboard.press('Enter');
    await page.waitForSelector('.lb-head.page', { timeout: 15000 }).catch(async (e) => {
      const why = await page.evaluate(() => ({ focus: document.activeElement?.className, active: document.querySelector('.lb-scroll')?.getAttribute('aria-activedescendant'), head: document.querySelector('.lb-head')?.outerHTML.slice(0, 300), status: document.querySelector('.lb-status')?.textContent }));
      throw new Error(`${e.message.split('\n')[0]} ${JSON.stringify(why)}`);
    });
    await page.keyboard.press('Home');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.state().engine === 'playing', null, { timeout: 20000 });
    /* said once, politely */
    const live = page.locator('.a11y-live[aria-live="polite"]');
    await page.waitForFunction(() => /^Now playing: /.test(document.querySelector('.a11y-live')?.textContent || ''));
    /* the generated tracks last under a second each with the real engine, so the queue moves
       on: each change is said once, and nothing else is said in between */
    const heard = await page.evaluate(async () => {
      const el = /** @type {HTMLElement} */ (document.querySelector('.a11y-live'));
      /** @type {string[]} */ const said = [];
      const ids = new Set();
      const mo = new MutationObserver(() => el.textContent && said.push(el.textContent));
      mo.observe(el, { childList: true, characterData: true, subtree: true });
      for (let i = 0; i < 30; i++) {
        ids.add(/** @type {any} */ (window).__stack.state().face?.current);
        await new Promise((r) => setTimeout(r, 50));
      }
      mo.disconnect();
      return { said, tracks: ids.size };
    });
    assert.ok(heard.said.every((x) => /^Now playing: /.test(x)), `only track changes are said: ${heard.said}`);
    assert.ok(heard.said.length <= heard.tracks, `one line per track at most: ${JSON.stringify(heard)}`);
    assert.ok(await live.count());

    /* the EQ: back to the player tab, then Tab to the 80 Hz knob and turn it up */
    await tabTo(page, (f) => f.role === 'tab' && /player/i.test(f.name), true);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.state().face.tab === 'player');
    const knob = await tabTo(page, (f) => f.ctl === 'knob:eq0');
    assert.equal(knob.role, 'slider');
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowUp');
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.state().face.eq[0] === 2);
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-valuetext') === '2.0 dB');
    /* the generated album lasts seconds: it may have ended by now, but nothing paused it */
    assert.notEqual((await state(page)).engine, 'paused', 'turning the EQ does not pause the music');
    /* Space on a mirrored button presses that button: Shuffle */
    const shuffle = await tabTo(page, (f) => f.ctl === 'btn:shuffle', true);
    assert.equal(shuffle.tag, 'BUTTON');
    const before = (await state(page)).engine;
    await page.keyboard.press('Space');
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-pressed') === 'true');
    const after = (await state(page)).engine;
    assert.ok(!(before === 'playing' && after === 'paused') && !(before !== 'playing' && after === 'playing'), `Space on a button is the button, not play/pause (${before} -> ${after})`);

    /* the lyrics: the palette wears Lyrics First; its panel is a labelled region with words in it */
    await page.keyboard.press('Control+KeyK');
    await page.keyboard.type('Lyrics First');
    await page.keyboard.press('Enter');
    const lyrics = page.locator('.lay-panel[data-panel="lyrics"][role="region"]');
    await lyrics.waitFor();
    assert.equal(await lyrics.getAttribute('aria-label'), 'Lyrics');
    assert.ok(((await lyrics.textContent()) || '').trim().length > 0, 'the lyrics panel says something');
    /* the parts of the face in that layout are mirrored too: play/pause is reachable */
    await tabTo(page, (f) => /play or pause/i.test(f.name));
    assert.deepEqual(consoleErrors, []);
  } finally {
    await closeApp(app);
  }
});

test('Tab order, focus ring in every theme, UI scale 75-200 %, reduced motion', { timeout: 180000 }, async () => {
  const { app, page, consoleErrors } = await launch();
  try {
    await page.evaluate(() => /** @type {any} */ (window).__stack.a11y);
    await page.waitForSelector('.a11y-mirror [data-ctl="scrub:scrub"]');
    const a11y = await page.evaluate(async () => (await /** @type {any} */ (window).__stack.a11y).controls().map((/** @type {any} */ c) => c.key));
    assert.deepEqual(a11y.slice(0, 6), ['btn:prev', 'btn:play', 'btn:stop', 'btn:next', 'btn:shuffle', 'btn:repeat'], 'the transport first, in reading order');
    assert.ok(a11y.indexOf('knob:eq0') < a11y.indexOf('knob:vol') && a11y.indexOf('knob:vol') < a11y.indexOf('scrub:scrub'));
    /* a ring on the focused control in every starter theme: a light band between dark ones */
    await page.locator('canvas.hificv').focus();
    await page.keyboard.press('Tab');
    const themes = await page.evaluate(async () => (await /** @type {any} */ (window).__stack.theme).catalog.list().filter((/** @type {any} */ e) => e.starter).map((/** @type {any} */ e) => e.id));
    for (const id of themes) {
      await run(page, 'theme.set', id);
      await page.locator('[data-ctl="btn:prev"]').focus();
      const ring = await page.evaluate(() => {
        const s = getComputedStyle(/** @type {Element} */ (document.activeElement));
        return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), shadow: s.boxShadow };
      });
      assert.equal(ring.style, 'solid', `${id}: ring`);
      assert.ok(ring.width >= 2, `${id}: ring width ${ring.width}`);
      assert.match(ring.shadow, /0px 0px 0px 7px/, `${id}: the dark halo`);
    }
    await run(page, 'theme.set', 'holytron-rack');
    /* the face's targets at this window size, for the record (the canvas is the pointer's) */
    const face = await page.evaluate(() => [...document.querySelectorAll('.a11y-mirror > *')].map((e) => {
      const r = e.getBoundingClientRect();
      return { name: /** @type {HTMLElement} */ (e).dataset.ctl || '', x: r.x, y: r.y, w: r.width, h: r.height };
    }));
    console.log('face targets under 24 px at 1280x720:', smallTargets(face).map((t) => `${t.name} ${Math.round(t.w)}x${Math.round(t.h)}`).join(', ') || 'none');

    /* scale: Ctrl+= and Ctrl+- step, Ctrl+0 resets; it is the window's zoom and is kept */
    const dpr0 = await page.evaluate(() => devicePixelRatio);
    await page.keyboard.press('Control+Equal');
    await page.waitForFunction((d) => Math.abs(devicePixelRatio / d - 1.1) < 0.01, dpr0);
    for (let i = 0; i < 10; i++) await page.keyboard.press('Control+Equal');
    await page.waitForFunction((d) => Math.abs(devicePixelRatio / d - 2) < 0.01, dpr0);
    const big = await axe(page);
    assert.deepEqual(big.bad, [], 'at 200 % nothing breaks');
    for (let i = 0; i < 12; i++) await page.keyboard.press('Control+Minus');
    await page.waitForFunction((d) => Math.abs(devicePixelRatio / d - 0.75) < 0.01, dpr0);
    await page.keyboard.press('Control+Digit0');
    await page.waitForFunction((d) => Math.abs(devicePixelRatio / d - 1) < 0.01, dpr0);

    /* reduced motion: the disc holds still while it plays */
    await run(page, 'a11y.motion');
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('a11y-reduce')), true);
    assert.deepEqual(consoleErrors, []);
  } finally {
    await closeApp(app);
  }
});
