// B08 spike driver: plays WAV files through the stack-out sidecar the way Electron main
// would (spawn once, stream framed PCM, queue the next track early), then checks that the
// bytes captured at the ALSA end equal the WAV data chunks. Usage:
//   node drive.mjs <sidecar> <device> <capture.raw> [--container32] a.wav b.wav ...
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const [bin, dev, cap, ...rest] = process.argv.slice(2);
const force32 = rest.includes('--container32');
const files = rest.filter((a) => !a.startsWith('--'));

/** @param {Buffer} b */
function parseWav(b) {
  let off = 12;
  let fmt;
  let data;
  while (off + 8 <= b.length) {
    const id = b.toString('ascii', off, off + 4);
    const len = b.readUInt32LE(off + 4);
    const body = b.subarray(off + 8, off + 8 + len);
    if (id === 'fmt ') {
      const tag = body.readUInt16LE(0);
      const channels = body.readUInt16LE(2);
      const container = body.readUInt16LE(12) / channels;
      const ext = tag === 0xfffe;
      const sub = ext ? body.readUInt16LE(24) : tag;
      fmt = { rate: body.readUInt32LE(4), channels, container, bits: ext ? body.readUInt16LE(18) : body.readUInt16LE(14), float: sub === 3 };
    } else if (id === 'data') data = body;
    off += 8 + len + (len & 1);
  }
  if (!fmt || !data) throw new Error('not a PCM WAV');
  return { fmt, data };
}

/** @param {string} kind @param {Buffer} payload */
const frame = (kind, payload) => {
  const h = Buffer.alloc(5);
  h.write(kind, 0, 'ascii');
  h.writeUInt32LE(payload.length, 1);
  return Buffer.concat([h, payload]);
};

const tracks = files.map((f) => parseWav(readFileSync(f)));
const args = ['--device', dev, ...(force32 ? ['--container32'] : [])];
const t0 = performance.now();
const child = spawn(bin, args, { stdio: ['pipe', 'pipe', 'inherit'] });
/** @type {any[]} */
const events = [];
let buf = '';
child.stdout.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const e = JSON.parse(buf.slice(0, i));
    e.at = Math.round(performance.now() - t0);
    events.push(e);
    buf = buf.slice(i + 1);
  }
});

const write = (b) => new Promise((res) => (child.stdin.write(b) ? res(0) : child.stdin.once('drain', res)));
for (const { fmt, data } of tracks) {
  const f = Buffer.alloc(11);
  f.writeUInt32LE(fmt.rate, 0);
  f.writeUInt16LE(fmt.channels, 4);
  f.writeUInt16LE(fmt.bits, 6);
  f.writeUInt16LE(fmt.container, 8);
  f[10] = fmt.float ? 1 : 0;
  await write(frame('F', f));
  for (let o = 0; o < data.length; o += 65536) await write(frame('D', data.subarray(o, o + 65536)));
  await write(frame('E', Buffer.alloc(0)));
}
child.stdin.end(frame('Q', Buffer.alloc(0)));
await new Promise((r) => child.on('close', r));

const repack = (/** @type {Buffer} */ d) => {
  const o = Buffer.alloc((d.length / 3) * 4);
  for (let i = 0, j = 0; i < d.length; i += 3, j += 4) d.copy(o, j + 1, i, i + 3);
  return o;
};
const expected = Buffer.concat(tracks.map(({ fmt, data }) => (force32 && fmt.container === 3 ? repack(data) : data)));
const got = readFileSync(cap);
const sha = (/** @type {Buffer} */ b) => createHash('sha256').update(b).digest('hex');
const result = {
  files: files.map((f, i) => ({ f, ...tracks[i].fmt, bytes: tracks[i].data.length })),
  opens: events.filter((e) => e.ev === 'open').length,
  firstOpenMs: events.find((e) => e.ev === 'open')?.at,
  startedMs: events.find((e) => e.ev === 'started')?.at,
  expectedSha: sha(expected),
  capturedSha: sha(got),
  bytes: [expected.length, got.length],
  bitPerfect: sha(expected) === sha(got),
  events,
};
console.log(JSON.stringify(result, null, 1));
process.exit(result.bitPerfect ? 0 : 1);
