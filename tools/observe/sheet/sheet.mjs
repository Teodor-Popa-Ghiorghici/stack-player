/* Builds contact-sheet.png in a run folder by starting sheet/main.cjs in its own
   Electron process (the app's window is locked to stack://, this one reads files). */
import { writeFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sheetHtml } from './html.mjs';

const MAIN = join(dirname(fileURLToPath(import.meta.url)), 'main.cjs');

/**
 * @param {string} dir   run folder
 * @param {string} title
 * @param {{file: string, caption: string, flag?: string}[]} shots   file is relative to dir
 * @returns {string | null}  path of the PNG, or null when it could not be made
 */
export function makeSheet(dir, title, shots) {
  const html = join(dir, 'contact-sheet.html');
  const out = join(dir, 'contact-sheet.png');
  writeFileSync(
    html,
    sheetHtml({
      title,
      items: shots.map((s) => ({ ...s, src: pathToFileURL(join(dir, s.file)).href })),
    }),
  );
  const electron = /** @type {string} */ (createRequire(import.meta.url)('electron'));
  const noSandbox = process.platform === 'linux' && (process.getuid?.() === 0 || !!process.env.CI);
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const r = spawnSync(electron, [...(noSandbox ? ['--no-sandbox'] : []), MAIN, html, out], {
    env,
    encoding: 'utf8',
    timeout: 60000,
  });
  if (r.status !== 0 || !existsSync(out)) {
    console.error(`observe: contact sheet failed (${r.status}): ${r.stderr || r.error}`);
    return null;
  }
  return out;
}
