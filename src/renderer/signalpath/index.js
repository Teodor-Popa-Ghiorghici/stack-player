/* Native output and the signal path (B20), the app's side. Hands the engine a route that
   opens each track on the native path (stack-out, docs/decisions/008) when the mode asks
   for it and nothing in the DSP needs Web Audio; otherwise Web Audio, with the reason.
   Moves playback across, at the same place, when the mode or the DSP changes. The panel
   opens as an overlay (output.signal-path) or sits in the layout's 'signal-path' panel. */
import { createRoute } from '../engine/native/route.js';
import { createNativeVoices } from '../engine/native/voices.js';
import { blockers, decide } from '../../shared/signalpath/route.js';
import { nativeStages } from '../../shared/signalpath/stages.js';
import { registerPanel } from '../layout/panels.js';
import { registerOutputCommands } from './commands.js';
import { createPanel } from './panel.js';

/**
 * Call at module load (app.js does): the route must be in place before the first track.
 * @param {{commands: import('../../contracts/commands.js').Commands, settings: import('../../contracts/settings.js').Settings,
 *   i18n: import('../../contracts/i18n.js').I18n, engine: any, bridge: any, ready: Promise<unknown>,
 *   say: (key: string, p?: Record<string, unknown>) => void}} o
 */
export function mountOutput(o) {
  const { settings: s, engine, i18n } = o;
  /** @type {import('../engine/native/voices.js').OutputBridge | null} */
  const api = o.bridge.output || null;
  const cfg = api ? api.config() : { available: false, from: null, platform: '' };
  /** @type {{code: string, msg: string, holder?: string | null} | null} why native gave up, until the mode is chosen again */
  let fallen = null;
  /** @type {any} */
  let route = null;
  const webStages = engine.stages;
  const nativeMode = () => (s.get('output.mode') === 'exclusive' ? 'exclusive' : 'bitperfect');
  const blocking = () => blockers(webStages(), engine.params());
  const state = () => decide({ mode: /** @type {any} */ (s.get('output.mode')), available: !!cfg.available, blockers: blocking(), fallen: fallen?.code || null });
  /** @param {{code: string, msg: string, holder?: string | null}} f */
  const fall = (f) => {
    /* a track that is not a readable file says nothing about the device: the next one tries again */
    if (f.code !== 'nofile' && f.code !== 'file') fallen = f;
    o.bridge.log?.('warn', `native output: ${f.code} ${f.msg}`);
    o.say(`output:fallback.${f.code}`, { holder: f.holder || 'none' }); // i18n-ok: a key
    changed();
  };

  engine.setRoute((/** @type {any} */ vh, /** @type {any} */ mk) => {
    const native =
      api && cfg.available
        ? createNativeVoices({ ...vh, bridge: api, mode: nativeMode, onFallback: (f) => (fall(f), void engine.reroute(f.at)) })
        : null;
    return (route = createRoute({ web: mk(vh), native, want: () => state().native, fell: fall }));
  });
  engine.stages = () => {
    const web = webStages();
    const d = route?.native ? route.desc() : null;
    if (!d) return web;
    return nativeStages({ web, d, mode: nativeMode(), device: String(s.get('output.device') || ''), api: cfg.platform === 'win32' ? 'WASAPI' : 'ALSA' }); // i18n-ok: API names
  };

  /* a change of mode or DSP moves the playing track across, once things settle */
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null;
  /** @type {Promise<unknown>} */
  let moving = Promise.resolve();
  const check = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(async () => {
      timer = null;
      await moving.catch(() => {});
      if (engine.current() && route && state().native !== !!route.native) moving = engine.reroute();
      changed();
    }, 200);
  };
  /* a new mode or device always moves the track: the old device is let go of at once */
  s.subscribe('output', async (k, v) => {
    if (k === 'output.native') return;
    fallen = null;
    if (k === 'output.device') await api?.call('device', String(v || 'default')).catch(() => null);
    if (engine.current() && route && (route.native || state().native)) moving = engine.reroute();
    check();
  });
  s.subscribe('eq', check);
  const setParam = engine.setParam;
  engine.setParam = (/** @type {any[]} */ ...a) => (setParam(...a), check());
  for (const ev of ['track', 'state', 'output']) engine.events.on(ev, () => changed());

  /* the panel: overlay and layout panel */
  /** @type {Set<ReturnType<typeof createPanel>>} */
  const live = new Set();
  let queued = false;
  function changed() {
    if (queued || !live.size) return;
    queued = true;
    requestAnimationFrame(() => ((queued = false), live.forEach((p) => p.render())));
  }
  const make = () =>
    createPanel({
      commands: o.commands,
      settings: s,
      t: i18n.t,
      has: i18n.has,
      stages: () => (engine.current() ? engine.stages() : []),
      why: () => ({ why: state().why, stages: blocking().map((x) => (i18n.has(`output:stage.${x.id}`) ? i18n.t(`output:stage.${x.id}`) : x.label)), holder: fallen?.holder || null }),
      playing: () => engine.state() === 'playing',
      devices: async () => (api ? api.call('devices') : []),
    });
  const ovl = document.createElement('div');
  ovl.className = 'ovl sp-ovl';
  ovl.hidden = true;
  const box = document.createElement('div');
  box.className = 'ovl-box sp-box';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  ovl.append(box);
  /** @type {ReturnType<typeof createPanel> | null} */
  let main = null;
  /** @type {Element | null} */
  let back = null;
  function open() {
    if (!main) {
      main = make();
      box.append(main.el);
      document.body.append(ovl);
      loadCss();
    }
    box.setAttribute('aria-label', i18n.t('output:panel.title'));
    if (ovl.hidden) back = document.activeElement;
    ovl.hidden = false;
    live.add(main);
    main.render();
    void main.loadDevices();
    main.focus();
  }
  function close() {
    if (ovl.hidden) return;
    ovl.hidden = true;
    if (main) live.delete(main);
    /** @type {HTMLElement | null} */ (back)?.focus?.();
  }
  // ui-only: a press outside the box closes it
  ovl.addEventListener('mousedown', (ev) => void (ev.target === ovl && o.commands.run('output.close')));
  ovl.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') ev.stopPropagation(), o.commands.run('output.close');
  });
  registerPanel('signal-path', () => {
    const p = make();
    loadCss();
    return {
      mount: (host) => (host.append(p.el), live.add(p), p.render(), void p.loadDevices()),
      resize: () => p.render(),
      dispose: () => (live.delete(p), p.el.remove()),
    };
  });
  registerOutputCommands({ commands: o.commands, settings: s, t: i18n.t, say: o.say, open, close });
  o.ready
    .then(async () => {
      await i18n.load(['output']);
      if (api && cfg.available) await api.call('device', String(s.get('output.device') || 'default'));
    })
    .catch((/** @type {any} */ e) => o.bridge.log?.('error', `output: ${e?.stack || e}`));

  return {
    open,
    close,
    isOpen: () => !ovl.hidden,
    /** for specs and listen suites: the route as it stands */
    hook: () => ({ available: !!cfg.available, from: cfg.from, native: !!route?.native, want: state().native, why: state().why, fallen }),
    settled: () => moving,
  };
}

let cssLoaded = false;
function loadCss() {
  if (cssLoaded) return;
  cssLoaded = true;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./signalpath.css', import.meta.url).href;
  document.head.append(l);
}
