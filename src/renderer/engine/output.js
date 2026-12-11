/* The audio output: one AudioContext at a given rate, the player worklet, the legacy DSP
   chain (unchanged) and, in test mode, the output tap before the destination. A new one is
   built when a track at another rate is started by hand; joins never rebuild it. */
import { createChain } from './chain/chain.js';
import { insertTap } from './tap/tap.js';

/**
 * @param {{rate?: number, sink?: string, testMode: boolean}} o
 *   sink: '' system default, 'none' no device (tests), or a device id
 */
export async function createOutput(o) {
  /** @type {any} */
  const opts = { latencyHint: 'playback' };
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
  node.connect(chain.input);
  await insertTap(ctx, chain.out, ctx.destination, o.testMode);
  return {
    ctx,
    node,
    chain,
    /** @param {any} m @param {Transferable[]} [t] */
    send: (m, t) => node.port.postMessage(m, t || []),
    close() {
      node.port.onmessage = null;
      try {
        node.disconnect();
      } catch {}
      chain.close();
      ctx.close().catch(() => {});
    },
  };
}

/** @typedef {Awaited<ReturnType<typeof createOutput>>} Output */
