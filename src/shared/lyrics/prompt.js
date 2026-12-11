/* AI prompt builder for the lyrics workflow (roadmap "The AI prompt workflow"). The text is
   kept exactly as the roadmap shows it; only the manifest changes. Manifest fields come
   from file tags, so they are flattened to one cell each and cannot add lines of their own
   to the prompt. */
import { formatDuration } from './time.js';

/** Songs per prompt: AI replies have length limits. */
export const BATCH_SIZE = 20;

/**
 * @typedef {object} PromptSong
 * @property {string} id        app id, echoed back by the AI ("S0142")
 * @property {string} [artist]
 * @property {string} [title]
 * @property {string} [album]
 * @property {number} [track]
 * @property {number} duration  seconds
 */

const LYRICS_HEAD = `You are helping me fill in lyrics for my offline music player.
For each song in the manifest, search the web for its lyrics.
Prefer time-synced lyrics (LRC) from sources such as LRCLIB.
Match the version by artist, title, album and duration (within 3 seconds).

Reply with ONE block and nothing else, in exactly this format:

LYRICPACK v1
=== id: <id from the manifest>
status: synced | unsynced | instrumental | notfound
source: <URL you used, or none>
<lyrics: LRC lines like [01:23.45] text, or plain lines if unsynced>
=== end

Rules:
- Never invent or guess words. If unsure, use status: notfound.
- Timestamps must increase and stay below the song's duration.
- Keep the original language. Do not translate.
- Keep every song in the manifest, in order.`;

/* "Where to find" mode: asks only for the page of each song's synced lyrics, never the
   text, because many assistants decline to reproduce copyrighted lyrics. */
const SOURCES_HEAD = `You are helping me find time-synced lyrics for my offline music player.
For each song in the manifest, search the web for a page where its time-synced lyrics (LRC)
can be downloaded, such as the song's page on LRCLIB.
Match the version by artist, title, album and duration (within 3 seconds).
Do not write out any lyrics. I only need the address of each page.

Reply with ONE block and nothing else, in exactly this format:

LYRICPACK v1
=== id: <id from the manifest>
status: found | notfound
source: <URL of the page, or none>
=== end

Rules:
- Never invent or guess addresses. If unsure, use status: notfound.
- Keep every song in the manifest, in order.`;

/**
 * @param {PromptSong[]} songs
 * @param {{mode?: 'lyrics' | 'sources', batchSize?: number}} [opts]
 * @returns {string[]}  one prompt per batch, in order
 */
export function buildPrompts(songs, opts = {}) {
  const size = Math.max(1, Math.floor(opts.batchSize ?? BATCH_SIZE));
  const head = opts.mode === 'sources' ? SOURCES_HEAD : LYRICS_HEAD;
  /** @type {string[]} */
  const out = [];
  for (let i = 0; i < songs.length; i += size)
    out.push(`${head}\n\n${manifest(songs.slice(i, i + size))}\n`);
  return out;
}

/**
 * @param {PromptSong[]} songs
 * @returns {string}
 */
export function manifest(songs) {
  const rows = songs.map((s) =>
    [
      safeId(s.id),
      cell(s.artist),
      cell(s.title),
      cell(s.album),
      Number.isFinite(s.track) ? String(s.track) : '',
      formatDuration(Number.isFinite(s.duration) ? s.duration : 0),
    ].join(' | '),
  );
  return ['MANIFEST', 'id | artist | title | album | track | duration', ...rows].join('\n');
}

/**
 * Ids are the app's own, but the reply parser matches them literally, so keep them simple.
 * @param {string} id
 * @returns {string}
 */
export const safeId = (id) =>
  String(id ?? '')
    .replace(/[^A-Za-z0-9_.-]/g, '')
    .slice(0, 40);

/**
 * One manifest cell: no line breaks, no column separators, no block markers.
 * @param {string | undefined} s
 * @returns {string}
 */
function cell(s) {
  return String(s ?? '')
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\|/g, '/')
    .replace(/={3,}/g, '=')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}
