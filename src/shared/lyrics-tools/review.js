/* The review screen's rows: what each song's entry holds, whether it is saved by default,
   and its problems as i18n keys (B06 reports them as English strings for logs). */

/** @typedef {import('../lyrics/reply.js').ReplyResult} ReplyResult */
/** @typedef {import('../lyrics/reply.js').SongResult} SongResult */
/** @typedef {import('../../contracts/lyrics.js').LyricDoc} LyricDoc */
/** @typedef {'synced' | 'unsynced' | 'instrumental' | 'notfound' | 'found' | 'problems'} Category */
/** @typedef {{key: string, params?: Record<string, string | number>}} Problem */
/**
 * @typedef {object} ReviewRow
 * @property {string} id
 * @property {Category} category
 * @property {SongResult['status']} status
 * @property {LyricDoc | null} doc
 * @property {string | null} source
 * @property {Problem[]} problems
 * @property {boolean} save      ticked for saving
 * @property {boolean} canSave   holds lyrics that can be saved
 * @property {number} offset     seconds, LRC sign (positive = sooner)
 */

/** Order of the review's groups. */
export const CATEGORIES = /** @type {const} */ (['synced', 'unsynced', 'instrumental', 'notfound', 'found', 'problems']);

/* exact messages from src/shared/lyrics/reply.js and reply-check.js */
const EXACT = /** @type {Record<string, string>} */ ({
  'no LYRICPACK block found': 'noBlock',
  'no songs in the LYRICPACK block': 'noSongs',
  'LYRICPACK header missing': 'noHeader',
  'reply cut off': 'cut',
  'id not in the manifest': 'unknownId',
  'listed twice': 'twice',
  'not in the reply': 'missing',
  'status missing': 'noStatus',
  'entry not finished (reply cut off?)': 'unfinished',
  'lyrics given where only a source was asked': 'lyricsForSource',
  'found but no source': 'noSource',
  'no lyrics in the entry': 'empty',
  'no timestamps, kept as unsynced': 'noStamps',
  'source is not a web address': 'badSource',
  'lines without a timestamp ignored': 'untimed',
  'more problems not shown': 'more',
});
/* "line 4: bad timestamp" from the LRC parser */
const LINE = /** @type {Record<string, string>} */ ({
  'tag not closed': 'lineTag',
  'translation without a line': 'lineTr',
  'bad offset': 'lineOffset',
  'bad length': 'lineLength',
  'bad timestamp': 'lineStamp',
  'out of order': 'lineOrder',
});

/**
 * @param {string} msg
 * @returns {Problem}
 */
export function problemKey(msg) {
  const s = String(msg);
  if (EXACT[s]) return { key: `lyricstools:problem.${EXACT[s]}` };
  let m = /^(\d+) timestamps? past the end of the song$/.exec(s);
  if (m) return { key: 'lyricstools:problem.late', params: { count: Number(m[1]) } };
  m = /^unknown status "(.*)"$/.exec(s);
  if (m) return { key: 'lyricstools:problem.status', params: { status: m[1] } };
  m = /^lyrics given for (\w+)$/.exec(s);
  if (m) return { key: 'lyricstools:problem.lyricsFor', params: { status: m[1] } };
  m = /^too many lines, kept (\d+)$/.exec(s);
  if (m) return { key: 'lyricstools:problem.tooMany', params: { count: Number(m[1]) } };
  m = /^line (\d+): (.*)$/.exec(s);
  if (m) return { key: `lyricstools:problem.${LINE[m[2]] || 'lineOther'}`, params: { line: Number(m[1]) } };
  return { key: 'lyricstools:problem.other' };
}

/**
 * @param {SongResult} r
 * @returns {Category}
 */
export function categoryOf(r) {
  /* a song the reply left out is a refusal or a skip: for the listener it was not found */
  if (r.status === 'missing') return 'notfound';
  if (!r.ok && r.status !== 'notfound') return 'problems';
  return r.status;
}

/**
 * @param {ReplyResult} result
 * @returns {ReviewRow[]}
 */
export function reviewRows(result) {
  return result.songs.map((r) => {
    const category = categoryOf(r);
    const canSave = !!r.doc && r.doc.lines.length > 0;
    return {
      id: r.id,
      category,
      status: r.status,
      doc: r.doc,
      source: r.source,
      problems: r.problems.map(problemKey),
      save: canSave && (category === 'synced' || category === 'unsynced'),
      canSave,
      offset: 0,
    };
  });
}

/**
 * How many rows fall in each group.
 * @param {ReviewRow[]} rows
 * @returns {Record<Category, number>}
 */
export function countRows(rows) {
  /** @type {Record<Category, number>} */
  const c = { synced: 0, unsynced: 0, instrumental: 0, notfound: 0, found: 0, problems: 0 };
  for (const r of rows) c[r.category]++;
  return c;
}
