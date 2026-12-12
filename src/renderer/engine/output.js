/* The audio output: one AudioContext at a given rate, the player worklet, the legacy DSP
   chain (unchanged) and, in test mode, the output tap before the destination. A new one is
   built when a track at another rate is started by hand; joins never rebuild it. */
import { createChain } from './chain/chain.js';
import { insertTap } from './tap/tap.js';
import { attachPitch, pitchSpeed } from './pitch/link.js';

/**
 * @param {{rate?: number, sink?: string, testMode: boolean,
 *   stage?: false | null | ((ctx: AudioContext, chain: any) => Promise<{input: AudioNode, output: AudioNode}>),
 *   eq?: false | null | ((ctx: AudioContext, chain: any) => Promise<unknown>)}} o
 *   stage: B12's loudness stage around the chain (headroom before it, limiter after it)
 *   eq: B17's EQ stage, put at the chain's input (it replaces chain.input) before the stage
 *   sink: '' system default, 'none' no device (tests), or a device id
 */
export async function createOutput(o) {
  /** @type {any} */
  const opts = { latencyHint: 'interactive' };
  if (o.rate) opts.sampleRate = o.rate;
  if (o.sink === 'none') opts.sinkId = { type: 'none' };
  else if (o.sink) opts.sinkId = o.sink;
  let ctx;
  try {
    ctx = new AudioContext(opts);
  } catch {
    /* a device that went away, or a rate the platform refuses: the default still plays */
    delete opts.sinkId;
    if (o.sink === 'none') opts.sinkId = { type: 'none' };
    delete opts.sampleRate;
    ctx = new AudioContext(opts);
  }
  await ctx.audioWorklet.addModule(new URL('./player-worklet.js', import.meta.url).href);
  const node = new AudioWorkletNode(ctx, 'stack-player', {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [2],
  });
  const chain = createChain(ctx);
  if (o.eq) await o.eq(ctx, chain);
  const st = o.stage ? await o.stage(ctx, chain) : { input: chain.input, output: chain.out };
  /* B26: speed with pitch kept. The pitch node is wired in only while it shifts; otherwise
     the player feeds the chain directly, so normal playback costs nothing extra. */
  await ctx.audioWorklet.addModule(new URL('./pitch/pitch-worklet.js', import.meta.url).href);
  const pitch = new AudioWorkletNode(ctx, 'stack-pitch', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
  node.connect(st.input);
  let via = false;
  const wire = (/** @type {boolean} */ on) => {
    if (on === via) return;
    via = on;
    node.disconnect();
    if (on) node.connect(pitch), pitch.connect(st.input);
    else pitch.disconnect(), node.connect(st.input);
  };
  attachPitch(pitch.port, wire);
  await insertTap(ctx, st.output, ctx.destination, o.testMode);
  return {
    ctx,
    node,
    chain,
    /** @param {any} m @param {Transferable[]} [t] */
    send: (m, t) => (node.port.postMessage(m, t || []), m.cmd === 'speed' && pitchSpeed(m.value)),
    close() {
      node.port.onmessage = null;
      try {
        node.disconnect();
        pitch.disconnect();
      } catch {}
      chain.close();
      ctx.close().catch(() => {});
    },
  };
}

/** @typedef {Awaited<ReturnType<typeof createOutput>>} Output */

/**
 * A running context costs CPU even when silent: it is suspended a moment after the music
 * stops (play resumes it; so does the test tap).
 * @param {() => Output | null} get @param {() => boolean} playing
 */
export function createSleeper(get, playing) {
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null;
  return () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      const out = get();
      if (!playing() && out && out.ctx.state === 'running') out.ctx.suspend().catch(() => {});
    }, 400);
  };
}
