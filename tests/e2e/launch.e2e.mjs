import { test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, readLog } from './helpers.mjs';

test('the app launches, the test hook is ready, no console errors', async () => {
  const { app, page, logFile, consoleErrors } = await launch();
  try {
    const st = await page.evaluate(() => /** @type {any} */ (window).__stack.state());
    assert.equal(st.engine, 'idle');
    assert.equal(st.lang, 'en');
    assert.equal(st.title, 'The Stack');
    assert.match((await page.textContent('h1')) || '', /The Stack/);
    assert.ok(st.commands >= 1, 'app commands registered');
    const perf = await page.evaluate(() => /** @type {any} */ (window).__stack.perf());
    assert.ok(perf.marks['stack:ready'] > 0);
    await page.waitForTimeout(300);
    assert.deepEqual(consoleErrors, []);
    const log = readLog(logFile);
    assert.ok(
      log.some((l) => l.src === 'main' && l.msg === 'start'),
      'main logged start',
    );
    assert.ok(
      log.some((l) => l.src === 'renderer' && l.msg === 'ready'),
      'renderer log forwarded',
    );
    assert.deepEqual(
      log.filter((l) => l.lvl === 'error'),
      [],
    );
  } finally {
    await app.close();
  }
});
