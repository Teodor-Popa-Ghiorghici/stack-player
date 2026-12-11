/* The gift's signal path (apps/hifi/index.js, "the signal path"), copied node for node.
   Everything is a real node. The A/B button is the only thing that lies, and it lies by
   rerouting rather than by pretending. */
import { impulse, noiseBuffer } from './rooms.js';

export const EQ_BANDS = [
  { f: 80,    type: 'lowshelf',  label: '80' },
  { f: 160,   type: 'peaking',   label: '160', q: 1.1 },
  { f: 320,   type: 'peaking',   label: '320', q: 1.1 },
  { f: 640,   type: 'peaking',   label: '640', q: 1.1 },
  { f: 1300,  type: 'peaking',   label: '1k3', q: 1.1 },
  { f: 2600,  type: 'peaking',   label: '2k6', q: 1.1 },
  { f: 5200,  type: 'peaking',   label: '5k2', q: 1.1 },
  { f: 10000, type: 'highshelf', label: '10k' }
];
export const ROOMS = ['DRY', 'BOOTH', 'ROOM', 'HALL', 'PLATE'];

/**
 * What the knobs and switches are set to. `exp` is the gift's EXPERIMENTAL MODE drive.
 * @typedef {{vol: number, pre: number, bal: number, width: number, speed: number, room: number,
 *   roomIx: number, eqOn: boolean, bassBoost: boolean, loud: boolean, mono: boolean,
 *   texture: 'off' | 'crackle' | 'hiss', eq: number[], ab: boolean}} ChainParams
 */

/** @returns {ChainParams} */
export const defaultParams = () => ({
  vol: 0.7, pre: 0, bal: 0, width: 1, speed: 1, room: 0, roomIx: 2,
  eqOn: true, bassBoost: false, loud: false, mono: false, texture: 'off',
  eq: EQ_BANDS.map(() => 0), ab: false,
});

/** The signal path as the engine contract lists it. @param {ChainParams} P @param {number} rate */
export const stagesOf = (P, rate) => [
  { id: 'decode', label: 'decodeAudioData', active: true, bitPerfect: false, detail: `${rate} Hz` },
  { id: 'eq', label: `EQ ${EQ_BANDS.length} bands`, active: P.eqOn && !P.ab, bitPerfect: false },
  { id: 'amp', label: 'Trim, bass, loudness, width, balance', active: true, bitPerfect: false },
  { id: 'room', label: `Room ${ROOMS[P.roomIx]}`, active: P.roomIx > 0, bitPerfect: false },
  { id: 'out', label: 'Web Audio output', active: true, bitPerfect: false },
];

