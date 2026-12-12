/* The mini player's page (B21), in its own small window. It shows what the main window
   sends (src/renderer/mini/link.js) and asks it to act through a few commands; it plays
   nothing and reads no files. Its own command registry forwards each command over IPC,
   so handlers here only run commands, as everywhere else. */
import { createCommands } from '../../contracts/commands.js';
import { createI18n } from '../../contracts/i18n.js';
import { clockAt, sizeOf } from '../../shared/nowplaying/index.js';
import { buildMini } from './view.js';

/** @type {any} */
const stack = /** @type {any} */ (globalThis).stack;
const m = stack?.mini;
const commands = createCommands();
const i18n = createI18n({
  load: async (lang, ns) => {
    const res = await fetch(`../../../locales/${lang}/${ns}.json`);
    return res.ok ? res.json() : null;
  },
});
for (const id of ['player.prev', 'player.toggle', 'player.next', 'mini.toggle', 'mini.size-s', 'mini.size-m', 'mini.size-l', 'mini.on-top', 'mini.main'])
  commands.register({ id, labelKey: 'nowplaying:title', run: () => m?.command(id) });

const root = /** @type {HTMLElement} */ (document.getElementById('mini'));
const v = buildMini(root, commands);
/** @type {any} */
let st = null;
let art = '';
let lang = '';
let raf = 0;

function tick() {
  raf = 0;
  if (!st) return;
  const p = clockAt(st, Date.now());
  v.position(p, st.dur);
  if (st.playing && document.visibilityState === 'visible') raf = requestAnimationFrame(() => setTimeout(tick, 250));
}

async function wear(/** @type {any} */ s) {
  if (lang !== s.lang) { lang = s.lang; await i18n.setLang(s.lang || 'en'); await i18n.load(['nowplaying']); }
  for (const [k, val] of Object.entries(s.look || {})) if (/^--[a-z-]+$/.test(k)) document.documentElement.style.setProperty(k, String(val));
  if (s.art !== '\u0000same') art = /^data:image\/png;base64,/.test(s.art) ? s.art : '';
  st = s;
  v.show(s, art, i18n.t);
  root.setAttribute('aria-busy', 'false');
  cancelAnimationFrame(raf);
  tick();
}

if (m) {
  m.onState((/** @type {any} */ s) => void wear(s).catch((e) => console.error(`mini: ${e?.message || e}`)));
  m.ready();
}
document.addEventListener('visibilitychange', () => (cancelAnimationFrame(raf), tick()));
addEventListener('resize', () => (root.dataset.size = sizeFor(innerHeight)));
root.dataset.size = sizeFor(innerHeight);

/** Which layout the window's height allows (the window is sized from MINI_SIZES). @param {number} h */
function sizeFor(h) {
  return sizeOf(h < 100 ? 's' : h < 200 ? 'm' : 'l');
}
/* test hook: the mini's own state, as drawn */
if (stack?.testMode) /** @type {any} */ (globalThis).__mini = () => ({ title: v.el.title.textContent, line: v.el.line.textContent, size: root.dataset.size, playing: !!st?.playing });
