/* The listening log out of the app: ListenBrainz's import payload, so the file can be
   handed to their importer or any tool that reads it. Written locally only; the app never
   sends it anywhere. Also the small shaping the year-in-review page needs. */

/**
 * @typedef {{at: number, ms: number, title: string, artist: string, album: string,
 *   duration: number, trackNo?: number | null, discNo?: number | null, path?: string}} PlayRow
 */

/** @param {PlayRow[]} rows newest or oldest first; kept in that order */
export function toListenBrainz(rows) {
  return {
    listen_type: 'import',
    payload: rows.map((r) => ({
      listened_at: Math.floor(r.at / 1000),
      track_metadata: {
        artist_name: r.artist || '',
        track_name: r.title || '',
        ...(r.album ? { release_name: r.album } : {}),
        additional_info: {
          ...(r.duration > 0 ? { duration_ms: Math.round(r.duration * 1000) } : {}),
          ...(r.trackNo ? { tracknumber: r.trackNo } : {}),
          ...(r.discNo ? { discnumber: r.discNo } : {}),
          media_player: 'The Stack',
          submission_client: 'The Stack',
        },
      },
    })),
  };
}

/** Twelve months, January first, zeros where nothing played.
 * @param {{month: number, ms: number, plays: number}[]} rows month 1..12 */
export function months(rows) {
  const out = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, ms: 0, plays: 0 }));
  for (const r of rows) if (r.month >= 1 && r.month <= 12) out[r.month - 1] = { month: r.month, ms: r.ms, plays: r.plays };
  return out;
}

/** The start and end (ms, local time) of a calendar year. @param {number} year */
export const yearSpan = (year) => ({ from: new Date(year, 0, 1).getTime(), to: new Date(year + 1, 0, 1).getTime() });
