/* Matches a folder of .lrc files (for example one LRCGET filled) to library tracks with
   B06's matcher, plus one rule a moved folder needs: the same base name anywhere in the
   import counts, since the .lrc no longer sits beside its song. Each file goes to one
   track at most. */
import { createLrcIndex, splitPath, DURATION_SLACK } from '../lyrics/match.js';

/** @typedef {import('../lyrics/match.js').LrcCandidate} LrcCandidate */
/** @typedef {{id: string, path: string, artist?: string, title?: string, duration?: number}} ImportTrack */
/** @typedef {{track: ImportTrack, lrc: LrcCandidate, by: 'basename' | 'name' | 'folder' | 'tags'}} ImportMatch */

/**
 * @param {LrcCandidate[]} files
 * @param {ImportTrack[]} tracks
 * @returns {{matches: ImportMatch[], unmatched: LrcCandidate[]}}
 */
export function matchImports(files, tracks) {
  const dirs = [...new Set(files.map((f) => splitPath(f.path).dir))];
  const index = createLrcIndex(files, { lyricsDirs: dirs });
  /** @type {Map<string, LrcCandidate[]>} */
  const byStem = new Map();
  for (const f of files) {
    const { stem, ext } = splitPath(f.path);
    if (ext !== 'lrc') continue;
    const k = stem.toLowerCase();
    byStem.set(k, [...(byStem.get(k) ?? []), f]);
  }
  const byPath = new Map(files.map((f) => [f.path, f]));
  /** @type {Set<string>} */
  const used = new Set();
  /* B06's rules first for every track, so a file beside its own song is not taken by a
     namesake elsewhere; the base name alone is the last resort */
  /** @type {Map<ImportTrack, ImportMatch>} */
  const got = new Map();
  for (const track of tracks) {
    const hit = index.match(track);
    if (!hit || used.has(hit.path)) continue;
    used.add(hit.path);
    got.set(track, { track, lrc: /** @type {LrcCandidate} */ (byPath.get(hit.path)), by: hit.by });
  }
  for (const track of tracks) {
    if (got.has(track)) continue;
    const same = (byStem.get(splitPath(track.path).stem.toLowerCase()) ?? []).find((f) => !used.has(f.path) && lengthOk(track, f));
    if (!same) continue;
    used.add(same.path);
    got.set(track, { track, lrc: same, by: 'name' });
  }
  const matches = tracks.flatMap((t) => (got.has(t) ? [/** @type {ImportMatch} */ (got.get(t))] : []));
  return { matches, unmatched: files.filter((f) => !used.has(f.path)) };
}

/** A base name alone is common ("01 Intro.lrc"): a known length must agree. @param {ImportTrack} t @param {LrcCandidate} f */
const lengthOk = (t, f) => t.duration === undefined || f.length === undefined || Math.abs(t.duration - f.length) <= DURATION_SLACK;
