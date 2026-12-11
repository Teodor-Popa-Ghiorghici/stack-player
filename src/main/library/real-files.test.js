/* Cross-check of the tag readers against files made by a real encoder (ffmpeg). Skipped
   where ffmpeg is not installed (Windows CI); runs on Linux CI and in cloud sessions. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFileTags } from './read-file.js';

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const CASES = [
  ['a.mp3', ['-c:a', 'libmp3lame', '-b:a', '192k'], 'mp3'],
  ['b.flac', ['-c:a', 'flac', '-sample_fmt', 's32', '-ar', '96000'], 'flac'],
  ['c.ogg', ['-c:a', 'libvorbis'], 'vorbis'],
  ['d.opus', ['-c:a', 'libopus'], 'opus'],
  ['e.m4a', ['-c:a', 'aac'], 'aac'],
  ['f.m4a', ['-c:a', 'alac'], 'alac'],
  ['g.wav', ['-c:a', 'pcm_s24le'], 'pcm'],
  ['h.aiff', ['-c:a', 'pcm_s16be', '-write_id3v2', '1'], 'pcm'],
  ['i.wv', ['-c:a', 'wavpack'], 'wavpack'],
  ['j.oga', ['-c:a', 'flac'], 'flac'],
];

test('ffmpeg-made files: codec, duration within 30 ms, title and artist', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'stack-ff-'));
  try {
    for (const [name, args, codec] of CASES) {
      const f = join(dir, /** @type {string} */ (name));
      execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3.5', '-ac', '2', ...args, '-metadata', 'title=Tëst 日本語', '-metadata', 'artist=Àrtist', '-y', f]);
      const { result } = await readFileTags(f, false);
      assert.ok(result, `${name} read`);
      assert.equal(result.tech.codec, codec, name);
      assert.ok(Math.abs(result.tech.duration - 3.5) < 0.03, `${name} duration ${result.tech.duration}`);
      assert.equal(result.tags.title, 'Tëst 日本語', name);
      if (!name.endsWith('.wav')) assert.equal(result.tags.artist, 'Àrtist', name);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
