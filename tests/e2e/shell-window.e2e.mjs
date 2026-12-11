/* B01: frameless window with its title bar, close-to-tray, window state per display. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, newProfile, closeApp, readLog } from './helpers.mjs';

test(
  'frameless + close-to-tray: title bar shown, closing hides instead of quitting',
  { timeout: 90000 },
  async () => {
    const profile = newProfile();
    writeFileSync(
      join(profile, 'settings.json'),
      JSON.stringify({ app: { _v: 2, frame: 'frameless', closeToTray: true }, library: { _v: 1, firstRun: 'done' } }),
    );
    const { app, page, consoleErrors, logFile } = await launch({ profile });
    try {
      await page.waitForSelector('.shell-titlebar button[data-command="shell.close"]');
      const frameless = await app.evaluate(({ BrowserWindow }) => {
        const w = BrowserWindow.getAllWindows()[0];
        return { visible: w.isVisible(), bounds: w.getBounds() };
      });
      assert.equal(frameless.visible, true);
      await page.click('.shell-titlebar button[data-command="shell.close"]');
      await page.waitForTimeout(500);
      const after = await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().map((w) => w.isVisible()),
      );
      assert.deepEqual(after, [false], 'window hidden, app still running');
      assert.deepEqual(consoleErrors, []);
    } finally {
      /* close-to-tray is on, so quit through the app; the window close alone only hides */
      void app.evaluate(({ app }) => setTimeout(() => app.quit(), 50)).catch(() => {});
      const res = await closeApp(app);
      if (res !== 'closed') console.error(readLog(logFile).slice(-15));
      assert.equal(res, 'closed', 'quit with close-to-tray on exits the app');
    }
  },
);

test('window geometry and maximized state are saved per display', { timeout: 90000 }, async () => {
  const profile = newProfile();
  const one = await launch({ profile });
  await one.app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0];
    w.setBounds({ x: 40, y: 40, width: 900, height: 600 });
  });
  await one.page.waitForTimeout(200);
  /* without a window manager (xvfb in CI) maximize is a no-op; compare with what the
     window reports rather than assume */
  const max = await one.app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0];
    w.maximize();
    return new Promise((r) => setTimeout(() => r(w.isMaximized()), 300));
  });
  assert.equal(await closeApp(one.app), 'closed');
  const saved = JSON.parse(readFileSync(join(profile, 'window.json'), 'utf8'));
  assert.equal(saved.v, 2);
  const entry = saved.byDisplay[saved.last];
  assert.equal(entry.maximized, max);
  assert.deepEqual([entry.width, entry.height], [900, 600], 'windowed size kept under maximize');
  const two = await launch({ profile });
  try {
    const st = await two.app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows()[0];
      return new Promise((r) => setTimeout(() => r({ max: w.isMaximized() }), 300));
    });
    assert.deepEqual(st, { max });
  } finally {
    await closeApp(two.app);
  }
});
