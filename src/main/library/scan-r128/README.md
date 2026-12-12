# Background loudness scan (B12)

Tracks without gain tags (and measured ones whose file changed: fingerprint) are measured
album by album and stored in library.db `replaygain` with `source = 'scan'` (migration 4
adds `fingerprint`, `lufs`, `scanned`). Reads give them `track.gain` like tagged tracks;
tags found later replace the measured row. Files are written only by `r128Write` (the
user's `loudness.write-tags` command), FLAC only for now (other formats: `unsupported`).

| File | What |
| --- | --- |
| `index.js` | `loudnessMethods(db, {ffmpeg, emit, log, busy})`: r128Scan, r128Stop, r128Status, r128Write |
| `plan.js` | pure: albums to measure, rows to store (album gated over all its blocks) |
| `measure.js`, `worker.js` | our FFmpeg decodes to float stereo (as playback hears it), the B07 meter measures, in a worker thread at low process priority |
| `flac-tags.js` | REPLAYGAIN_* into the Vorbis comment; in place when padding allows, else temp file + rename |

Events: `loudness {done, total, phase: 'scan' | 'done'}`, then `changed`.

It keeps out of the way: the renderer starts it 10 s after the last library change, and
between albums it waits until no other library call came for 1.5 s (`r128Touch`, called by
utility.js), so search-as-you-type never competes with it.

Which meter: FFmpeg's `ebur128` filter is not in our decode-only build; adding it would
mean another filter in the LGPL build. Measured in the cloud container (4 cores) on a
5-minute 44.1 kHz stereo file: our FFmpeg + the B07 meter 0.45 s (about 670x real time);
system FFmpeg 6.1 `ebur128=peak=sample` 1.41 s. The JS meter is faster, so it stays.
Peaks are sample peaks (as rsgain's default); the limiter handles inter-sample overs.
