/* The signal path when the native output plays (B20), and the one-line verdict the panel
   shows over any path. Pure. */
import { LEVEL } from './route.js';

/** @typedef {import('../../contracts/engine.js').Stage} Stage */
/** @typedef {import('../../main/output/frames.js').PcmFormat} PcmFormat */
/**
 * @typedef {{fmt: PcmFormat, own: PcmFormat, pad: boolean, convert: string[], devContainer: number | null}} NativeDesc
 *   what the native player sends and what the device took (src/main/output/item.js)
 */

const depth = (/** @type {PcmFormat} */ f) => (f.float ? '32-bit float' : `${f.bits}-bit`);
const fmtText = (/** @type {PcmFormat} */ f) => `${depth(f)}, ${f.rate} Hz, ${f.channels} ch`;

/**
 * @param {{web: Stage[], d: NativeDesc, mode: 'exclusive' | 'bitperfect', device: string, api: string}} o
 *   web: the Shared path's stages for the same track (their DSP rows are shown bypassed)
 *   api: 'ALSA' or 'WASAPI exclusive'
 * @returns {Stage[]}
 */
export function nativeStages(o) {
  const { d } = o;
  const file = o.web.find((s) => s.id === 'file');
  const dec = o.web.find((s) => s.id === 'decode');
  const lossless = !!dec?.bitPerfect;
  /** @type {Stage[]} */
  const s = [];
  if (file) s.push(file);
  s.push({ id: 'decode', label: 'FFmpeg decoder', active: true, bitPerfect: lossless, detail: `integer PCM, ${depth(d.own)}`, reason: lossless ? 'lossless: the samples are the file\'s' : 'lossy: the decoder makes the samples' });
  for (const c of d.convert)
    s.push({ id: `convert-${c}`, label: `Convert ${c}`, active: true, bitPerfect: false, detail: `${fmtText(d.own)} -> ${fmtText(d.fmt)}`, reason: 'the device does not take the file\'s format' });
  if (d.pad || (d.devContainer === 4 && d.fmt.container === 3))
    s.push({ id: 'pad', label: 'Wider slot', active: true, bitPerfect: true, detail: `${d.fmt.bits === 32 ? d.own.bits : d.fmt.bits} bits in 32`, reason: 'the device wants 32-bit words; the low bits are zero' });
  for (const w of o.web) {
    if (['file', 'decode', 'downmix', 'resample', 'os-resample', 'out'].includes(w.id)) continue;
    s.push({ ...w, active: false, bitPerfect: true, detail: LEVEL.has(w.id) ? 'held at unity' : 'bypassed', reason: LEVEL.has(w.id) ? 'native output plays at full level' : 'off' });
  }
  s.push({
    id: 'out',
    label: `${o.api}, ${o.mode === 'bitperfect' ? 'bit-perfect' : 'exclusive'}`,
    active: true,
    bitPerfect: !d.convert.length,
    detail: `${fmtText(d.fmt)}, device ${o.device || 'default'}`,
    reason: 'the device is held: nothing else mixes into it',
  });
  return s;
}

/**
 * Green only when every stage that touches the sound is bit-perfect; otherwise the stages
 * that change it, by name.
 * @param {Stage[]} stages @returns {{bitPerfect: boolean, processed: Stage[]}}
 */
export function verdict(stages) {
  const processed = stages.filter((s) => s.active && !s.bitPerfect);
  return { bitPerfect: stages.length > 0 && !processed.length, processed };
}
