/* Files a run leaves behind: logs split by kind, and screenshots compared with their
   baselines (diff images beside them). */
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodePng, encodePng } from './png.mjs';
import { diffImages } from './diff.mjs';

/**
 * Writes main.log, ipc.jsonl and console.jsonl. Returns error lines from the app log
 * (main process, preload and forwarded renderer errors).
 * @param {string} dir @param {string} logFile @param {object[]} consoleEntries
 */
export function writeLogs(dir, logFile, consoleEntries) {
  const text = existsSync(logFile) ? readFileSync(logFile, 'utf8') : '';
  writeFileSync(join(dir, 'main.log'), text);
  /** @type {any[]} */
  const lines = text
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return { lvl: 'info', src: '?', msg: l };
      }
    });
  const ipc = lines.filter((l) => typeof l.src === 'string' && l.src.startsWith('ipc'));
  writeFileSync(
    join(dir, 'ipc.jsonl'),
    ipc.map((l) => JSON.stringify(l)).join('\n') + (ipc.length ? '\n' : ''),
  );
  writeFileSync(
    join(dir, 'console.jsonl'),
    consoleEntries.map((c) => JSON.stringify(c)).join('\n') + (consoleEntries.length ? '\n' : ''),
  );
  return lines
    .filter((l) => l.lvl === 'error')
    .map((l) =>
      l.src === 'renderer' ? String(l.msg) : `${l.src}: ${l.msg}${l.err ? ` ${l.err}` : ''}`,
    );
}

/**
 * @param {string} dir       run folder holding <name>.png
 * @param {string[]} shots
 * @param {string} baseDir   tests/baselines/<platform>/<scenario>
 * @param {{update: boolean, threshold: number}} o
 * @returns {import('./report.mjs').DiffResult[]}
 */
export function compareBaselines(dir, shots, baseDir, o) {
  /** @type {import('./report.mjs').DiffResult[]} */
  const out = [];
  for (const name of shots) {
    const shot = join(dir, `${name}.png`);
    const base = join(baseDir, `${name}.png`);
    if (o.update) {
      mkdirSync(baseDir, { recursive: true });
      copyFileSync(shot, base);
      out.push({ name, status: 'updated' });
      continue;
    }
    if (!existsSync(base)) {
      out.push({ name, status: 'new' });
      continue;
    }
    let d;
    try {
      d = diffImages(decodePng(readFileSync(base)), decodePng(readFileSync(shot)), {
        threshold: o.threshold,
      });
    } catch (e) {
      out.push({
        name,
        status: 'changed',
        note: `cannot compare: ${/** @type {any} */ (e)?.message}`,
      });
      continue;
    }
    if (!d.pass) {
      mkdirSync(join(dir, 'diff'), { recursive: true });
      writeFileSync(join(dir, 'diff', `${name}.png`), encodePng(d.image));
    }
    out.push({ name, status: d.pass ? 'same' : 'changed', ratio: d.ratio });
  }
  return out;
}
