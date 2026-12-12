/* The rack face (the gift's apps/hifi/index.js mount()): one canvas drawn in a 480 x 386
   room, a hidden file input behind the tray, a real text field laid over the search slot,
   and the chin bar. It plays only through the engine contract; the knobs and switches are
   the face's state and are handed to the engine each frame, as the gift's applyAll did. */
import { resolveTheme } from '../../shared/theme/resolve.js';
import { BY_NAME } from '../../shared/theme/tokens.js';
import { EQ_BANDS } from '../engine/chain/chain.js';
import { createPrims } from './prims.js';
import { createUnitsA } from './units_a.js';
import { createUnitsB } from './units_b.js';
import { createList } from './list.js';
import { createDraw } from './draw.js';
import { createMeters } from './meters.js';
import { createKnobs } from './knobs.js';
import { createPress } from './press.js';
import { createTransport } from './transport.js';
import { attachInput } from './input.js';
import { attachChin } from './chin.js';
import { createViews } from './views.js';
import { initialState, PARAM_KEYS, TRANSPORT_KEYS } from './state.js';

/** frames are 16.7 ms apart at 60 Hz: wait for the second one after a draw */
const CALM_FRAME_MS = 24;

/**
 * @param {{host: HTMLElement, engine: any, settings: import('../../contracts/settings.js').Settings,
 *   importFiles: (files: File[]) => void, setTab: (id: string) => void, onTheme: (P: Record<string, string>) => void,
 *   t?: (key: string, params?: Record<string, any>) => string}} o
 */
