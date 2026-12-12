/* Shell guarantees: offline (nothing leaves the machine, proven by Chromium's own
   network log), fixed origin, sandbox, CSP, navigation lock, persistence. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { launch, newProfile, readLog } from './helpers.mjs';

/** Hosts that appear in a Chromium net-log, minus loopback. @param {string} file */
function outboundHosts(file) {
  const log = JSON.parse(readFileSync(file, 'utf8'));
  const hosts = new Set();
  for (const e of log.events || []) {
    const p = e.params || {};
    for (const k of ['url', 'original_url']) {
      if (typeof p[k] !== 'string') continue;
      try {
        const u = new URL(p[k]);
        if (/^(https?|wss?|ftp):$/.test(u.protocol)) hosts.add(u.host);
      } catch {
        /* not a URL */
      }
    }
    if (typeof p.host === 'string') hosts.add(p.host.replace(/^\w+:\/\//, ''));
  }
  return [...hosts].filter((h) => !/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(h));
}

test('offline, sandboxed, locked to stack://app/, settings persist', async () => {
  const profile = newProfile();
  const netlog = join(profile, 'net.json');
  let { app, page, logFile } = await launch({
    profile,
    args: [`--log-net-log=${netlog}`, '--net-log-capture-mode=Everything'],
  });
  try {
    assert.match(page.url(), /^stack:\/\/app\/src\/renderer\/index\.html$/);
    assert.ok(await page.evaluate(() => isSecureContext), 'secure context');

    const sec = await page.evaluate(() => ({
      require: typeof (/** @type {any} */ (window).require),
      process: typeof (/** @type {any} */ (window).process),
      bridge: Object.keys(/** @type {any} */ (window).stack)
        .sort()
        .join(','),
      frozen: Object.isFrozen(/** @type {any} */ (window).stack),
    }));
    assert.equal(sec.require, 'undefined');
    assert.equal(sec.process, 'undefined');
    assert.equal(sec.bridge, 'a11y,decode,dialog,keys,labels,layout,library,log,lyrics,lyricstools,mini,output,platform,playlists,quit,settings,shell,testMode,theme,version');
    assert.equal(sec.bridge, 'a11y,decode,dialog,keys,labels,layout,library,log,looks,lyrics,lyricstools,mini,platform,playlists,quit,settings,shell,testMode,theme,version');
    assert.ok(sec.frozen);

    const csp = await page.evaluate(async () =>
      (await fetch('index.html')).headers.get('content-security-policy'),
    );
    assert.match(csp || '', /script-src 'self'/);
    assert.doesNotMatch(csp || '', /unsafe-eval/);
    for (const p of ['../../electron/main.js', '../../package.json', '../main/settings/store.js'])
      assert.equal(
        await page.evaluate(async (u) => (await fetch(u)).status, p),
        404,
        `${p} not served`,
      );
    assert.ok(
      await page.evaluate(async () => (await fetch('../../locales/en/app.json')).ok),
      'locales served',
    );

    /* an attempt to reach the network is cancelled in the main process */
    const fetched = await page.evaluate(() =>
      fetch('https://example.com/').then(
        () => 'reached',
        () => 'blocked',
      ),
    );
    assert.equal(fetched, 'blocked');
    /* a request from the main process side skips the page's CSP: the session filter must catch it */
    const fromMain = await app.evaluate(({ net }) =>
      net.fetch('https://example.com/').then(
        () => 'reached',
        () => 'blocked',
      ),
    );
    assert.equal(fromMain, 'blocked');
    await page
      .evaluate(() => {
        location.href = 'https://example.com/';
      })
      .catch(() => {});
    await page.waitForTimeout(300);
    assert.match(page.url(), /^stack:\/\/app\//, 'navigation off the origin is blocked');
    assert.equal(
      await page.evaluate(() => window.open('https://example.com/') === null),
      true,
      'window.open denied',
    );
    assert.equal(app.windows().length, 1);

    await page.evaluate(() =>
      /** @type {any} */ (window).stack.settings.save({
        app: { _v: 1, lang: 'en' },
        canary: { ok: 1 },
      }),
    );
  } finally {
    await app.close();
  }

  const hosts = outboundHosts(netlog);
  assert.deepEqual(
    hosts.filter((h) => h !== 'example.com' && h !== 'example.com:443'),
    [],
    'no outbound hosts',
  );
  const log = readLog(logFile);
  assert.ok(
    log.some((l) => l.msg === 'blocked outbound request'),
    'the block was logged',
  );
  /* example.com appears in the net-log only as the URL our tests tried and the app
     cancelled (both fetches above came back 'blocked'); nothing else may appear */
  const n = JSON.parse(readFileSync(netlog, 'utf8')).events.length;
  assert.ok(n > 10, `the net-log was recorded (${n} events)`);

  assert.ok(existsSync(join(profile, 'window.json')), 'window state written on close');
  ({ app, page } = await launch({ profile }));
  try {
    const back = await page.evaluate(() => /** @type {any} */ (window).stack.settings.load());
    assert.deepEqual(back.canary, { ok: 1 }, 'settings survive a relaunch');
  } finally {
    await app.close();
  }
});
