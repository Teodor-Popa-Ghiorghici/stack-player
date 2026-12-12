/* Playback extras (B26): speed with pitch kept, quick skip lengths, and a "wait" step for
   button sequences (B19 runs a sequence's commands in order, awaiting each). */
import { setKeepPitch, keepPitch } from '../engine/pitch/link.js';
import { nextSkip, skipWords } from '../../shared/playback/skip.js';

/**
 * @param {{commands: import('../../contracts/commands.js').Commands,
 *   settings: import('../../contracts/settings.js').Settings,
 *   i18n: import('../../contracts/i18n.js').I18n, ready: Promise<unknown>,
 *   say: (key: string, p?: Record<string, unknown>) => void}} o
 */
export function mountPlayback({ commands, settings, i18n, ready, say }) {
  const reg = (/** @type {Omit<import('../../contracts/commands.js').CommandSpec, 'labelKey'>} */ s) =>
    commands.register({ labelKey: `playback:cmd.${s.id.split('.')[1]}`, ...s });
  const words = (/** @type {number} */ s) => {
    const w = skipWords(s);
    return i18n.t(`playback:unit.${w.unit}`, { n: w.n });
  };
  reg({
    id: 'playback.keep-pitch',
    icon: 'speed',
    toggled: () => keepPitch(),
    run: () => {
      const on = !settings.get('playback.keepPitch');
      settings.set('playback.keepPitch', on);
      say(on ? 'playback:note.pitch-on' : 'playback:note.pitch-off');
    },
  });
  reg({
    id: 'playback.skip-short',
    icon: 'forward',
    run: () => {
      const n = nextSkip(settings.get('playback.skipShort'));
      settings.set('playback.skipShort', n);
      say('playback:note.skip', { len: words(n) });
    },
  });
  reg({
    id: 'playback.skip-long',
    icon: 'forward',
    run: () => {
      const n = nextSkip(settings.get('playback.skipLong'));
      settings.set('playback.skipLong', n);
      say('playback:note.skip-long', { len: words(n) });
    },
  });
  /* a sequence step: "EQ preset 3, wait, play" */
  reg({ id: 'playback.wait', icon: 'clock', run: () => new Promise((r) => setTimeout(r, 1000)) });

  const ok = ready.then(async () => {
    await i18n.load(['playback']);
    setKeepPitch(settings.get('playback.keepPitch'));
    settings.subscribe('playback.keepPitch', (_k, v) => setKeepPitch(!!v));
  });
  return { ready: ok, hook: () => ({ keepPitch: keepPitch(), short: settings.get('playback.skipShort'), long: settings.get('playback.skipLong') }) };
}