export function mountFace(o) {
  const { host, engine, settings } = o;
  /** @type {Array<() => void>} */
  const offs = [];
  const listen = { on(/** @type {EventTarget} */ t, /** @type {string} */ type, /** @type {any} */ fn) { t.addEventListener(type, fn); offs.push(() => t.removeEventListener(type, fn)); } };

  const wrap = document.createElement('div');
  wrap.className = 'gamepane hifipane';
  const cv = document.createElement('canvas');
  cv.width = 480; cv.height = 386;                /* until the first frame measures what it is shown at */
  cv.className = 'gamecv hificv';
  cv.tabIndex = 0;
  wrap.appendChild(cv);
  /* the cassette slot: a file input nobody ever sees */
  const pick = document.createElement('input');
  pick.type = 'file'; pick.accept = 'audio/*,.flac,.m4a,.opus,.ogg,.aac,.wma'; pick.multiple = true; pick.style.display = 'none';
  wrap.appendChild(pick);
  /* the search slot is a real text field laid over the glass: a Japanese or Korean title is typed through the system's own input method, which a bare key press cannot be */
  const search = document.createElement('input');
  search.type = 'text'; search.className = 'stsearch'; search.autocomplete = 'off'; search.spellcheck = false;
  wrap.appendChild(search);
  host.appendChild(wrap);
  /* the face keeps its shape and takes all the room the pane has (the gift's window manager did this) */
  const layout = () => {
    const r = wrap.getBoundingClientRect(), aw = r.width - 8, ah = r.height - 8;
    if (aw < 8 || ah < 8) return;
    const w = Math.floor(Math.min(aw, ah * 480 / 386));
    cv.style.width = w + 'px'; cv.style.height = Math.round(w * 386 / 480) + 'px';
  };
  const ro = new ResizeObserver(layout); ro.observe(wrap); offs.push(() => ro.disconnect());

  const g = /** @type {CanvasRenderingContext2D} */ (cv.getContext('2d'));
  g.imageSmoothingEnabled = false;
  const S = initialState(settings);
  /* the inks, font and text scale start as the Holytron Rack; the theme area (B18) calls look() */
  const rack = resolveTheme(/** @type {any} */ ({ id: 'holytron-rack' }));
  const F = { g, K: 1, P: Object.assign({}, rack.inks), base: rack.inks, album: 'full', LIFT: {}, hits: /** @type {any[]} */ ([]), S,
    t: o.t || ((/** @type {string} */ k) => k), labels: /** @type {any[]} */ ([]),
    FS: Number(BY_NAME.get('face.textScale')?.def), font: String(BY_NAME.get('font.face')?.def), away: new Set(),
    /** @type {((surface: string, x: number, y: number, w: number, h: number) => void) | undefined} */ texture: undefined };
  /* a note on the status line is kept as its key, so it follows a change of language */
  /** @param {string} key @param {Record<string, any>} [p] */
  const say = (key, p) => { S.note = { k: key, p }; S.noteT = 3.2; };
  const persist = () => {
    for (const k of ['vol', ...TRANSPORT_KEYS, 'tab', 'view']) if (settings.get(`face.${k}`) !== S[k]) settings.set(`face.${k}`, S[k]);
  };

  /** @type {any} */
  const X = { F, cv, wrap, search, pick, say, persist, engine, settings, listen, slot: null, setTab: o.setTab, onTheme: o.onTheme, importFiles: o.importFiles };
  /* every action runs as a command (face/commands.js). The registry arrives after the
     face is mounted (registerFaceCommands sets X.cmd); a failure is logged, never thrown
     into an event handler. */
  X.cmd = null;
  X.commands = {
    run: (/** @type {string} */ id, /** @type {any} */ args) =>
      (kick(), X.cmd) ? X.cmd.run(id, args).catch((/** @type {any} */ e) => console.error(`command ${id} failed: ${e?.message || e}`)) : Promise.resolve(),
  };
  X.fit = () => {
    /* B23: in a layout the face is parked off screen at a fixed 1600 x 1290 and only copied
       into its panels; drawing it that big every frame cost most of the CPU (lyrics layout:
       the copies alone were 58 % of a playing core). It is drawn at the largest scale a panel
       shows it at instead, so each panel's copy is 1:1 or a small reduction. */
    const need = Math.max(0, ...[...(X.views || [])].map((/** @type {any} */ v) => (v.need ? v.need() : 0)));
    const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    if (!need && r.width < 8) return;
    const w = Math.min(2600, need ? Math.max(480, Math.round(480 * need)) : Math.round(r.width * dpr)), h = Math.round(w * 386 / 480);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; g.imageSmoothingEnabled = false; }
    F.K = cv.width / 480;
    g.setTransform(F.K, 0, 0, F.K, 0, 0);
  };
  X.prims = createPrims(F);
  const met = createMeters(S, engine);
  X.M = met.M;
  X.knobs = createKnobs(S, say);
  X.list = createList(X);
  X.transport = createTransport(S, engine, X.list.view);
  X.unitsA = createUnitsA(X);
  X.unitsB = createUnitsB(X);
  const { draw, theme, retheme } = createDraw(X);
  X.press = createPress(X);
  attachChin(X);
  attachInput(X);
  const views = createViews(X);

  /* ---- the engine: what it is doing, and what the face has set ---- */
  /** @type {Map<string, number>} */
  let idIx = new Map();
  /** @param {any[]} discs */
  function setList(discs) {
    kick();
    S.list = discs;
    idIx = new Map(discs.map((d, i) => [d.id, i]));
  }
  /* A preset picked with 1-9 is the curve the next discs inherit too, unless a disc has an
     EQ of its own saved with it: otherwise the first track change put the flat curve back. */
  const eqFor = (/** @type {any} */ t) => {
    const own = settings.get('face.discEq')[t.id];
    return (own && own.some((/** @type {number} */ v) => v)) || !S.preset ? (own || []) : S.preset;
  };
  offs.push(engine.events.on('track', (/** @type {any} */ e) => {
    const i = e.track ? idIx.get(e.track.id) : undefined;
    S.disc = 1; S.marquee = 0;                       /* the lift-and-drop */
    if (i == null) return;
    const q = eqFor(S.list[i]);
    for (let b = 0; b < EQ_BANDS.length; b++) S.eq[b] = q[b] || 0;
  }));
  /** @type {Record<string, any>} */
  const sent = {};
  function sync() {
    for (const k of PARAM_KEYS) {
      const v = k === 'eq' ? S.eq.join() : S[k];
      if (sent[k] !== v) { sent[k] = v; engine.setParam(k === 'eq' ? 'eq' : 'amp', k, k === 'eq' ? S.eq : S[k]); }
    }
    for (const k of TRANSPORT_KEYS) if (sent[k] !== S[k]) { sent[k] = S[k]; engine.setParam('transport', k, S[k]); }
    const c = engine.current();
    S.ix = c ? idIx.get(c.id) ?? -1 : -1;
    S.playing = engine.state() === 'playing';
    S.pos = engine.clock();
    S.dur = engine.duration();
    if (S.ix >= 0 && S.dur && !S.list[S.ix].dur) S.list[S.ix].dur = S.dur;
  }

  /* B09 idle throttling: every frame only while something moves (playing, a needle
     settling, a tray, a note, a disc change); at rest, and while the window is hidden,
     nothing is drawn until input, a command or the engine wakes it. */
  let raf = 0, last = 0, alive = true, busyUntil = 0;
  const kick = () => {
    if (!alive) return;
    if (!raf && !document.hidden) raf = requestAnimationFrame(frame);
  };
  X.kick = kick;
  /* a click must hit what is on screen now: draw a pending frame before reading hit areas */
  X.flush = () => {
    if (raf) { cancelAnimationFrame(raf); raf = 0; frame(performance.now()); }
  };
  const busy = () =>
    S.playing || S.noteT > 0 || S.disc > 0.001 || Math.abs(S.tray - (S.trayDir > 0 ? 1 : 0)) > 0.002 ||
    S.vuL > 0.002 || S.vuR > 0.002 || S.glow > 0.01 || performance.now() < busyUntil;
  /* B23: playing and left alone, the face is drawn 30 times a second, not 60 (software-drawn
     canvases cost most of a core at 60); a touch, a key or a change of track draws every frame */
  let lastInput = -1e9, lastDraw = 0;
  const touch = () => { lastInput = performance.now(); kick(); };
  for (const ev of ['pointermove', 'pointerdown', 'pointerup', 'wheel', 'keydown', 'keyup', 'drop']) listen.on(window, ev, touch);
  listen.on(window, 'resize', kick);
  listen.on(document, 'visibilitychange', kick);
  for (const ev of ['state', 'track', 'seeked', 'queue']) offs.push(engine.events.on(ev, () => { busyUntil = performance.now() + 500; kick(); }));
  /** @param {number} ts */
  function frame(ts) {
    raf = 0;
    if (!alive) return;
    if (S.playing && ts - lastDraw < CALM_FRAME_MS && ts - lastInput > 1500 && S.disc < 0.001 && !S.noteT && performance.now() > busyUntil) {
      raf = requestAnimationFrame(frame);
      return;
    }
    lastDraw = ts;
    const dt = Math.min(0.1, (ts - last) / 1000 || 0); last = ts;
    sync();
    if (S.noteT > 0) { S.noteT -= dt; if (S.noteT <= 0) S.note = ''; }
    S.marquee += dt * 26;
    if (S.playing) { S.spin += dt * 3.4 * S.speed; S.sheen -= dt * 1.1; }
    S.disc = Math.max(0, S.disc - dt * 1.6);
    const wantTray = S.trayDir > 0 ? 1 : 0;
    S.tray += (wantTray - S.tray) * Math.min(1, dt * 5);
    if (S.trayDir > 0 && S.tray > 0.98) S.trayDir = 0;
    theme(dt);
    if (S.tab === 'player') { met.meters(dt); draw(); for (const v of X.views) v.blit(); }
    if (document.hidden) return;
    /* the peak marks would take seconds to fall at full frame rate: once the needles rest, so do they */
    if (!S.playing && S.vuL <= 0.002 && S.vuR <= 0.002) { S.peakL = S.vuL; S.peakR = S.vuR; }
    /* at rest nothing on the face changes (the marquee waits with the music) */
    if (busy()) raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  setTimeout(() => cv.focus(), 40);

  return {
    S, cv, wrap, setList, say, preset: X.knobs.preset, scope: X, persist, transport: X.transport, view: X.list.view,
    pickFiles: () => { S.trayDir = 1; pick.click(); },
    /* B19: the layout's hold on the face. part(name, host) shows a part of it in a panel
       (views.js PARTS); setAway names the buttons moved off it; route says what a press
       and a right-click on a face button run ({id, args} or null for the default). */
    part: views.view,
    get chinDock() { return /** @type {HTMLElement} */ (X.chinDock); },
    /** @param {Iterable<string>} ids */
    setAway(ids) { F.away = new Set(ids); kick(); },
    /** @param {{press: (id: string) => any, alt: (id: string) => any}} r */
    route(r) { X.buttonPress = r.press; X.buttonAlt = r.alt; },
    /** the face's buttons where they were drawn last frame, in its room's coordinates */
    buttons: () => F.hits.filter((/** @type {any} */ h) => h.k === 'btn').map((/** @type {any} */ h) => ({ id: h.id, x: h.x, y: h.y, w: h.w, h: h.h })),
    get P() { return F.P; },
    /**
     * Wear a theme (B18): its inks, how much album colour, its face font and text scale,
     * and a painter for the metal and glass textures. Takes effect on the next frame.
     * @param {{inks: Record<string, string>, album: string, FS: number, font: string, texture?: (surface: string, x: number, y: number, w: number, h: number) => void}} l
     */
    look(l) {
      F.base = l.inks; F.album = l.album; F.FS = l.FS; F.font = l.font; F.texture = l.texture;
      retheme();
    },
    /** @param {string} id */
    show(id) { S.tab = id; kick(); wrap.style.display = X.bar.style.display = id === 'player' ? '' : 'none'; if (id === 'player') cv.focus(); persist(); },
    destroy() { alive = false; cancelAnimationFrame(raf); offs.forEach((f) => f()); },
  };
}
