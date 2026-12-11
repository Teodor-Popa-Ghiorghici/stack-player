/* B01: open-with plays; a second launch enqueues into the first window. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { launch, newProfile, closeApp, ROOT, APP_EXE, SANDBOX_ARGS } from './helpers.mjs';
import { makeWav } from '../../src/main/app/wav-fixture.js';

/** @param {import('playwright').Page} page */
export const shellState = (page) =>
  page
    .waitForFunction(() => /** @type {any} */ (window).__stack?.shell, null, { timeout: 15000 })
    .then(() => page.evaluate(() => /** @type {any} */ (window).__stack.shell()));

test('launching with a file path plays it', { timeout: 90000 }, async () => {
  const profile = newProfile();
  writeFileSync(join(profile, 'tone.wav'), makeWav({ seconds: 30 }));
  const { app, page, consoleErrors } = await launch({ profile, args: [join(profile, 'tone.wav')] });
  try {
    const st = await shellState(page);
    assert.deepEqual(st.queue, [join(profile, 'tone.wav')]);
    assert.equal(st.state, 'playing');
    const t0 = await page.evaluate(() => /** @type {any} */ (window).__stack.clock());
    await page.waitForTimeout(400);
    const t1 = await page.evaluate(() => /** @type {any} */ (window).__stack.clock());
    assert.ok(t1 - t0 > 0.2, `clock moves (${t0} -> ${t1})`);
    assert.deepEqual(consoleErrors, []);
  } finally {
    await closeApp(app);
  }
});

test('a second launch enqueues into the first window and exits', { timeout: 90000 }, async () => {
  const profile = newProfile();
  writeFileSync(join(profile, 'tone.wav'), makeWav({ seconds: 30 }));
  writeFileSync(join(profile, 'second.wav'), makeWav({ seconds: 5 }));
  const { app, page } = await launch({
    profile,
    args: [join(profile, 'tone.wav')],
    env: { STACK_SINGLE_INSTANCE: '1' },
  });
  try {
    await shellState(page);
    const second = join(profile, 'second.wav');
    const exe = APP_EXE || /** @type {string} */ (createRequire(import.meta.url)('electron'));
    const child = spawn(exe, [...(APP_EXE ? [] : [ROOT]), ...SANDBOX_ARGS, second], {
      env: { ...process.env, STACK_USER_DATA: profile, STACK_SINGLE_INSTANCE: '1' },
      stdio: 'ignore',
    });
    const code = await new Promise((done, fail) => {
      const t = setTimeout(() => fail(new Error('second instance did not exit')), 20000);
      child.on('exit', (c) => {
        clearTimeout(t);
        done(c);
      });
    });
    assert.equal(code, 0, 'second instance exits cleanly');
    await page.waitForFunction(
      () => /** @type {any} */ (window).__stack.shell().queue.length === 2,
      null,
      { timeout: 10000 },
    );
    const st = await shellState(page);
    assert.deepEqual(st.queue, [join(profile, 'tone.wav'), second]);
    assert.equal(st.index, 0, 'the playing track keeps playing');
    assert.equal(st.state, 'playing');
  } finally {
    await closeApp(app);
  }
});
