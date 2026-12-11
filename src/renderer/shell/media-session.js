/* OS media controls: Chromium turns navigator.mediaSession into MPRIS on Linux and the
   media overlay (SMTC) on Windows. Web Audio alone does not start a media session, so
   a silent looping <audio> holds one while something plays. */
import { metadataFor, positionState, commandFor } from '../../shared/shell/media.js';

/** @param {any} ctx */
export function wireMediaSession(ctx) {
  const ms = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;
  if (!ms) return () => {};
  const { engine, commands } = ctx;
  /** @param {string} action @param {unknown} [args] */
  const run = (action, args) => {
    const id = commandFor(action, (x) => commands.has(x));
    if (id) void commands.run(id, args).catch(() => {});
  };
  /** @type {[MediaSessionAction, () => void][]} */
  const handlers = [
    ['play', () => run('play')],
    ['pause', () => run('pause')],
    ['stop', () => run('stop')],
    ['nexttrack', () => run('next')],
    ['previoustrack', () => run('prev')],
  ];
  for (const [a, fn] of handlers) safe(() => ms.setActionHandler(a, fn));
  safe(() =>
    ms.setActionHandler('seekto', (d) => {
      if (typeof d.seekTime === 'number') run('seek', d.seekTime);
    }),
  );
  const keeper = silentKeeper();

  const updatePosition = () => {
    const t = engine.current();
    const ps = t && positionState(t.duration, engine.clock());
    safe(() => ms.setPositionState(ps || undefined));
  };
  const offs = [
    engine.events.on('track', (/** @type {any} */ e) => {
      ms.metadata = e.track ? new MediaMetadata(metadataFor(e.track)) : null;
      updatePosition();
    }),
    engine.events.on('state', (/** @type {any} */ e) => {
      const playing = e.state === 'playing';
      ms.playbackState = playing ? 'playing' : engine.current() ? 'paused' : 'none';
      keeper(playing);
      updatePosition();
    }),
    engine.events.on('seeked', updatePosition),
  ];
  return () => offs.forEach((off) => off());
}

/** @param {() => void} fn */
function safe(fn) {
  try {
    fn();
  } catch {
    /* an action this Chromium does not know; the others still work */
  }
}

/* Chromium ignores media shorter than 5 s for media controls, hence 10 s */
function silentKeeper() {
  /** @type {HTMLAudioElement | null} */
  let el = null;
  return (/** @type {boolean} */ on) => {
    if (!on) return el?.pause();
    if (!el) {
      el = new Audio(URL.createObjectURL(new Blob([silentWav(10)], { type: 'audio/wav' })));
      el.loop = true;
    }
    void el.play().catch(() => {});
  };
}

/** @param {number} seconds */
function silentWav(seconds) {
  const rate = 8000;
  const data = seconds * rate * 2;
  const b = new DataView(new ArrayBuffer(44 + data));
  const str = (/** @type {number} */ o, /** @type {string} */ s) =>
    [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); // i18n-ok: a WAV header, not a word
  b.setUint32(4, 36 + data, true);
  str(8, 'WAVEfmt ');
  b.setUint32(16, 16, true);
  b.setUint16(20, 1, true);
  b.setUint16(22, 1, true);
  b.setUint32(24, rate, true);
  b.setUint32(28, rate * 2, true);
  b.setUint16(32, 2, true);
  b.setUint16(34, 16, true);
  str(36, 'data');
  b.setUint32(40, data, true);
  return b.buffer;
}
