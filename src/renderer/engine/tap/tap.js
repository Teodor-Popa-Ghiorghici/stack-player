/* Output tap (B04): an AudioWorklet node at the very end of the engine's chain (after the
   limiter, before the destination) that records the exact output samples in test mode.
   Engines call insertTap(); listen suites read it through window.__stack.tap. */

/** @typedef {{sampleRate: number, channels: Float32Array[]}} TapRecording */

/** Joins posted blocks into one Float32Array per channel. Pure, so it is unit tested.
 * @param {Float32Array[][]} blocks @param {number} nch @returns {Float32Array[]} */
export function joinBlocks(blocks, nch) {
  const total = blocks.reduce((n, b) => n + (b[0]?.length ?? 0), 0);
  const out = Array.from({ length: nch }, () => new Float32Array(total));
  let o = 0;
  for (const b of blocks) {
    for (let c = 0; c < nch; c++) if (b[c]) out[c].set(b[c], o);
    o += b[0]?.length ?? 0;
  }
  return out;
}

/**
 * @param {BaseAudioContext} ac
 * @param {{channels?: number}} [o]
 */
export async function createTap(ac, o = {}) {
  const nch = o.channels ?? 2;
  await ac.audioWorklet.addModule(new URL('./tap-worklet.js', import.meta.url).href);
  const node = new AudioWorkletNode(ac, 'stack-tap', {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [nch],
    channelCount: nch,
    channelCountMode: 'explicit',
    channelInterpretation: 'speakers',
  });
  /** @type {Float32Array[][]} */
  let blocks = [];
  let done = true;
  let timed = false;
  /** @type {(() => void)[]} */
  let waiting = [];
  node.port.onmessage = (e) => {
    if (e.data.block) blocks.push(e.data.block);
    if (e.data.done) {
      done = true;
      for (const w of waiting.splice(0)) w();
    }
  };
  return {
    node,
    ac,
    /** @param {{seconds?: number}} [opts] seconds: stop by itself after this much audio */
    async start(opts = {}) {
      /* B09: the engine suspends its context while paused; a recording needs it running */
      if (ac instanceof AudioContext && ac.state === 'suspended') await ac.resume();
      blocks = [];
      done = false;
      timed = (opts.seconds ?? 0) > 0;
      waiting = [];
      node.port.postMessage({ cmd: 'start', frames: Math.round((opts.seconds ?? 0) * ac.sampleRate) });
    },
    /** @returns {Promise<TapRecording>} waits for a timed recording to finish */
    async stop() {
      if (!done) {
        const finished = new Promise((r) => waiting.push(() => r(undefined)));
        /* a timed recording ends by itself; stop() then just waits for it */
        if (!timed) node.port.postMessage({ cmd: 'stop' });
        await finished;
      }
      return { sampleRate: ac.sampleRate, channels: joinBlocks(blocks, nch) };
    },
  };
}

/** @type {Awaited<ReturnType<typeof createTap>>[]} */
const taps = [];
/* the newest tap whose context is still open: a closed one (the listen tap self-test, an
   output the engine rebuilt) hands back to the one before it */
const live = () => {
  while (taps.length && /** @type {any} */ (taps[taps.length - 1].ac).state === 'closed') taps.pop();
  return taps[taps.length - 1] || null;
};

/**
 * Connects `from` -> tap -> `to`. Engines call this instead of from.connect(to) for their
 * last stage. With enabled false (normal runs) it connects directly and records nothing.
 * @param {BaseAudioContext} ac @param {AudioNode} from @param {AudioNode} to
 * @param {boolean} enabled  pass bridge.testMode
 */
export async function insertTap(ac, from, to, enabled) {
  if (!enabled) {
    from.connect(to);
    return null;
  }
  const tap = await createTap(ac, { channels: 2 });
  from.connect(tap.node);
  tap.node.connect(to);
  taps.push(tap);
  return tap;
}

/** Replaces the test hook's tap stubs with the live tap. @param {{tap: object} | undefined} hook */
export function installTap(hook) {
  if (!hook) return;
  /** @type {Awaited<ReturnType<typeof createTap>> | null} the tap recording now */
  let rec = null;
  hook.tap = {
    /** @param {{seconds?: number}} [o] */
    start: async (o) => {
      const t = live();
      if (!t) throw new Error('tap: no engine has inserted a tap yet');
      await (rec = t).start(o);
    },
    stop: async () => {
      const t = rec || live();
      if (!t) throw new Error('tap: no engine has inserted a tap yet');
      return t.stop();
    },
  };
}
