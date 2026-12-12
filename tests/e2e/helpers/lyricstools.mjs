/* Shared bits of the B15 lyrics-tools specs: a quiet WAV, a fixture album and its AI reply. */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** A quiet 220 Hz tone, 16-bit mono WAV. @param {number} seconds */
export function wav(seconds, rate = 22050) {
  const n = Math.round(seconds * rate);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(1500 * Math.sin((2 * Math.PI * 220 * i) / rate)), 44 + i * 2);
  return b;
}

/** Invented titles; the words below are invented too (fixtures are never real music). */
const TITLES = ['Paper Lanterns', 'Static Harbour', 'Quiet Tide', 'Copper Rain', 'Night Ferry', 'Glass Orchard', 'Low Signal', 'Salt Map', 'Tin Moon', 'Last Pier'];

/**
 * @param {string} dir @param {number} count @param {number} seconds
 * @returns {{id: string, path: string, title: string, artist: string, album: string, trackNo: number, duration: number}[]}
 */
export function album(dir, count, seconds) {
  return TITLES.slice(0, count).map((title, i) => {
    const path = join(dir, `${String(i + 1).padStart(2, '0')} ${title}.wav`);
    writeFileSync(path, wav(seconds));
    return { id: `lt-${i + 1}`, path, title, artist: 'Cobalt Harbour', album: 'Fixture Album', trackNo: i + 1, duration: seconds };
  });
}

const st = (/** @type {number} */ s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(2).padStart(5, '0')}`;
/** @param {number} n @param {number} from */
const lines = (n, from = 1) => Array.from({ length: n }, (_, k) => `[${st(from + k * 1.5)}]invented line ${k + 1}`).join('\n');

/**
 * An AI reply in the shape assistants give: chatter, a fenced block, one entry per song,
 * and the given statuses ('synced', 'late' = a timestamp past the end, 'unsynced',
 * 'instrumental', 'refuse' = left out with an apology).
 * @param {string[]} kinds  one per song, in manifest order (ids S0001 ...)
 * @param {number} seconds
 */
export function aiReply(kinds, seconds) {
  const out = ['Here is what I found.', '```', 'LYRICPACK v1'];
  kinds.forEach((k, i) => {
    const id = `S${String(i + 1).padStart(4, '0')}`;
    if (k === 'refuse') return;
    out.push(`=== id: ${id}`);
    if (k === 'synced') out.push('status: synced', 'source: https://lrclib.net/api/get/1', lines(6));
    if (k === 'late') out.push('status: synced', 'source: none', lines(4), `[${st(seconds + 30)}]past the end`);
    if (k === 'unsynced') out.push('status: unsynced', 'source: none', 'plain invented one', 'plain invented two');
    if (k === 'instrumental') out.push('status: instrumental', 'source: none');
    out.push('=== end');
  });
  out.push('```', "I'm sorry, but I can't provide the lyrics for one of these songs.");
  return out.join('\n');
}
