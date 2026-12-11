/* Launches the real app for e2e specs: a throwaway profile, the test hook on, logs
   to a file the spec can read. STACK_EXE=<packaged binary> runs the same specs
   against a built app. On Linux as root or in CI the Chromium sandbox is disabled
   for the test run only (containers cannot set up its namespaces). */
import { _electron as electron } from 'playwright';
import { mkdtempSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const EXE = process.env.STACK_EXE;
const noSandbox = process.platform === 'linux' && (process.getuid?.() === 0 || !!process.env.CI);

export function newProfile() {
  return mkdtempSync(join(tmpdir(), 'stack-e2e-'));
}

/**
 * @param {{profile?: string, args?: string[], env?: Record<string, string>, firstRun?: boolean}} [o]
 */
export async function launch(o = {}) {
  const profile = o.profile || newProfile();
  /* B10: a new profile skips "Where is your music?" unless the spec asks for it */
  const settings = join(profile, 'settings.json');
  if (!o.firstRun && !existsSync(settings)) writeFileSync(settings, JSON.stringify({ library: { _v: 1, firstRun: 'done' } }));
  const logFile = join(profile, 'e2e.log');
  const app = await electron.launch({
    ...(EXE ? { executablePath: EXE } : {}),
    args: [...(EXE ? [] : [ROOT]), ...(noSandbox ? ['--no-sandbox'] : []), ...(o.args || [])],
    env: {
      ...process.env,
      STACK_USER_DATA: profile,
      STACK_TEST: '1',
      STACK_LOG_FILE: logFile,
      STACK_LOG: 'debug',
      ...o.env,
    },
  });
  const page = await app.firstWindow();
  /** @type {string[]} */
  const consoleErrors = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => consoleErrors.push(e.message));
  await page.waitForFunction(() => /** @type {any} */ (window).__stack, null, { timeout: 30000 });
  await page.evaluate(() => /** @type {any} */ (window).__stack.ready);
  return { app, page, profile, logFile, consoleErrors };
}

/** @param {string} file @returns {any[]} */
export function readLog(file) {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

/* B01: a second app process outside Playwright (single-instance specs) */
export const SANDBOX_ARGS = noSandbox ? ['--no-sandbox'] : [];
export const APP_EXE = EXE;
/** Folder where a "portable" marker is looked for: beside the packaged exe, or the repo root. */
export const PORTABLE_BASE = EXE ? dirname(EXE) : ROOT;

/** Closes the app, and kills it if it has not exited within ms: a hung quit then fails
 * one spec instead of stalling the whole run. @param {import('playwright').ElectronApplication} app */
export async function closeApp(app, ms = 15000) {
  const proc = app.process();
  let timer;
  const timedOut = new Promise((r) => (timer = setTimeout(() => r('timeout'), ms)));
  const res = await Promise.race([app.close().then(() => 'closed'), timedOut]).catch(() => 'error');
  clearTimeout(timer);
  if (res !== 'closed' && proc.exitCode === null) proc.kill('SIGKILL');
  return res;
}
