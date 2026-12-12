/* Batch tag editor (B26): what a batch change does to each file, before anything is written.
   A change sets fields to a value; '' removes the field; a field left out is kept. Track
   numbers may be '#' (1, 2, 3 ... in the order given) and '#/#' (with the total). Only the
   formats the writer knows are written; the rest show as "not supported". */

export const FIELDS = ['title', 'artist', 'album', 'albumArtist', 'trackNo', 'discNo', 'year', 'genre', 'composer'];
/** @typedef {'flac' | 'mp3'} TagFormat */
/** @typedef {Partial<Record<string, string>>} Change */
/** @typedef {{id: string, path: string, values: Record<string, string>}} PlanInput */
/** @typedef {{id: string, path: string, format: TagFormat | null, set: Record<string, string>, diff: {field: string, from: string, to: string}[]}} PlanRow */

/** @param {string} path @returns {TagFormat | null} */
export function formatOf(path) {
  const ext = path.toLowerCase().split('.').pop();
  return ext === 'flac' ? 'flac' : ext === 'mp3' ? 'mp3' : null;
}

/** @param {PlanInput[]} tracks @param {Change} change @returns {PlanRow[]} */
export function planChanges(tracks, change) {
  const total = tracks.length;
  return tracks.map((t, i) => {
    /** @type {Record<string, string>} */
    const set = {};
    for (const f of FIELDS) {
      const v = change[f];
      if (v == null) continue;
      let to = String(v).trim();
      if (f === 'trackNo' && to === '#') to = String(i + 1);
      else if (f === 'trackNo' && to === '#/#') to = `${i + 1}/${total}`;
      set[f] = to;
    }
    const diff = Object.entries(set)
      .map(([field, to]) => ({ field, from: String(t.values[field] ?? ''), to }))
      .filter((d) => d.from !== d.to);
    return { id: t.id, path: t.path, format: formatOf(t.path), set, diff };
  });
}

/** Rows that will change a file. @param {PlanRow[]} rows */
export const writable = (rows) => rows.filter((r) => r.format && r.diff.length);
