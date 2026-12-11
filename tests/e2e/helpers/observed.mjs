/* Launch for the observe and perf harnesses (and any spec that wants artifacts): the
   e2e launch plus a pre-seeded profile, a fixed window size, and a full console record. */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, newProfile } from '../helpers.mjs';

/**
 * @typedef {{t: number, type: string, text: string, at?: string}} ConsoleEntry
 * @param {{
 *   settings?: Record<string, Record<string, unknown>>,
 *   size?: {width: number, height: number},
 *   args?: string[],
 *   env?: Record<string, string>,
 * }} [o]
 */
export async function launchObserved(o = {}) {
  const profile = newProfile();
  if (o.settings && Object.keys(o.settings).length) {
    mkdirSync(profile, { recursive: true });
    writeFileSync(join(profile, 'settings.json'), JSON.stringify(o.settings, null, 2));
  }
  const t0 = performance.now();
  const r = await launch({
    profile,
    args: o.args,
    env: { STACK_AUDIO_SINK: 'none', STACK_LOG: process.env.STACK_LOG || 'info', ...o.env },
  });
  const launchToReadyMs = Math.round(performance.now() - t0);
  /** @type {ConsoleEntry[]} */
  const console = [];
  /** @type {string[]} */
  const errors = [];
  r.page.on('console', (m) => {
    const loc = m.location();
    console.push({
      t: Date.now(),
      type: m.type(),
      text: m.text(),
      at: loc.url ? `${loc.url}:${loc.lineNumber}` : undefined,
    });
    if (m.type() === 'error') errors.push(m.text());
  });
  r.page.on('pageerror', (e) => {
    console.push({ t: Date.now(), type: 'pageerror', text: String(e.stack || e.message) });
    errors.push(e.message);
  });
  if (o.size) {
    await r.app.evaluate(({ BrowserWindow }, s) => {
      const w = BrowserWindow.getAllWindows()[0];
      if (w.isFullScreen()) w.setFullScreen(false);
      w.setContentSize(s.width, s.height);
    }, o.size);
    await r.page
      .waitForFunction((s) => innerWidth === s.width && innerHeight === s.height, o.size, {
        timeout: 3000,
      })
      .catch(() => {});
  }
  return { ...r, launchToReadyMs, console, errors };
}
