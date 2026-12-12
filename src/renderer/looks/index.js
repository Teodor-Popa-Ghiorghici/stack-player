/* B26 looks: the theme schedule (system light/dark or time of day), a theme per album,
   birthday mode, fonts per role, the community themes folder and classic .wsz skins. The
   decision is pure (src/shared/looks/schedule.js); this file watches the clock, the system
   mode and the playing album, and wears what it says through the theme area. */
import { themeFor, nextSwitch, isBirthday } from '../../shared/looks/schedule.js';
import { createFonts } from './fonts.js';

/** @typedef {{community: () => Promise<string>, wszDialog: (label: string) => Promise<Uint8Array | null>,
 *   wszBytes: (bytes: Uint8Array, name: string) => Promise<Uint8Array>, onFound: (fn: (f: {name: string, bytes: Uint8Array}) => void) => () => void}} LooksBridge */

/**
 * @param {{commands: import('../../contracts/commands.js').Commands, settings: import('../../contracts/settings.js').Settings,
 *   i18n: import('../../contracts/i18n.js').I18n, engine: any, bridge: any, theme: Promise<any>,
 *   say: (key: string, p?: Record<string, unknown>) => void}} o
 */
export function mountLooks(o) {
  const { commands, settings, i18n } = o;
  const t = i18n.t;
  const fonts = createFonts({ t, commands });
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const S = { chosen: '', auto: '', why: '', greeted: '', community: '', timer: /** @type {any} */ (null), added: /** @type {string[]} */ ([]) };
  /** @type {any} */
  let theme = null;
  const album = () => o.engine.current?.()?.albumId ?? null;

  async function decide() {
    if (!theme) return;
    const L = /** @type {any} */ (settings.area('looks'));
    const now = new Date();
    const d = themeFor(L, { now, dark: dark.matches, album: album(), chosen: S.chosen, has: (id) => theme.catalog.has(id) });
    S.why = d.why;
    if (d.why === 'birthday' && S.greeted !== now.toDateString()) (S.greeted = now.toDateString()), o.say('looks:birthday');
    const worn = settings.get('theme.id');
    if (d.id && d.id !== worn) {
      S.auto = d.id;
      await theme.choose(d.id);
    }
    clearTimeout(S.timer);
    S.timer = setTimeout(decide, L.mode === 'time' || L.birthday ? nextSwitch(now, [L.dayStart, L.nightStart, '00:00']) : 3600000);
  }

  const reg = (/** @type {Omit<import('../../contracts/commands.js').CommandSpec, 'labelKey'>} */ s) =>
    commands.register({ labelKey: `looks:cmd.${s.id.split('.')[1]}`, ...s });
  reg({
    id: 'looks.schedule',
    icon: 'palette',
    run: () => {
      const next = /** @type {const} */ ({ off: 'system', system: 'time', time: 'off' })[/** @type {'off'} */ (settings.get('looks.mode'))] || 'off';
      settings.set('looks.mode', next);
      o.say(`looks:note.mode-${next}`); // i18n-ok: a key, not words
    },
  });
  reg({
    id: 'looks.album-theme',
    icon: 'palette',
    run: () => {
      const a = album();
      if (!a) return void o.say('looks:note.noAlbum');
      const map = { ...settings.get('looks.albums') };
      if (map[a]) delete map[a];
      else map[a] = settings.get('theme.id');
      settings.set('looks.albums', map);
      o.say(map[a] ? 'looks:note.albumOn' : 'looks:note.albumOff');
    },
  });
  reg({ id: 'looks.fonts', icon: 'font', run: () => fonts.open(settings.get('looks.fonts')) });
  reg({ id: 'looks.fonts-close', hidden: true, when: () => fonts.isOpen(), run: () => fonts.close() });
  reg({ id: 'looks.fonts-save', hidden: true, when: () => fonts.isOpen(), run: () => (settings.set('looks.fonts', { ...settings.get('looks.fonts'), ...fonts.values() }), fonts.close()) });
  reg({ id: 'looks.fonts-reset', hidden: true, when: () => fonts.isOpen(), run: () => (settings.reset('looks.fonts'), fonts.close()) });
  reg({
    id: 'looks.import-wsz',
    icon: 'palette',
    async run() {
      const bytes = await o.bridge.looks?.wszDialog(t('looks:wszFile')).catch(() => null);
      if (bytes) await add(bytes, true);
    },
  });
  /* tests and drops: a skin's bytes */
  reg({ id: 'looks.wsz-bytes', hidden: true, run: async (/** @type {any} */ a) => add(await o.bridge.looks.wszBytes(a.bytes, a.name), true) });
  reg({ id: 'looks.decide', hidden: true, run: () => decide() });
  /* a file that appeared in the community folder: added, not worn */
  reg({ id: 'looks.found', hidden: true, run: (/** @type {any} */ f) => add(f.bytes, false) });
  reg({ id: 'looks.community', icon: 'folder', run: () => o.say('looks:note.community', { dir: S.community }) });

  /** Installs a .stacktheme's bytes; `wear` puts it on. @param {Uint8Array} bytes @param {boolean} wear */
  async function add(bytes, wear) {
    if (!theme || !o.bridge.theme) return null;
    const r = await o.bridge.theme.install(bytes);
    const e = r?.ok ? theme.catalog.add(r) : null;
    if (!e) return void o.say('looks:note.refused');
    S.added.push(e.id);
    if (wear) await theme.choose(e.id);
    o.say('looks:note.added', { name: e.theme.name });
    return e.id;
  }

  const ready = o.theme.then(async (th) => {
    theme = th;
    await i18n.load(['looks']);
    S.chosen = settings.get('theme.id');
    fonts.apply(settings.get('looks.fonts'));
    settings.subscribe('looks.fonts', () => fonts.apply(settings.get('looks.fonts')));
    settings.subscribe('looks', (k) => k !== 'looks.fonts' && void decide());
    /* a theme the user picks by hand is their choice, which the schedule returns to */
    settings.subscribe('theme.id', (_k, v) => v !== S.auto && (S.chosen = String(v)));
    dark.addEventListener('change', () => commands.run('looks.decide'));
    o.engine.events?.on?.('track', () => void decide());
    if (o.bridge.looks) {
      o.bridge.looks.onFound((/** @type {{name: string, bytes: Uint8Array}} */ f) => commands.run('looks.found', f));
      S.community = await o.bridge.looks.community().catch(() => '');
    }
    await decide();
  });
  ready.catch((e) => o.bridge.log?.('error', `looks: ${e?.stack || e}`));
  return { ready, hook: () => ({ why: S.why, chosen: S.chosen, community: S.community, added: [...S.added], birthday: isBirthday(new Date(), settings.get('looks.birthday')) }) };
}
