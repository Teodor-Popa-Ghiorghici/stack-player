/* The EQ stage in the Web Audio graph (B17):
     player worklet -> headroom gain -> EQ worklet -> legacy chain (trim ... volume) -> limiter
   It takes the chain's place at its input and takes over the chain's 8 knob filters: the
   chain is told the knobs are off, and the knobs' bands run in the EQ worklet beside the
   profile's, on the same B07 designs. Mutates the chain object, as B12's stage does, so
   the engine's own chain.apply() calls reach both. */

/** @typedef {import('../chain/chain.js').ChainParams} ChainParams */

/**
 * @param {AudioContext} ctx
 * @param {{input: AudioNode, out: AudioNode, apply: (P: ChainParams) => void, close: () => void}} chain
 * @param {{plan: (P: ChainParams, sampleRate: number) => import('./model.js').Plan, onApply: (P: ChainParams) => void}} o  onApply: the knobs moved
 */
export async function createEqStage(ctx, chain, o) {
  await ctx.audioWorklet.addModule(new URL('./eq-worklet.js', import.meta.url).href);
  const node = new AudioWorkletNode(ctx, 'stack-eq', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit' });
  node.connect(chain.input);
  /** @type {ChainParams | null} */
  let last = null;
  let sent = '';
  let fresh = true;
  const apply = chain.apply;
  const close = chain.close;
  function sync() {
    if (!last) return;
    const p = o.plan(last, ctx.sampleRate);
    const key = JSON.stringify(p);
    if (key === sent) return;
    sent = key;
    node.port.postMessage({ cmd: 'plan', plan: p, now: fresh });
    fresh = false;
  }
  chain.apply = (P) => {
    apply({ ...P, eqOn: false });
    last = P;
    o.onApply(P);
    sync();
  };
  chain.input = node;
  chain.close = () => {
    try {
      node.disconnect();
    } catch {}
    close();
  };
  return { sync, node };
}
