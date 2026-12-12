/* The signal path as stages() lists it (pure): what the file is, who decodes it, every
   rate change and where it happens, each DSP stage and whether it is doing anything. */
import { EQ_BANDS, ROOMS } from './chain/chain.js';
import { keepPitch } from './pitch/link.js';

/** @typedef {import('../../contracts/engine.js').Stage} Stage */
/** @typedef {import('../../main/decode/info.js').SourceInfo} SourceInfo */

/**
 * @param {{info: SourceInfo | null, absent: boolean, decodeRate: number, ctxRate: number,
 *   deviceRate: number, params: import('./chain/chain.js').ChainParams, device: string, sink: string,
 *   loud?: {pre: Stage[], post: Stage[]}, eq?: Stage[]}} o  loud: B12's ReplayGain and headroom (before the tone controls), limiter (last)
 *   eq: B17's parametric EQ entries (the knobs among them), in place of the chain's EQ row
 * @returns {Stage[]}
 */
export function buildStages(o) {
  const P = o.params;
  const i = o.info;
  const fmt = i
    ? `${i.codec}, ${i.rate} Hz, ${i.bits ? `${i.bits}-bit, ` : ''}${i.layout}`
    : o.absent
      ? 'no file on this machine (silence)'
      : 'unknown';
  /** @type {Stage[]} */
  const s = [
    { id: 'file', label: 'File', active: true, bitPerfect: true, detail: fmt },
    { id: 'decode', label: 'FFmpeg decoder', active: !o.absent, bitPerfect: !!i?.lossless, detail: 'float32' },
  ];
  if (i && i.channels > 2)
    s.push({ id: 'downmix', label: 'Downmix to stereo', active: true, bitPerfect: false, detail: `${i.layout} -> stereo` });
  if (i && i.rate !== o.decodeRate)
    s.push({ id: 'resample', label: 'Resample (FFmpeg, gapless join)', active: true, bitPerfect: false, detail: `${i.rate} -> ${o.decodeRate} Hz` });
  s.push(...(o.loud?.pre || []));
  s.push({ id: 'speed', label: 'Speed', active: P.speed !== 1, bitPerfect: P.speed === 1, detail: `${P.speed}x${keepPitch() && P.speed !== 1 ? ', pitch kept' : ''}` });
  if (o.eq) s.push(...o.eq);
  else s.push({ id: 'eq', label: `EQ ${EQ_BANDS.length} bands`, active: P.eqOn && !P.ab && P.eq.some((g) => g !== 0), bitPerfect: false });
  s.push(
    { id: 'amp', label: 'Trim, bass, loudness, width, balance', active: true, bitPerfect: false },
    { id: 'room', label: `Room ${ROOMS[P.roomIx]}`, active: P.roomIx > 0 && P.room > 0, bitPerfect: false },
    { id: 'volume', label: 'Volume', active: true, bitPerfect: false, detail: `${Math.round(P.vol * 100)} %` },
  );
  s.push(...(o.loud?.post || []));
  if (o.deviceRate && o.deviceRate !== o.ctxRate)
    s.push({ id: 'os-resample', label: 'Chromium resamples for the device', active: true, bitPerfect: false, detail: `${o.ctxRate} -> ${o.deviceRate} Hz` });
  s.push({
    id: 'out',
    label: o.sink === 'none' ? 'No output device (test sink)' : 'Web Audio, shared mode',
    active: true,
    bitPerfect: false,
    detail: `${o.ctxRate} Hz, device ${o.device || 'default'}`,
  });
  return s;
}
