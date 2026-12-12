/* B26 fun: interface sounds, big-screen (car) mode, the record shop shelf, and the game
   discs easter egg (type G A M E S on the rack: five generated chiptunes land on the shelf). */
import { createSounds } from './sounds.js';
import { createBigScreen } from './bigscreen.js';
import { registerShelf } from './shelf.js';
import { GAME_DISCS, tune, wav16, createSecret, SECRET } from '../../shared/fun/chiptune.js';

/**
 * @param {{commands: import('../../contracts/commands.js').Commands, settings: import('../../contracts/settings.js').Settings,
 *   i18n: import('../../contracts/i18n.js').I18n, engine: any, testMode: boolean, library: () => any, bridge?: any,
 *   say: (key: string, p?: Record<string, unknown>) => void}} o
 */
export function mountFun(o) {
  const { commands, settings, i18n, engine } = o;
  const t = i18n.t;
  const sounds = createSounds({ commands, settings, testMode: o.testMode });
  const big = createBigScreen({ t, commands, engine });
  const secret = createSecret(SECRET);
  let games = 0;
  const reg = (/** @type {Omit<import('../../contracts/commands.js').CommandSpec, 'labelKey'>} */ s) =>
    commands.register({ labelKey: `fun:cmd.${s.id.split('.')[1]}`, ...s });
  reg({ id: 'fun.big-screen', icon: 'expand', keys: ['Ctrl+Shift+B'], run: () => (big.isOpen() ? big.close() : big.open()) });
  reg({
    id: 'fun.sounds',
    icon: 'volume-up',
    toggled: () => !!settings.get('fun.sounds'),
    run: () => settings.set('fun.sounds', !settings.get('fun.sounds')),
  });
  reg({ id: 'fun.shelf', icon: 'album', run: () => commands.run('library.show', 'shelf') });
  reg({
    id: 'fun.game-discs',
    hidden: true,
    async run() {
      const files = GAME_DISCS.map((name, i) => new File([/** @type {BlobPart} */ (wav16(tune(i)))], `${t('fun:games.disc', { n: i + 1 })} - ${name}.wav`, { type: 'audio/wav' }));
      games++;
      o.say('fun:games.found');
      await commands.run('face.import', files);
    },
  });
  reg({ id: 'fun.key', hidden: true, run: (k) => secret(String(k)) && commands.run('fun.game-discs') });
  /* the secret word is heard anywhere but in a text field */
  addEventListener('keydown', (ev) => {
    const el = /** @type {HTMLElement | null} */ (ev.target);
    if (!(el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) && ev.key.length === 1) commands.run('fun.key', ev.key);
  }, true);
  engine.events?.on?.('track', () => big.refresh());
  engine.events?.on?.('state', () => big.refresh());
  const ready = i18n.load(['fun']).then(() => registerShelf({ t, commands, library: o.library, db: () => (o.settings.get('library.source') === 'db' ? o.bridge : undefined) }));
  return { ready, hook: () => ({ big: big.isOpen(), sounds: sounds.played(), games }) };
}
