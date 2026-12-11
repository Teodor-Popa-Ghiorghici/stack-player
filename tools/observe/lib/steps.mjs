/* Runs one scenario step against the live app. Returns pass, fail or skip with a note;
   never throws, so one bad step cannot hide the rest of the report. */
import { join } from 'node:path';
import { stepKind, pickCommand, matchState } from './scenario.mjs';

/**
 * @typedef {object} StepCtx
 * @property {import('playwright').ElectronApplication} app
 * @property {import('playwright').Page} page
 * @property {string} dir
 * @property {string[]} shots     screenshot names taken so far
 * @property {boolean} closed
 * @typedef {{status: 'pass' | 'fail' | 'skip', note?: string}} Outcome
 */

/** @param {import('./scenario.mjs').Step} step @param {StepCtx} ctx @returns {Promise<Outcome>} */
export async function runStep(step, ctx) {
  if (ctx.closed) return { status: 'fail', note: 'the app has already quit' };
  try {
    return await exec(step, ctx);
  } catch (e) {
    return { status: 'fail', note: String(/** @type {any} */ (e)?.message || e).split('\n')[0] };
  }
}

/** @param {import('./scenario.mjs').Step} step @param {StepCtx} ctx @returns {Promise<Outcome>} */
async function exec(step, ctx) {
  const { page } = ctx;
  const timeout = step.timeout ?? 5000;
  switch (stepKind(step)) {
    case 'command': {
      const ids = await commandIds(page);
      const id = pickCommand(/** @type {string | string[]} */ (step.command), ids);
      if (!id)
        return step.optional
          ? { status: 'skip', note: 'not registered yet' }
          : { status: 'fail', note: 'command not registered' };
      await page.evaluate(
        ([c, a]) => /** @type {any} */ (window).__stack.run(c, a),
        [id, step.args],
      );
      return { status: 'pass', note: Array.isArray(step.command) ? id : undefined };
    }
    case 'click': {
      const loc = page.locator(`[data-testid="${step.click}"]`);
      if (step.optional && (await loc.count()) === 0)
        return { status: 'skip', note: 'not on screen' };
      await loc.first().click({ timeout });
      return { status: 'pass' };
    }
    case 'key':
      await page.keyboard.press(/** @type {string} */ (step.key));
      return { status: 'pass' };
    case 'wait': {
      const end = Date.now() + timeout;
      /** @type {any} */
      let st = {};
      while (Date.now() < end) {
        st = await page.evaluate(() => /** @type {any} */ (window).__stack.state());
        if (matchState(/** @type {any} */ (step.wait), st)) return { status: 'pass' };
        await page.waitForTimeout(50);
      }
      return {
        status: step.optional ? 'skip' : 'fail',
        note: `timed out; state ${JSON.stringify(st).slice(0, 120)}`,
      };
    }
    case 'screenshot': {
      const name = /** @type {string} */ (step.screenshot);
      if (!/^[\w.-]+$/.test(name)) return { status: 'fail', note: 'name: letters, digits, . - _' };
      await page.screenshot({
        path: join(ctx.dir, `${name}.png`),
        animations: 'disabled',
        caret: 'hide',
      });
      ctx.shots.push(name);
      return { status: 'pass' };
    }
    case 'sleep':
      await page.waitForTimeout(/** @type {number} */ (step.sleep));
      return { status: 'pass' };
    case 'evaluate':
      await page.evaluate(/** @type {string} */ (step.evaluate));
      return { status: 'pass' };
    case 'quit': {
      const closed = new Promise((r) => ctx.app.once('close', () => r(true)));
      page.evaluate(() => /** @type {any} */ (window).__stack.run('app.quit')).catch(() => {});
      const ok = await Promise.race([
        closed,
        new Promise((r) => setTimeout(() => r(false), timeout)),
      ]);
      ctx.closed = !!ok;
      return ok
        ? { status: 'pass' }
        : { status: 'fail', note: `still running after ${timeout} ms` };
    }
  }
  return { status: 'fail', note: 'unknown step' };
}

/** @param {import('playwright').Page} page @returns {Promise<string[]>} */
export const commandIds = (page) =>
  page.evaluate(() => /** @type {any} */ (window).__stack.commandIds?.() ?? []);
