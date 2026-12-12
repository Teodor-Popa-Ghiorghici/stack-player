/* B26 interface sounds: a blip per action kind (src/shared/fun/sounds.js) in its own small
   audio context, apart from the music's (so the music's output and its tests never hear
   them). Off by default; the context sleeps a second after the last blip. */
import { blipFor } from '../../shared/fun/sounds.js';

/** @param {{commands: import('../../contracts/commands.js').Commands, settings: import('../../contracts/settings.js').Settings, testMode: boolean}} o */
export function createSounds(o) {
  /** @type {AudioContext | null} */
  let ctx = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let sleep = null;
  let played = 0;
  /** @param {import('../../shared/fun/sounds.js').Blip} b */
  function play(b) {
    if (!ctx) {
      /** @type {any} */
      const opts = { latencyHint: 'interactive' };
      if (o.testMode) opts.sinkId = { type: 'none' };
      ctx = new AudioContext(opts);
    }
    if (ctx.state === 'suspended') void ctx.resume();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = b.wave;
    osc.frequency.setValueAtTime(b.hz, t);
    if (b.to) osc.frequency.linearRampToValueAtTime(b.to, t + b.ms / 1000);
    const vol = Math.max(0, Math.min(1, o.settings.get('fun.soundVolume')));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25 * vol + 0.0001, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + b.ms / 1000);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + b.ms / 1000 + 0.01);
    played++;
    if (sleep) clearTimeout(sleep);
    sleep = setTimeout(() => void ctx?.suspend(), 1000);
  }
  o.commands.events.on('ran', (/** @type {{id: string}} */ e) => {
    if (!o.settings.get('fun.sounds')) return;
    const b = blipFor(e.id, o.commands.get(e.id)?.toggled);
    if (b) play(b);
  });
  return { played: () => played };
}
