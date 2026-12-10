/* JSON-lines log. One line per event: {t, lvl, src, msg, ...data}. Goes to
   <userData>/logs/stack.log, and also to $STACK_LOG_FILE when set (tests read that). */
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** @typedef {'debug' | 'info' | 'warn' | 'error'} Level */
const ORDER = { debug: 0, info: 1, warn: 2, error: 3 };

/** @type {string[]} */
let files = [];
/** @type {Level} */
let min = 'info';

/** @param {string} dir */
export function initLog(dir) {
  files = [join(dir, 'stack.log')];
  if (process.env.STACK_LOG_FILE) files.push(process.env.STACK_LOG_FILE);
  const env = process.env.STACK_LOG;
  if (env === 'debug' || env === 'info' || env === 'warn') min = env;
  for (const f of files) {
    try {
      mkdirSync(dirname(f), { recursive: true });
    } catch {
      /* the write below reports nothing either; logging must never crash the app */
    }
  }
}

/**
 * @param {Level} lvl
 * @param {string} src  where it came from: main, renderer, preload, ipc:<area>
 * @param {string} msg
 * @param {Record<string, unknown>} [data]
 */
export function log(lvl, src, msg, data) {
  if ((ORDER[lvl] ?? 1) < ORDER[min]) return;
  const line = JSON.stringify({ t: new Date().toISOString(), lvl, src, msg, ...data }) + '\n';
  for (const f of files) {
    try {
      appendFileSync(f, line);
    } catch {
      /* see initLog */
    }
  }
  if (!files.length && lvl === 'error') console.error(line);
}

/** Maps Chromium console levels to ours. @param {string} level @returns {Level} */
export const consoleLevel = (level) =>
  level === 'error' ? 'error' : level === 'warning' ? 'warn' : level === 'debug' ? 'debug' : 'info';