/** @param {BaseAudioContext} ctx */
export function createChain(ctx) {
  /** @type {Record<string, any>} */
  const N = {};                                   /* every node, by name */
  N.pre    = ctx.createGain();
  N.join   = ctx.createGain();                    /* where EQ and bypass meet */
  N.eq = EQ_BANDS.map(b => {
    const f = ctx.createBiquadFilter();
    f.type = /** @type {BiquadFilterType} */ (b.type); f.frequency.value = b.f; f.gain.value = 0;
    if (b.q) f.Q.value = b.q;
    return f;
  });
  for (let i = 0; i < N.eq.length - 1; i++) N.eq[i].connect(N.eq[i + 1]);
  N.eq[N.eq.length - 1].connect(N.join);

  N.bass  = ctx.createBiquadFilter(); N.bass.type = 'lowshelf';  N.bass.frequency.value = 90;  N.bass.gain.value = 0;
  N.loudL = ctx.createBiquadFilter(); N.loudL.type = 'lowshelf';  N.loudL.frequency.value = 120; N.loudL.gain.value = 0;
  N.loudH = ctx.createBiquadFilter(); N.loudH.type = 'highshelf'; N.loudH.frequency.value = 8000; N.loudH.gain.value = 0;
  N.join.connect(N.bass); N.bass.connect(N.loudL); N.loudL.connect(N.loudH);

  /* stereo width as a mid/side matrix: mid straight through, side scaled
     and put back in antiphase. Width 0 is mono, 1 is as recorded. */
  N.split = ctx.createChannelSplitter(2);
  N.midA = ctx.createGain(); N.midA.gain.value = 0.5;
  N.midB = ctx.createGain(); N.midB.gain.value = 0.5;
  N.sidA = ctx.createGain(); N.sidA.gain.value = 0.5;
  N.sidB = ctx.createGain(); N.sidB.gain.value = -0.5;
  N.mid  = ctx.createGain(); N.side = ctx.createGain();
  N.sidePos = ctx.createGain(); N.sidePos.gain.value = 1;
  N.sideNeg = ctx.createGain(); N.sideNeg.gain.value = -1;
  N.outL = ctx.createGain(); N.outR = ctx.createGain();
  N.merge = ctx.createChannelMerger(2);
  N.loudH.connect(N.split);
  N.split.connect(N.midA, 0); N.split.connect(N.midB, 1);
  N.split.connect(N.sidA, 0); N.split.connect(N.sidB, 1);
  N.midA.connect(N.mid); N.midB.connect(N.mid);
  N.sidA.connect(N.side); N.sidB.connect(N.side);
  N.side.connect(N.sidePos); N.side.connect(N.sideNeg);
  N.mid.connect(N.outL); N.sidePos.connect(N.outL);
  N.mid.connect(N.outR); N.sideNeg.connect(N.outR);
  N.outL.connect(N.merge, 0, 0); N.outR.connect(N.merge, 0, 1);

  N.pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
  N.merge.connect(N.pan);

  N.conv = ctx.createConvolver();
  N.wet  = ctx.createGain(); N.wet.gain.value = 0;
  N.dry  = ctx.createGain(); N.dry.gain.value = 1;
  N.master = ctx.createGain(); N.master.gain.value = 0.7;
  N.pan.connect(N.dry); N.dry.connect(N.master);
  N.conv.connect(N.wet); N.wet.connect(N.master);   /* pan -> conv only while a room is heard (wetOn) */

  /* the meters tap the master, after everything, which is what a meter
     on a real face is looking at */
  N.an = ctx.createAnalyser(); N.an.fftSize = 2048; N.an.smoothingTimeConstant = 0.75;
  N.mSplit = ctx.createChannelSplitter(2);
  N.anL = ctx.createAnalyser(); N.anL.fftSize = 1024; N.anL.smoothingTimeConstant = 0;
  N.anR = ctx.createAnalyser(); N.anR.fftSize = 1024; N.anR.smoothingTimeConstant = 0;
  N.master.connect(N.an);
  N.master.connect(N.mSplit);
  N.mSplit.connect(N.anL, 0); N.mSplit.connect(N.anR, 1);
  /* B09: the engine connects N.master to the destination itself, through the test tap */

  /* the aesthetic layer: surface noise. It joins at the master, which is
     where the meters are listening, so it reads on the VU and pulls the
     phase meter apart exactly as real surface noise would. */
  N.texG = ctx.createGain(); N.texG.gain.value = 0; N.texG.connect(N.master);
  /** @type {AudioBufferSourceNode | null} */
  let texSrc = null;

  /* B09: rooms are made when first picked (a new context per sample rate made them all
     on every rate change, about 2 s of noise each at 192 kHz) */
  /** @type {Record<string, [number, number, number]>} */
  const ROOM_SHAPES = { BOOTH: [0.28, 3.2, 0.55], ROOM: [0.85, 2.6, 0.36], HALL: [2.40, 2.0, 0.22], PLATE: [1.60, 1.4, 0.72] };
  /** @type {Record<string, AudioBuffer>} */
  const made = {};
  /** @param {string} name */
  const IR = (name) => made[name] || (made[name] = impulse(ctx, ...(ROOM_SHAPES[name] || ROOM_SHAPES.ROOM)));

  let routed = /** @type {boolean | null} */ (null);
  let roomAt = -1, texNow = 'off', wetOn = false;

  /** @param {string} kind */
  function surfaceNoise(kind) {
    if (texSrc) { try { texSrc.stop(); } catch (e) {} texSrc.disconnect(); texSrc = null; }
    if (kind === 'off') return;
    const s = ctx.createBufferSource(); s.buffer = noiseBuffer(ctx, kind); s.loop = true;
    s.connect(N.texG); s.start();
    texSrc = s;
  }

  /** @param {boolean} on */
  function routeEQ(on) {
    if (routed === on) return;
    routed = on;
    try { N.pre.disconnect(); } catch (e) {}
    if (on) N.pre.connect(N.eq[0]); else N.pre.connect(N.join);
  }

  let fresh = true;
  /** Sets every node from the knobs. @param {ChainParams} S */
  function apply(S) {
    const t = ctx.currentTime;
    /* a fresh chain takes its values at once: a ramp from the node defaults is heard as a fade */
    const set = (/** @type {AudioParam} */ p, /** @type {number} */ v, /** @type {number} */ tc) => (fresh ? p.setValueAtTime(v, t) : p.setTargetAtTime(v, t, tc));
    routeEQ(S.eqOn && !S.ab);
    S.eq.forEach((g, i) => N.eq[i] && set(N.eq[i].gain, g, 0.02));
    set(N.pre.gain, Math.pow(10, S.pre / 20), 0.02);
    /* EXPERIMENTAL MODE: past a hard pan there is nowhere further to go, so the near side is driven harder instead */
    set(N.master.gain, S.vol * (1 + Math.max(0, Math.abs(S.bal) - 1) * 0.8), 0.03);
    if (N.pan.pan) set(N.pan.pan, Math.max(-1, Math.min(1, S.bal)), 0.02);
    const w = S.mono ? 0 : S.width;
    set(N.sidePos.gain, w, 0.02);
    set(N.sideNeg.gain, -w, 0.02);
    set(N.bass.gain, S.bassBoost ? 7.5 : 0, 0.03);
    /* Fletcher-Munson in spirit: the quieter it is set, the more the ends
       are lifted, because that is where the ear gives up first */
    const lift = S.loud ? (1 - Math.min(1, S.vol)) * 9 + 2.5 : 0;
    set(N.loudL.gain, lift, 0.03);
    set(N.loudH.gain, lift * 0.65, 0.03);
    set(N.wet.gain, S.roomIx === 0 ? 0 : S.room, 0.04);
    set(N.dry.gain, S.roomIx === 0 ? 1 : 1 - S.room * 0.35, 0.04);
    set(N.texG.gain, S.texture === 'off' ? 0 : (S.texture === 'hiss' ? 0.016 : 0.026), 0.05);
    /* DRY keeps the last room's buffer: the wet send is closed anyway */
    if (S.roomIx !== roomAt && S.roomIx > 0) { roomAt = S.roomIx; N.conv.buffer = IR(ROOMS[roomAt]); }
    /* B09: a convolver costs CPU even when its send is shut; keep it out of the path until heard */
    const wantWet = S.roomIx > 0 && S.room > 0;
    if (wantWet !== wetOn) { wetOn = wantWet; if (wetOn) N.pan.connect(N.conv); else try { N.pan.disconnect(N.conv); } catch (e) {} }
    if (S.texture !== texNow) { texNow = S.texture; surfaceNoise(texNow); }
    fresh = false;
  }

  function close() {
    if (texSrc) { try { texSrc.stop(); } catch (e) {} texSrc = null; }
    try { N.master.disconnect(); } catch (e) {}
  }

  return { N, input: /** @type {GainNode} */ (N.pre), out: /** @type {GainNode} */ (N.master), apply, close };
}
