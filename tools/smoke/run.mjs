#!/usr/bin/env node
/* The smoke scenario (B24): launch an INSTALLED app, play a file, open About and Help,
   quit. Used by CI between the silent install and the silent uninstall of the .deb and the
   NSIS installer, and by hand on any build:
     node tools/smoke/run.mjs --exe "/opt/The Stack/the-stack" [--mpris] [--sandbox] [--version 0.1.0]
   --mpris (Linux, needs a D-Bus session and playerctl): the OS media controls see the player,
   pause and play it, and read the title. Exit 1 on the first failed check; every check is
   printed, and written to artifacts/smoke/<name>.json. */
import { _electron as electron } from 'playwright';
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { makeWav } from '../../src/main/app/wav-fixture.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: a } = parseArgs({
  options: { exe: { type: 'string' }, mpris: { type: 'boolean' }, sandbox: { type: 'boolean' }, version: { type: 'string' }, name: { type: 'string' } },
});
if (!a.exe) throw new Error('usage: node tools/smoke/run.mjs --exe <installed binary> [--mpris] [--sandbox] [--version x.y.z] [--name label]');
const want = a.version || JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
const label = a.name || (process.platform === 'win32' ? 'nsis' : 'deb');

/** @type {{check: string, ok: boolean, detail?: string}[]} */
const results = [];
const check = (/** @type {string} */ name, /** @type {boolean} */ ok, /** @type {string} */ detail = '') => {
  results.push({ check: name, ok, detail });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  return ok;
};
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
const pc = (/** @type {string[]} */ args) => {
  try {
    return execFileSync('playerctl', args, { encoding: 'utf8', timeout: 8000 }).trim();
  } catch (e) {
    return `error: ${/** @type {any} */ (e).message}`;
  }
};

const profile = mkdtempSync(join(tmpdir(), 'stack-smoke-'));
const song = join(profile, 'Smoke Tone.wav');
writeFileSync(song, makeWav({ seconds: 60 }));
writeFileSync(join(profile, 'settings.json'), JSON.stringify({ library: { _v: 1, firstRun: 'done' } }));
const noSandbox = process.platform === 'linux' && !a.sandbox;

const app = await electron.launch({
  executablePath: a.exe,
  args: [...(noSandbox ? ['--no-sandbox'] : []), song],
  env: { ...process.env, STACK_USER_DATA: profile, STACK_TEST: '1', STACK_AUDIO_SINK: 'none', STACK_LOG_FILE: join(profile, 'smoke.log'), STACK_LOG: 'debug' },
  timeout: 60000,
});
let failed = false;
try {
  const page = await app.firstWindow();
  /** @type {string[]} */
  const errors = [];
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.waitForFunction(() => /** @type {any} */ (window).__stack, null, { timeout: 60000 });
  await page.evaluate(() => /** @type {any} */ (window).__stack.ready);

  const info = await app.evaluate(({ app: x }) => ({ version: x.getVersion(), packaged: x.isPackaged, name: x.getName() }));
  check('the installed app is packaged', info.packaged === true, `${info.name} ${info.version}`);
  check(`version is ${want}`, info.version === want, info.version);

  await page.waitForFunction(() => /** @type {any} */ (window).__stack?.shell?.().state === 'playing', null, { timeout: 30000 }).catch(() => {});
  const st = await page.evaluate(() => /** @type {any} */ (window).__stack.shell());
  check('the file given on the command line is playing', st.state === 'playing' && st.queue.length === 1, `${st.state}, ${st.queue.length} queued`);
  const t0 = await page.evaluate(() => /** @type {any} */ (window).__stack.clock());
  await sleep(1200);
  const t1 = await page.evaluate(() => /** @type {any} */ (window).__stack.clock());
  check('the clock moves (decoder and engine work)', t1 - t0 > 0.6, `${(t1 - t0).toFixed(2)} s in 1.2 s`);

  if (a.mpris) {
    await sleep(500);
    const names = pc(['-l']);
    const me = names.split('\n').find((n) => /chromium|stack/i.test(n)) || '';
    check('MPRIS: the player is listed by playerctl', !!me && !names.startsWith('error'), names.replace(/\n/g, ' '));
    if (me) {
      check('MPRIS: status is Playing', pc(['-p', me, 'status']) === 'Playing', pc(['-p', me, 'status']));
      check('MPRIS: the title is the file', /Smoke Tone/i.test(pc(['-p', me, 'metadata', 'xesam:title'])), pc(['-p', me, 'metadata', 'xesam:title']));
      pc(['-p', me, 'pause']);
      await page.waitForFunction(() => /** @type {any} */ (window).__stack.shell().state !== 'playing', null, { timeout: 8000 }).catch(() => {});
      check('MPRIS: pause from playerctl pauses the app', (await page.evaluate(() => /** @type {any} */ (window).__stack.shell().state)) !== 'playing');
      pc(['-p', me, 'play']);
      await page.waitForFunction(() => /** @type {any} */ (window).__stack.shell().state === 'playing', null, { timeout: 8000 }).catch(() => {});
      check('MPRIS: play from playerctl plays again', (await page.evaluate(() => /** @type {any} */ (window).__stack.shell().state)) === 'playing');
    }
  }

  await page.evaluate(() => /** @type {any} */ (window).__stack.run('about.open'));
  const about = page.locator('.about-page:not([hidden]) .page-box');
  await about.waitFor({ timeout: 10000 });
  const text = String(await about.textContent());
  check('About shows the version', text.includes(`Version ${want}`));
  check('About lists the FFmpeg source offer', text.includes('ffmpeg-7.1.1.tar.xz'));
  await page.evaluate(() => /** @type {any} */ (window).__stack.run('help.open'));
  await page.locator('.help-page:not([hidden]) .page-box').waitFor({ timeout: 10000 });
  check('Help opens (F1)', true);
  check('no console errors or warnings', errors.length === 0, errors.slice(0, 2).join(' | '));
} catch (e) {
  check('the scenario ran to the end', false, String(/** @type {any} */ (e)?.message || e).split('\n')[0]);
} finally {
  const proc = app.process();
  const closed = await Promise.race([app.close().then(() => true), sleep(15000).then(() => false)]).catch(() => false);
  if (!closed && proc.exitCode === null) proc.kill('SIGKILL');
  check('the app quits cleanly', closed);
  failed = results.some((r) => !r.ok);
  const out = join(ROOT, 'artifacts', 'smoke');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, `${label}.json`), JSON.stringify({ exe: a.exe, version: want, results }, null, 2));
  const log = join(profile, 'smoke.log');
  if (failed && existsSync(log)) console.log(readFileSync(log, 'utf8').split('\n').slice(-25).join('\n'));
}
process.exit(failed ? 1 : 0);
