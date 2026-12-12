/* The composition root, part 2: app.js reached its 300-line budget, so areas from B26 on mount
   here, one block each, added at the end. app.js calls mountMore() once, after everything else. */
import { mountTagEditor } from './tag-edit/index.js';
import { mountAnalysis } from './analysis/index.js';
import { mountLooks } from './looks/index.js';
import { mountFun } from './fun/index.js';
import { mountAbout } from './about/index.js';
import { mountHelp } from './help/index.js';
import { registerPageCommands } from './about/commands.js';

/**
 * @param {{commands: any, settings: any, i18n: any, engine: any, bridge: any, theme: any, ready: Promise<unknown>,
 *   library: () => any, stack: () => any}} o
 */
export function mountMore(o) {
  const { commands, settings, i18n, engine, bridge, theme, ready } = o;
  const say = (/** @type {string} */ k, /** @type {Record<string, unknown> | undefined} */ p) => o.stack()?.face.say(k, p);
  /** @type {Record<string, unknown>} */
  const hooks = {};

  /* B26: the batch tag editor (real tags into FLAC and MP3 files, preview first, one Undo) */
  hooks.tagEditor = mountTagEditor({ commands, settings, i18n, bridge, ready, ui: () => o.stack()?.lib.L ?? null }).hook;
  /* B26: analysis (live LUFS and true peak, goniometer, spectrogram, album DR and transcode check) */
  hooks.analysis = mountAnalysis({ commands, i18n, engine, bridge, settings, inks: () => /** @type {Record<string, string>} */ (o.stack()?.face?.P || {}) }).hook;
  /* B26: looks (theme schedule and album rules, birthday, fonts per role, community folder, .wsz) */
  hooks.looks = mountLooks({ commands, settings, i18n, engine, bridge, theme, say }).hook;
  /* B26: fun (interface sounds, big-screen mode, the record shop shelf, the game discs) */
  hooks.fun = mountFun({ commands, settings, i18n, engine, testMode: bridge.testMode, library: o.library, bridge, say }).hook;

  /* B24: the About page (version, licences, FFmpeg notice) and the offline Help page (F1) */
  const about = mountAbout({ commands, i18n, bridge });
  const help = mountHelp({ commands, i18n });
  registerPageCommands({ commands, about, help });
  hooks.pages = { about, help };

  if (bridge.testMode) Object.assign(/** @type {any} */ (globalThis).__stack, hooks);
}
