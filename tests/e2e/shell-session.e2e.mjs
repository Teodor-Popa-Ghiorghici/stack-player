/* B01: crash-safe session and portable mode. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, existsSync, mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { launch, newProfile, closeApp, PORTABLE_BASE } from './helpers.mjs';
import { makeWav } from '../../src/main/app/wav-fixture.js';

/**
 * A crash: the whole process tree dies at once. On Windows, killing only the main
 * process leaves the GPU and renderer helpers alive holding the test's pipes, and the
 * spec file never exits; taskkill /T takes the tree.
 * @param {import('node:child_process').ChildProcess} proc
 */
async function hardKill(proc) {
  const exited = new Promise((r) => proc.once('exit', r));
  if (process.platform === 'win32')
    spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
  else proc.kill('SIGKILL');
  await exited;
}

/** @param {import('playwright').Page} page */
const shellState = (page) =>
  page
    .waitForFunction(() => /** @type {any} */ (window).__stack?.shell, null, { timeout: 15000 })
    .then(() => page.evaluate(() => /** @type {any} */ (window).__stack.shell()));

test(
  'kill -9 then relaunch restores queue, track and position within 2 s',
  { timeout: 90000 },
  async () => {
    const profile = newProfile();
    const a = join(profile, 'a.wav');
    const b = join(profile, 'b.wav');
    writeFileSync(a, makeWav({ seconds: 5 }));
    writeFileSync(b, makeWav({ seconds: 60 }));
    const first = await launch({ profile, args: [a, b] });
    await shellState(first.page);
    await first.page.evaluate(() => /** @type {any} */ (window).__stack.run('shell.next'));
    await first.page.evaluate(() => /** @type {any} */ (window).__stack.run('shell.volume', 0.5));
    await first.page.waitForTimeout(3300);
    const before = await shellState(first.page);
    await hardKill(first.app.process());
    await closeApp(first.app, 3000);

    const t0 = Date.now();
    const second = await launch({ profile });
    try {
      const after = await shellState(second.page);
      assert.deepEqual(after.queue, [a, b]);
      assert.equal(after.index, 1);
      assert.equal(after.state, 'paused', 'restored paused');
      assert.equal(after.volume, 0.5);
      if (after.pos === 0) console.log('# DBG', JSON.stringify(after), (await import('node:fs')).readFileSync(join(profile, 'e2e.log'), 'utf8').split('\n').filter((l) => /decode|engine|warn|error|session/i.test(l)).slice(-15).join('\n# '));
      assert.ok(
        after.pos <= before.pos + 0.1 && before.pos - after.pos <= 2,
        `position ${after.pos} within 2 s of ${before.pos}`,
      );
      assert.ok(Date.now() - t0 < 15000);
    } finally {
      await closeApp(second.app);
    }
  },
);

test(
  'portable mode keeps everything in ./data and nothing in the OS profile',
  { timeout: 90000 },
  async () => {
    const marker = join(PORTABLE_BASE, 'portable');
    const data = join(PORTABLE_BASE, 'data');
    const fakeHome = mkdtempSync(join(tmpdir(), 'stack-home-'));
    const appData = join(fakeHome, 'appdata');
    assert.ok(!existsSync(marker), 'no stray portable marker before the test');
    /* Windows reads the known-folder path, not the APPDATA we pass: check the real one too */
    const osDir = join(
      process.platform === 'win32' ? process.env.APPDATA || appData : appData,
      'The Stack',
    );
    const osBefore = existsSync(osDir);
    writeFileSync(marker, '');
    try {
      const { app, page } = await launch({
        env: {
          STACK_USER_DATA: '',
          HOME: fakeHome,
          XDG_CONFIG_HOME: appData,
          APPDATA: appData,
          LOCALAPPDATA: join(fakeHome, 'local'),
        },
      });
      try {
        await shellState(page);
        const userData = await app.evaluate(({ app }) => app.getPath('userData'));
        assert.equal(userData, data);
        await page.evaluate(() => /** @type {any} */ (window).__stack.run('shell.volume', 0.25));
      } finally {
        await closeApp(app);
      }
      assert.ok(existsSync(join(data, 'settings.json')), 'settings written beside the exe');
      assert.ok(existsSync(join(data, 'logs', 'stack.log')), 'log written beside the exe');
      /* the OS sound server may keep its own client files there (~/.config/pulse);
       none of ours, under any app name, may appear */
      const leaked = existsSync(appData) ? readdirSync(appData) : [];
      assert.deepEqual(
        leaked.filter((n) => n !== 'pulse'),
        [],
        'nothing of ours in the OS app-data folder',
      );
      if (!osBefore) assert.ok(!existsSync(osDir), `${osDir} was not created`);
    } finally {
      rmSync(marker, { force: true });
      rmSync(data, { recursive: true, force: true });
      rmSync(fakeHome, { recursive: true, force: true });
    }
  },
);
