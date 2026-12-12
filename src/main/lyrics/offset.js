/* The per-track offset, saved with the lyrics: in the .lrc file itself ([offset:], which
   other players read too) or, for lyrics inside the audio file, which the app never
   rewrites, in <userData>/lyrics/offsets.json keyed by the audio path. */
import { readFile, writeFile, rename, mkdir, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const OFFSET_LINE = /^[ \t]*\[offset:[ \t]*[+-]?\d+(?:\.\d+)?[ \t]*\][ \t]*$/im;
const TAG_LINE = /^[ \t]*\[[a-z#]+:[^\]\r\n]*\][ \t]*$/i;

/**
 * The LRC text with its [offset:] set to `ms` (LRC sign: positive = sooner); 0 removes the
 * tag. Only that one line changes, so a user's file keeps its layout and other tags.
 * @param {string} text @param {number} ms
 * @returns {string}
 */
export function withOffset(text, ms) {
  const v = Math.round(ms);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const tag = `[offset:${v > 0 ? '+' : ''}${v}]`;
  if (OFFSET_LINE.test(text)) {
    if (v) return text.replace(OFFSET_LINE, tag);
    return text.replace(new RegExp(`${OFFSET_LINE.source}(?:\\r?\\n)?`, 'im'), '');
  }
  if (!v) return text;
  const bom = text.startsWith('﻿') ? '﻿' : '';
  const lines = (bom ? text.slice(1) : text).split(/\r?\n/);
  /* after the header tags ([ti:], [ar:] ...), before the first timed line */
  let at = 0;
  while (at < lines.length && TAG_LINE.test(lines[at])) at++;
  lines.splice(at, 0, tag);
  return bom + lines.join(eol);
}

/** @param {string} file @param {string} text */
export async function writeAtomic(file, text) {
  await mkdir(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, text, 'utf8');
  /* Windows refuses the swap while a scanner or another player holds the file for a moment */
  for (let k = 0; ; k++) {
    try {
      return await rename(tmp, file);
    } catch (e) {
      const code = /** @type {any} */ (e)?.code;
      if (k >= 20 || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) {
        await unlink(tmp).catch(() => {});
        throw e;
      }
      await new Promise((r) => setTimeout(r, 50 * (k + 1)));
    }
  }
}

/** @param {string} storeDir */
const offsetsFile = (storeDir) => join(storeDir, 'offsets.json');

/** @param {string} storeDir @returns {Promise<Record<string, number>>} */
export async function readOffsets(storeDir) {
  try {
    const v = JSON.parse(await readFile(offsetsFile(storeDir), 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

/**
 * @param {{storeDir: string, file?: string, path: string, ms: number}} o
 *   file: the .lrc the lyrics came from; without it the offset goes to offsets.json
 */
export async function saveOffset(o) {
  if (o.file) {
    const text = await readFile(o.file, 'utf8');
    const next = withOffset(text, o.ms);
    if (next !== text) await writeAtomic(o.file, next);
    return;
  }
  const all = await readOffsets(o.storeDir);
  if (Math.round(o.ms)) all[o.path] = Math.round(o.ms);
  else delete all[o.path];
  await writeAtomic(offsetsFile(o.storeDir), JSON.stringify(all, null, 1));
}
