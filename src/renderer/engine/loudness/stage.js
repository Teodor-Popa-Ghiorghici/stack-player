/* The loudness stage in the Web Audio graph (B12):
     player worklet -> headroom gain -> legacy chain (EQ ... volume) -> limiter worklet -> tap
   Per-track ReplayGain is applied inside the player worklet (per voice), so gapless joins
   and crossfades change gain on the exact frame the track changes. */
import { toneHeadroomDb } from './headroom.js';
import { dbToGain } from '../../../shared/dsp/replaygain.js';

/** @typedef {import('../chain/chain.js').ChainParams} ChainParams */

/**
 * @param {AudioContext} ctx
 * @param {{input: AudioNode, out: AudioNode, apply: (P: ChainParams) => void}} chain
 * @param {{headroom: () => boolean, limiter: () => boolean, onMeter: (m: {red: number, clip: number, peak: number}) => void}} o
 */
export async function createStage(ctx, chain, o) {
  await ctx.audioWorklet.addModule(new URL('./limiter-worklet.js', import.meta.url).href);
  const hr = ctx.createGain();
  const lim = new AudioWorkletNode(ctx, 'stack-loudness', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit' });
  let latency = 0;
  lim.port.onmessage = (e) => {
    if (e.data.ev === 'latency') latency = e.data.frames;
    else if (e.data.ev === 'meter') o.onMeter(e.data);
  };
  hr.connect(chain.input);
  chain.out.connect(lim);
  let headroomDb = 0;
  /** @type {ChainParams | null} */
  let last = null;
  let fresh = true;
  /* the engine sets the chain from the knobs; the headroom follows the same call, so no
     knob anywhere needs to know it exists */
  const apply = chain.apply;
  chain.apply = (P) => {
    apply(P);
    last = P;
    sync();
  };
  function sync() {
    headroomDb = last && o.headroom() ? toneHeadroomDb(last, ctx.sampleRate) : 0;
    const g = dbToGain(-headroomDb);
    if (fresh) hr.gain.setValueAtTime(g, ctx.currentTime);
    else hr.gain.setTargetAtTime(g, ctx.currentTime, 0.02);
    fresh = false;
    lim.port.postMessage({ cmd: 'limiter', on: o.limiter() });
  }
  return {
    input: /** @type {AudioNode} */ (hr),
    output: /** @type {AudioNode} */ (lim),
    /** settings changed: headroom on/off, limiter on/off */
    sync,
    headroomDb: () => headroomDb,
    /** frames the limiter delays the sound (0 while it is off) */
    latency: () => (o.limiter() ? latency : 0),
    close() {
      lim.port.onmessage = null;
      try {
        hr.disconnect();
        lim.disconnect();
      } catch {}
    },
  };
}
