import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readBlocks, editComment, writeFlacGain, rgFields } from './flac-tags.js';

/** @param {[number, Buffer][]} blocks */
function flacBytes(blocks, audio = Buffer.from('AUDIO-FRAMES-HERE')) {
  const parts = [Buffer.from('fLaC', 'latin1')];
  blocks.forEach(([type, body], i) => {
    const h = Buffer.alloc(4);
    h[0] = (i === blocks.length - 1 ? 0x80 : 0) | type;
    h.writeUIntBE(body.length, 1, 3);
    parts.push(h, body);
  });
  return Buffer.concat([...parts, audio]);
}
/** @param {Buffer} body */
function comments(body) {
  const vl = body.readUInt32LE(0);
  let o = 4 + vl;
  const n = body.readUInt32LE(o);
  o += 4;
  const out = [];
  for (let i = 0; i < n; i++) {
    const len = body.readUInt32LE(o);
    out.push(body.toString('utf8', o + 4, o + 4 + len));
    o += 4 + len;
  }
  return out;
}
const vc = (/** @type {string[]} */ f) => editComment(null, f);
const gain = { trackGain: -7.5, trackPeak: 0.98, albumGain: -6.25, albumPeak: 1.02 };

test('fields are written as rsgain and foobar2000 write them', () => {
  assert.deepEqual(rgFields({ trackGain: 2, trackPeak: 0.5 }), ['REPLAYGAIN_TRACK_GAIN=+2.00 dB', 'REPLAYGAIN_TRACK_PEAK=0.500000']);
});

test('old gain fields go, other tags, blocks and audio stay; padding absorbs it in place', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'stack-flac-'));
  try {
    const p = join(dir, 'a.flac');
    const pic = Buffer.from('PICTURE');
    writeFileSync(p, flacBytes([[0, Buffer.alloc(34, 7)], [4, vc(['TITLE=Song', 'replaygain_track_gain=+9.00 dB'])], [6, pic], [1, Buffer.alloc(400)]]));
    const before = readFileSync(p).length;
    assert.equal(await writeFlacGain(p, gain), 'in-place');
    const b = readFileSync(p);
    assert.equal(b.length, before);
    const { blocks, audioAt } = readBlocks(b);
    assert.deepEqual(blocks.map((x) => x.type), [0, 4, 6, 1]);
    assert.deepEqual(comments(blocks[1].body), ['TITLE=Song', 'REPLAYGAIN_TRACK_GAIN=-7.50 dB', 'REPLAYGAIN_TRACK_PEAK=0.980000', 'REPLAYGAIN_ALBUM_GAIN=-6.25 dB', 'REPLAYGAIN_ALBUM_PEAK=1.020000']);
    assert.deepEqual(blocks[0].body, Buffer.alloc(34, 7));
    assert.deepEqual(blocks[2].body, pic);
    assert.equal(b.subarray(audioAt).toString(), 'AUDIO-FRAMES-HERE');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('no room and no comment block: the file is rewritten whole', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'stack-flac-'));
  try {
    const p = join(dir, 'b.flac');
    writeFileSync(p, flacBytes([[0, Buffer.alloc(34, 1)]]));
    assert.equal(await writeFlacGain(p, gain), 'rewritten');
    const b = readFileSync(p);
    const { blocks, audioAt } = readBlocks(b);
    assert.deepEqual(blocks.map((x) => x.type), [0, 4, 1]);
    assert.equal(comments(blocks[1].body).length, 4);
    assert.equal(b.subarray(audioAt).toString(), 'AUDIO-FRAMES-HERE');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('not a FLAC file is refused, untouched', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'stack-flac-'));
  try {
    const p = join(dir, 'c.flac');
    writeFileSync(p, 'ID3 nope');
    await assert.rejects(writeFlacGain(p, gain), /not a FLAC/);
    assert.equal(readFileSync(p, 'utf8'), 'ID3 nope');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
