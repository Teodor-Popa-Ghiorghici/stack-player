#!/usr/bin/env node
/* Decode-only render (no DSP) of one file to a float WAV, for null tests that do not
   depend on the UI. Paths:
     sidecar  the app's decoder (B09): the decode service in the real app's main process,
              its PCM read off the same MessagePort the engine's worklet reads, at the
              file's own rate (gapless trims included)
     ffmpeg   the reference: the system's ffmpeg straight to float32
   CLI: node tools/listen/render.mjs <in> <out.wav> [--path sidecar|ffmpeg] */
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { run, FFPROBE } from '../fixtures/lib/ffmpeg.mjs';
import { decodeWav, encodeWav } from './lib/wav.mjs';
import { b64ToF32, launch } from './app.mjs';

/** @typedef {{sampleRate: number, channels: Float32Array[]}} Audio */

/** @param {string} file @returns {Promise<{sampleRate: number, channels: number, bitDepth: number | null, codec: string}>} */
export async function probe(file) {
  const out = await run(['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=sample_rate,channels,bits_per_raw_sample,bits_per_sample,codec_name', '-of', 'json', file], { bin: FFPROBE });
  const s = JSON.parse(out.toString()).streams[0];
  const bits = Number(s.bits_per_raw_sample) || Number(s.bits_per_sample) || null;
  return { sampleRate: Number(s.sample_rate), channels: s.channels, bitDepth: bits, codec: s.codec_name };
}

/** @param {string} file @returns {Promise<Audio>} */
export async function renderFfmpeg(file) {
  const wav = await run(['-hide_banner', '-loglevel', 'error', '-nostdin', '-i', file, '-map', '0:a:0', '-c:a', 'pcm_f32le', '-f', 'wav', '-']);
  const { sampleRate, channels } = decodeWav(wav);
  return { sampleRate, channels };
}

/**
 * @param {import('playwright').Page} page  a page of the app in test mode
 * @param {string} file
 * @returns {Promise<Audio | {error: string}>}
 */
export async function renderSidecar(page, file) {
  const r = await page.evaluate(async (path) => {
    const id = `listen-${Math.random()}`;
    const port = await new Promise((/** @type {(p: MessagePort) => void} */ res) => {
      const h = (/** @type {MessageEvent} */ e) => {
        if (e.data?.stackDecodePort !== id) return;
        removeEventListener('message', h);
        res(e.ports[0]);
      };
      addEventListener('message', h);
      /** @type {any} */ (window).stack.decode.open(id, { path, start: 0, rate: 0 });
    });
    return new Promise((resolve) => {
      /** @type {Float32Array[]} */
      const parts = [];
      let fmt = { rate: 0, channels: 0 };
      port.onmessage = (e) => {
        const m = e.data;
        if (m.type === 'format' && m.absent) resolve({ error: 'absent' });
        else if (m.type === 'format') {
          fmt = m;
          port.postMessage({ type: 'credit', frames: 1e12 });
        } else if (m.type === 'pcm') parts.push(m.data);
        else if (m.type === 'error') resolve({ error: m.message });
        else if (m.type === 'end') {
          port.close();
          const n = parts.reduce((k, p) => k + p.length, 0) / fmt.channels;
          const enc = (/** @type {Float32Array} */ a) => {
            const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
            let bin = '';
            for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode(...u.subarray(i, i + 0x8000));
            return btoa(bin);
          };
          const chans = Array.from({ length: fmt.channels }, () => new Float32Array(n));
          let o = 0;
          for (const p of parts)
            for (let i = 0; i < p.length; i += fmt.channels, o++) for (let c = 0; c < fmt.channels; c++) chans[c][o] = p[i + c];
          resolve({ sampleRate: fmt.rate, channels: chans.map(enc) });
        }
      };
    });
  }, file);
  if ('error' in r) return { error: /** @type {string} */ (r.error) };
  return { sampleRate: r.sampleRate, channels: r.channels.map(b64ToF32) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { path: { type: 'string', default: 'sidecar' } } });
  const [input, output] = positionals;
  if (!input || !output) {
    console.error('usage: render.mjs <in> <out.wav> [--path sidecar|ffmpeg]');
    process.exit(2);
  }
  /** @type {Audio | {error: string}} */
  let a;
  if (values.path === 'ffmpeg') a = await renderFfmpeg(input);
  else {
    const { app, page } = await launch({ env: { STACK_AUDIO_SINK: 'none' } });
    try {
      a = await renderSidecar(page, input);
    } finally {
      await app.close();
    }
  }
  if ('error' in a) {
    console.error(`render: ${a.error}`);
    process.exit(1);
  }
  writeFileSync(output, encodeWav(a, 'f32'));
  console.log(`${output}: ${a.channels.length} ch, ${a.sampleRate} Hz, ${a.channels[0].length} frames`);
}
