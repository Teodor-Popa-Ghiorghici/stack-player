/* The engine's voices, either way (B20): Web Audio's (../voices.js) or the native path's
   (./voices.js), chosen when a track is opened. The engine moves a playing track from one
   to the other with reroute(); this object only forwards to whichever is in use. */

/** @typedef {ReturnType<typeof import('../voices.js').createVoices>} WebVoices */
/** @typedef {ReturnType<typeof import('./voices.js').createNativeVoices>} NativeVoices */

/**
 * @param {{web: WebVoices, native: NativeVoices | null, want: () => boolean,
 *   fell: (f: {code: string, msg: string, holder?: string | null}) => void}} o
 *   want: the native path is wanted now (mode, DSP, no earlier failure); fell: it refused
 */
export function createRoute(o) {
  /** @type {any} */
  let use = o.web;
  const native = o.native;
  /** @type {any} */
  const r = {
    get native() {
      return use === native;
    },
    /** The next open will try the native path. */
    wants: () => !!native && o.want(),
    /** @param {any} track @param {number} start @param {(rate: number) => Promise<number>} ensure */
    async open(track, start, ensure) {
      if (native && o.want()) {
        const n = await native.open(track, start);
        if (n.id) {
          use = native;
          return n;
        }
        o.fell(n.fallback || { code: 'open', msg: '' });
      }
      use = o.web;
      return o.web.open(track, start, ensure);
    },
    desc: () => (use === native && native ? native.desc() : null),
  };
  for (const k of ['seek', 'preload', 'dropNext', 'skipTo', 'clear', 'play', 'pause', 'regain', 'setSpeed', 'clock', 'duration', 'signal'])
    r[k] = (/** @type {any[]} */ ...a) => use[k](...a);
  /* the worklet only ever talks to the Web Audio voices */
  r.onWorklet = (/** @type {any} */ d) => o.web.onWorklet(d);
  return r;
}
