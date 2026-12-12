/* CPU while paused on every screen, and while playing (B23). The budget is the paused one;
   playing is measured so the lyrics panel and the face cannot quietly get more expensive. */
import { pickCommand } from '../observe/lib/scenario.mjs';
import { commandIds } from '../observe/lib/steps.mjs';
import { PLAY } from './probes.mjs';

/** @typedef {import('playwright').Page} Page @typedef {import('playwright').ElectronApplication} App */

/** Share of one core all Chromium processes of the app used over `seconds`. @param {App} app @param {number} seconds */
export async function cpuOver(app, seconds) {
  const sample = () =>
    app.evaluate(({ app: a }) => a.getAppMetrics().reduce((s, m) => s + m.cpu.percentCPUUsage, 0));
  await sample();
  await new Promise((r) => setTimeout(r, seconds * 1000));
  return sample();
}

/** @param {Page} page @param {string} id @param {unknown} [args] */
const run = (page, id, args) =>
  page.evaluate(([c, a]) => /** @type {any} */ (window).__stack.run(c, a), [id, args]);
/** @param {Page} page @param {boolean} on */
const playing = async (page, on) => {
  const ids = await commandIds(page);
  const now = await page.evaluate(() => /** @type {any} */ (window).__stack.state().engine === 'playing');
  if (now === on) return;
  const cmd = on ? pickCommand(PLAY, ids) : pickCommand(['player.pause', 'player.toggle'], ids);
  if (cmd) await run(page, cmd);
};

/**
 * Paused on the face, the lyrics layout and the library, then playing on the face and with
 * lyrics. Returns the paused worst case (the budget) and the playing figures.
 * @param {Page} page @param {App} app @param {number} seconds
 */
export async function cpuStates(page, app, seconds) {
  /** @type {Record<string, number>} */
  const at = {};
  await page.evaluate(async () => void (await /** @type {any} */ (window).__stack.layout));
  const settle = (/** @type {number} */ ms = 2500) => page.waitForTimeout(ms);
  await playing(page, false);
  await run(page, 'layout.preset', 'hifi-rack');
  await settle();
  at['face paused'] = await cpuOver(app, seconds);
  await run(page, 'lyrics.show');
  await settle();
  at['lyrics paused'] = await cpuOver(app, seconds);
  await run(page, 'library.show-player').catch(() => {});
  await run(page, 'library.show', 'albums').catch(() => {});
  await settle();
  at['library paused'] = await cpuOver(app, seconds);
  await run(page, 'layout.preset', 'hifi-rack');
  await playing(page, true);
  await settle(1500);
  at['face playing'] = await cpuOver(app, seconds);
  await run(page, 'lyrics.show');
  await settle(1500);
  at['lyrics playing'] = await cpuOver(app, seconds);
  await playing(page, false);
  return at;
}

/** @param {Record<string, number>} at @returns {{idle: import('./lib/budgets.mjs').Probe, playing: import('./lib/budgets.mjs').Probe}} */
export function summarise(at) {
  const f = (/** @type {string[]} */ ks) => ks.map((k) => `${k.replace(' paused', '').replace(' playing', '')} ${at[k].toFixed(1)}`).join(', ');
  const paused = ['face paused', 'lyrics paused', 'library paused'];
  const play = ['face playing', 'lyrics playing'];
  return {
    idle: { value: Math.max(...paused.map((k) => at[k])), note: `paused, all processes: ${f(paused)}` },
    playing: { value: Math.max(...play.map((k) => at[k])), note: `playing: ${f(play)}` },
  };
}
