/* settings.json on disk. Writes go to a temp file then rename, so a crash mid-write
   never leaves a half file. A corrupt file is kept aside and replaced by defaults. */
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';

/** @param {string} file @returns {Record<string, unknown>} */
export function readSettingsFile(file) {
  if (!existsSync(file)) return {};
  try {
    const v = JSON.parse(readFileSync(file, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    try {
      renameSync(file, `${file}.corrupt-${Date.now()}`);
    } catch {
      /* nothing more to save */
    }
    return {};
  }
}

/** @param {string} file @param {Record<string, unknown>} all */
export function writeSettingsFile(file, all) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(all, null, 2));
  renameSync(tmp, file);
}
