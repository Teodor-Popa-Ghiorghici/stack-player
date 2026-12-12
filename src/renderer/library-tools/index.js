/* B26: library tools: the duplicate finder, the cover art manager, liner notes and "on this
   day". The service side is src/main/library/tools/; the pure parts src/shared/library-tools/. */
import { createToolsApi } from './api.js';
import { registerToolPlaces } from './places.js';
import { createBooklet } from './booklet.js';
import { MENU_EXTRA, splitId } from '../library/places.js';

/**
 * @param {{commands: import('../../contracts/commands.js').Commands,
 *   settings: import('../../contracts/settings.js').Settings, i18n: import('../../contracts/i18n.js').I18n,
 *   engine: any, bridge: any, ready: Promise<unknown>, say: (key: string, p?: Record<string, unknown>) => void}} o
 */
export function mountLibraryTools(o) {
  const { commands, i18n } = o;
  const t = i18n.t;
  const api = createToolsApi({ source: () => o.settings.get('library.source'), bridge: o.bridge.library });
  /** @type {Map<string, {path: string, name: string}[]>} */
  const choices = new Map();
  const booklet = createBooklet({ t, commands });
  const reg = (/** @type {Omit<import('../../contracts/commands.js').CommandSpec, 'labelKey'>} */ s) =>
    commands.register({ labelKey: `tools:cmd.${s.id.split('.')[1]}`, ...s });
  const show = (/** @type {string} */ place) => commands.run('library.show', place);
  const need = () => {
    const a = api();
    if (!a) o.say('tools:noDb');
    return a;
  };

  reg({ id: 'tools.dupes', icon: 'copy', run: () => show('dupes') });
  reg({ id: 'tools.covers', icon: 'image', run: () => show('nocover') });
  reg({ id: 'tools.on-this-day', icon: 'calendar', run: () => show('onthisday') });
  reg({
    id: 'tools.label-dupes',
    icon: 'label',
    async run() {
      const a = need();
      if (!a) return;
      const tracks = (await a.dupes()).flatMap((g) => g.tracks.filter((x) => x.id !== g.best));
      if (tracks.length) await commands.run('library.label', { name: t('tools:dupes.labelName'), tracks });
    },
  });
  reg({
    id: 'tools.cover-find',
    hidden: true,
    async run(album) {
      const a = need();
      if (!a || typeof album !== 'string') return;
      choices.set(album, await a.coverChoices(album));
      await show('nocover');
    },
  });
  reg({
    id: 'tools.cover-use',
    hidden: true,
    async run(/** @type {any} */ x) {
      const a = need();
      if (!a || !x?.album || !x?.path) return;
      await a.setCover(x.album, x.path);
      choices.delete(x.album);
      o.say('tools:covers.set');
      await show('nocover');
    },
  });

  /* liner notes: of the album given, else the playing track's */
  reg({
    id: 'tools.liner-notes',
    icon: 'book',
    async run(album) {
      const a = need();
      const cur = o.engine.current?.();
      const id = typeof album === 'string' ? album : cur?.albumId;
      if (!a || !id) return;
      const title = cur?.albumId === id ? cur.album : (await o.bridge.library.call('tracks', { limit: 1, albumId: id }).catch(() => null))?.items?.[0]?.album || '';
      booklet.open(id, title, await a.notes(id));
    },
  });
  const open = () => booklet.isOpen();
  reg({ id: 'tools.notes-turn', hidden: true, when: open, run: (by) => booklet.turn(Number(by) || 1) });
  reg({ id: 'tools.notes-edit', hidden: true, when: open, run: () => booklet.edit(true) });
  reg({ id: 'tools.notes-view', hidden: true, when: open, run: () => booklet.edit(false) });
  reg({ id: 'tools.notes-close', hidden: true, when: open, run: () => booklet.close() });
  reg({
    id: 'tools.notes-save',
    hidden: true,
    when: open,
    async run() {
      const a = need();
      if (a) booklet.saved(await a.setNotes(booklet.S.album, booklet.value()));
    },
  });

  MENU_EXTRA.push((placeId) => {
    const [kind, arg] = splitId(placeId);
    return kind === 'album' ? ['-', { label: t('tools:cmd.liner-notes'), id: 'tools.liner-notes', args: arg }] : [];
  });
  const ok = o.ready.then(() => i18n.load(['tools'])).then(() => registerToolPlaces({ t, commands, api, choices }));
  return { ready: ok, booklet, hook: () => ({ booklet: booklet.isOpen() ? { ...booklet.S } : null, choices: Object.fromEntries(choices) }) };
}
