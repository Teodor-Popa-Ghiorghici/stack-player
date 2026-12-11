/* B05 acceptance: the tag readers against every tag fixture of B04
   (tools/fixtures/sets/tags.mjs), built fresh into a temp folder. Needs ffmpeg, so it is
   skipped where ffmpeg is missing (Windows CI); Linux CI and cloud sessions run it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFileTags } from './read-file.js';
import { build, FULL } from '../../../tools/fixtures/sets/tags.mjs';

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const FIELDS = ['title', 'artist', 'album', 'albumArtist', 'trackNo', 'trackTotal', 'discNo', 'discTotal', 'genre', 'composer', 'conductor', 'bpm', 'key', 'mood', 'comment', 'label', 'isrc', 'compilation'];
const SORTS = /** @type {const} */ ([['artistSort', 'artist'], ['albumSort', 'album'], ['albumArtistSort', 'albumArtist'], ['titleSort', 'title']]);

test('every B04 tag fixture reads back its full tag model', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'stack-b04-'));
  try {
    const m = await build(dir);
    for (const [name, info] of Object.entries(m.files)) {
      const { result } = await readFileTags(join(dir, name), true);
      assert.ok(result, `${name} readable`);
      const t = result.tags;
      const missing = /** @type {string[]} */ (/** @type {any} */ (info).missing || []);
      const sidecar = name.startsWith('sidecar') || name.startsWith('enhanced');
      for (const f of FIELDS) {
        if (missing.includes(f)) continue;
        const want = f === 'title' && sidecar ? `${FULL.title} (${name.split('.')[0]})` : /** @type {any} */ (FULL)[f];
        assert.deepEqual(/** @type {any} */ (t)[f], want, `${name} ${f}`);
      }
      assert.equal(t.year, 2019, `${name} year`);
      if (!missing.includes('sort names'))
        for (const [k, s] of SORTS) if (!(sidecar && k === 'titleSort')) assert.equal(t.sort[s], FULL[k], `${name} ${k}`);
      if (!missing.includes('replayGain')) assert.deepEqual(t.gain, FULL.replayGain, `${name} ReplayGain`);
      if (!sidecar) assert.equal(t.lyrics.text?.replace(/\r\n/g, '\n').trim(), FULL.lyrics?.trim(), `${name} lyrics`);
      if (name === 'full.mp3') assert.deepEqual(t.lyrics.synced?.map((l) => l.ms), m.synced.map((/** @type {any} */ l) => l.ms));
      const wantCover = /** @type {any} */ (info).cover && /** @type {any} */ (info).cover !== 'none';
      assert.equal(t.pictures.length > 0, !!wantCover, `${name} cover`);
      assert.ok(Math.abs(result.tech.duration - 3) < 0.05, `${name} duration ${result.tech.duration}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
