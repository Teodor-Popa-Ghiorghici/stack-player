/* Composition root: builds the contracts once and hands them to each area. Areas
   (engine/, face/, library/ ...) add one import + one mount line each, at the end. */
import { bridge } from './bridge.js';
import { createCommands } from '../contracts/commands.js';
import { createI18n } from '../contracts/i18n.js';
import { createSettings } from '../contracts/settings.js';
import { createTestHook } from '../contracts/testhook.js';
import { SCHEMAS } from '../shared/settings/schema/index.js';
import { createFakeLibrary } from '../contracts/library.js';
import { createEngine } from './engine/engine.js';
import { createImports } from './library/imports.js';
import { mountStack } from './library/stack.js';
import { registerFaceCommands } from './face/commands.js';
import { selectLibrary } from '../shared/library-model/client.js';

performance.mark('stack:boot');

addEventListener('error', (e) =>
  bridge.log('error', e.message, { at: `${e.filename}:${e.lineno}` }),
);
addEventListener('unhandledrejection', (e) =>
  bridge.log('error', `unhandled rejection: ${e.reason?.stack || e.reason}`),
);

const commands = createCommands();
const settings = createSettings({ schemas: SCHEMAS, backend: bridge.settings });
const i18n = createI18n({
  load: async (lang, ns) => {
    const res = await fetch(`../../locales/${lang}/${ns}.json`);
    return res.ok ? res.json() : null;
  },
});
/* B09: FFmpeg sidecar -> AudioWorklet -> the legacy DSP chain. Files imported by hand go
   to the decoder once as bytes; the fake library's tracks (no file here) play as silence. */
const imports = createImports();
/** @type {Set<string>} */
const sentImports = new Set();
const engine = createEngine({
  decode: /** @type {any} */ (bridge).decode,
  testMode: bridge.testMode,
  log: bridge.log,
  async source(t) {
    if (!t.id.startsWith('imp-')) return { path: t.path };
    if (sentImports.has(t.id)) return { key: t.id, name: t.path };
    const bytes = await imports.bytes(t);
    if (!bytes) return { path: t.path };
    sentImports.add(t.id);
    return { key: t.id, name: t.path, bytes };
  },
  xfade: () => ({ mode: settings.get('engine.crossfade'), seconds: settings.get('engine.crossfadeSeconds') }),
  device: { get: () => settings.get('engine.device'), set: (id) => settings.set('engine.device', id) },
});
/* the app's library: B10 picks the database or the fixture at boot (library.source); tests
   may hand it a FakeLibrary (legacy.load-fake-library) */
const lib = { current: createFakeLibrary({ tracks: [] }) };
/** @type {ReturnType<typeof mountStack> | null} */
let stack = null;

/** Everything areas need. Passed to each area's mount(ctx). */
export const ctx = { bridge, commands, settings, i18n, engine };

commands.register({
  id: 'app.quit',
  labelKey: 'app:cmd.quit',
  keys: ['Ctrl+Q'],
  run: () => bridge.quit(),
});

async function boot() {
  await settings.ready();
  settings.subscribe('engine.crossfade', () => engine.applyXfade());
settings.subscribe('engine.crossfadeSeconds', () => engine.applyXfade());
  await i18n.setLang(settings.get('app.lang'));
  await i18n.load(['app', 'face', 'library']);
  lib.current = await selectLibrary({
    source: settings.get('library.source'),
    bridge: bridge.library,
    fakeData: () => fetch('../../fixtures/library-fake.json').then((r) => (r.ok ? r.json() : null), () => null),
  });
  void (/** @type {any} */ (lib.current).watch?.(settings.get('library.watch')));
  render();
  await stack?.reload();
  /* B09: the output exists before the first play (the tap and the meters need it) */
  await engine.warm().catch((e) => bridge.log('warn', `audio output: ${e?.message || e}`));
  performance.mark('stack:ready');
  bridge.log('info', 'ready', { ms: Math.round(performance.now()) });
}

function render() {
  const root = /** @type {HTMLElement} */ (document.getElementById('app'));
  const h1 = document.createElement('h1');
  h1.className = 'sr-only';
  h1.textContent = i18n.t('app:title');
  root.replaceChildren(h1);
  stack = mountStack({
    root, engine, settings, imports, commands, library: () => lib.current, t: i18n.t,
    pickFolder: async () => (bridge.dialog ? bridge.dialog.folder() : null),
  });
  registerFaceCommands({ commands, engine, stack, lib, testMode: bridge.testMode });
  root.setAttribute('aria-busy', 'false');
  document.title = i18n.t('app:title');
}

const ready = boot();

if (bridge.testMode) {
  /** @type {any} */ (globalThis).__stack = createTestHook({
    ready,
    commands,
    engine,
    state: () => ({
      lang: i18n.lang(),
      title: document.title,
      face: stack && {
        discs: stack.face.S.list.length,
        folder: stack.face.S.folder,
        current: engine.current()?.id ?? null,
        queue: engine.queue.list().length,
        index: engine.queue.index(),
        eq: [.../** @type {any} */ (engine).params().eq],
        eqOn: /** @type {any} */ (engine).params().eqOn,
        tab: stack.face.S.tab,
      },
    }),
  });
  /* B02: the master's analyser, so a spec can tell sound from silence until B04's tap */
  /** @type {any} */ (globalThis).__stack.debugAnalyser = () => engine.analysers.anL;
  /* B09: the engine itself, for listen suites and specs (stages, queue, seek) */
  /** @type {any} */ (globalThis).__stack.engine = engine;
  /** @type {any} */ (globalThis).__stack.settings = settings;
}
import { installTap } from './engine/tap/tap.js';
if (bridge.testMode) installTap(/** @type {any} */ (globalThis).__stack);

/* B11: keys (the keymap, keys.json, Settings > Keys, global hotkeys) and the Ctrl+K palette */
import { mountKeys } from './keys/index.js';
import { mountPalette } from './palette/index.js';
const keys = mountKeys({ commands, settings, i18n, bridge, ready: ready.then(() => i18n.load(['commands'])) });
mountPalette({
  commands,
  settings,
  i18n,
  library: () => lib.current,
  keyHint: (id) => (keys.store.keymap().byId.get(id) || []).slice(0, 1).map(keys.label).join(''),
});

import { mountShell } from './shell/index.js';
ready.then(() => mountShell(ctx)).catch((e) => bridge.log('error', `shell: ${e?.stack || e}`));

/* B10: "Where is your music?" on the very first run */
import { mountFirstRun } from './firstrun/index.js';
ready.then(() => mountFirstRun({ commands, settings, t: i18n.t, library: () => lib.current, host: document.body })).catch((e) => bridge.log('error', `firstrun: ${e?.stack || e}`));

/* B09: the engine's commands (play, pause, seek, output device) */
import { registerEngineCommands } from './engine/commands.js';
ready.then(() => registerEngineCommands({ commands, engine, i18n })).catch((e) => bridge.log('error', `engine commands: ${e?.message || e}`));
/* B14: languages and personal labels (right-click > Rename). After a change of language
   or label the screen is relabelled in place; the library's rows are drawn again and the
   chin's key hint is rebuilt from the user's keymap. */
import { mountLabels } from './labels/index.js';
const labels = mountLabels({ commands, settings, i18n, bridge, ready });
Promise.all([ready, keys.loaded]).then(() => {
  const X = stack?.face.scope;
  if (!X) return;
  X.keyOf = (/** @type {string} */ id) => (keys.store.keymap().byId.get(id) || []).slice(0, 1).map(keys.label).join('');
  /* rows and tiles keep their nodes while their identity holds: forget it so they are drawn in the new words */
  labels.after(() => (X.relabelChin?.(), document.querySelectorAll('.lb [data-key]').forEach((e) => delete (/** @type {HTMLElement} */ (e)).dataset.key), stack?.lib.refresh()));
  keys.store.events.on('changed', () => X.relabelChin?.());
  X.relabelChin?.();
}).catch((e) => bridge.log('error', `labels: ${e?.stack || e}`));
/* B14 tests: the face's words as drawn last frame (key, text, width, room, squeeze) */
if (bridge.testMode)
  /** @type {any} */ (globalThis).__stack.faceLabels = () =>
    (stack?.face.scope.F.labels || []).map((/** @type {any} */ l) => ({ key: l.key, text: l.text, w: l.w, max: l.max, squeeze: l.squeeze, x: l.x, y: l.y, bw: l.bw, bh: l.bh }));
/* B14 tests: every word whole and translated (observe scenario `labels`) */
import { checkWords } from './labels/check.js';
if (bridge.testMode)
  /** @type {any} */ (globalThis).__stack.checkWords = (/** @type {number} */ min) => {
    const r = checkWords({ lang: i18n.lang(), faceLabels: () => (/** @type {any} */ (globalThis)).__stack.faceLabels(), minSqueeze: min });
    if (r.clipped.length || r.untranslated.length || r.squeezed.length) throw new Error(`words: ${JSON.stringify(r)}`);
    return r.measured;
  };

/* B18: themes. Worn once the face exists; the face, the page and the overlays re-skin in place. */
import { mountTheme } from './theme/index.js';
const theme = mountTheme({ commands, settings, i18n, bridge, engine, face: () => stack?.face, ready });
theme.catch((e) => bridge.log('error', `theme: ${e?.stack || e}`));
if (bridge.testMode) /** @type {any} */ (globalThis).__stack.theme = theme;

/* B16: playlists, smart playlists, ratings, shuffle modes, sleep timer, history, year in
   review. Mounted before boot draws the library, so a playlist can be the place it opens on. */
import { mountPlaylists } from './playlists/index.js';
void i18n.load(['playlists']);
const playlists = mountPlaylists({ commands, settings, i18n, engine, bridge, library: () => lib.current, ui: () => stack?.lib.L ?? null });
ready.then(() => playlists.attach()).catch((e) => bridge.log('error', `playlists: ${e?.stack || e}`));
if (bridge.testMode)
  /** @type {any} */ (globalThis).__stack.playlists = () => ({ transport: playlists.P.transport.state(), log: playlists.log.state(), rows: playlists.P.rows });

/* B19: the layout (presets, toolbars, panels) and edit mode (the wrench). A profile's keys
   are worn through the keys store: cleared, then each saved chord bound again. */
import { mountLayout } from './layout/index.js';
import { createEditMode } from './editmode/index.js';
import { parseKeysFile } from '../shared/commands/keysfile.js';
const layout = Promise.all([ready, keys.loaded, theme]).then(() => mountLayout({
  commands, i18n, settings, bridge, engine, ready, stack: () => stack,
  editmode: createEditMode,
  keys: {
    file: () => keys.store.file(),
    wear: async (raw) => {
      const f = parseKeysFile(raw);
      await keys.store.resetAll();
      for (const [id, chords] of Object.entries(f.keys)) for (const c of chords.slice(0, 1)) await keys.store.bindKey(id, c);
      for (const [id, chords] of Object.entries(f.global)) for (const c of chords.slice(0, 1)) await keys.store.bindGlobal(id, c);
    },
  },
}));
layout.catch((e) => bridge.log('error', `layout: ${e?.stack || e}`));
if (bridge.testMode) /** @type {any} */ (globalThis).__stack.layout = layout;

/* B22: accessibility. The face's controls as real elements (Tab, screen readers), the keys a
   focused control needs, the focus ring, UI scale, reduced motion, "now playing" aloud.
   Mounted before the layout, so the panels' parts of the face are mirrored too. */
import { mountA11y } from './a11y/index.js';
const a11y = ready.then(async () => {
  await i18n.load(['a11y']);
  return stack ? mountA11y({ commands, settings, i18n, bridge, engine, face: stack.face, guards: keys.guards }) : null;
});
a11y.catch((e) => bridge.log('error', `a11y: ${e?.stack || e}`));
if (bridge.testMode) /** @type {any} */ (globalThis).__stack.a11y = a11y;

/* B12: loudness (ReplayGain modes, headroom, the true-peak limiter, clip lamps, the
   background loudness scan). Mounted at load: the engine's output must open with it. */
import { mountLoudness } from './engine/loudness/index.js';
const loudness = mountLoudness({ commands, settings, i18n, engine, bridge, ready, say: (k, p) => stack?.face.say(k, p) });
if (bridge.testMode) /** @type {any} */ (globalThis).__stack.loudness = loudness;

/* B13: the lyrics panel (layout panel 'lyrics', the Lyrics First preset) and its sources */
import { mountLyrics } from './lyrics/index.js';
const lyricsArea = mountLyrics({ bridge, engine, settings, commands, i18n, ready });
if (bridge.testMode) {
  /** @type {any} */ (globalThis).__stack.lyrics = lyricsArea.hook;
  /** @type {any} */ (globalThis).__stack.lyricsHold = (/** @type {number} */ ms) => lyricsArea.lyrics.hold(ms);
}

/* B21: Now Playing (layout panel 'now-playing', Theater, disc styles), the visuals (panel
   'visuals') and the mini player's window. Registered at load, before the layout's first
   render; the disc follows the worn theme's `disc` unless the listener chose one. */
import { createArt } from './nowplaying/art.js';
import { mountVisuals } from './visuals/index.js';
import { mountNowPlaying } from './nowplaying/index.js';
import { mountMiniLink } from './mini/link.js';
void i18n.load(['nowplaying']);
const npArt = createArt({ engine, face: () => stack?.face, library: () => lib.current });
const npInks = () => /** @type {Record<string, string>} */ (stack?.face?.P || {});
/** @type {string | undefined} */
let npThemeDisc;
theme.then((th) => {
  const read = () => { npThemeDisc = th?.current()?.theme?.disc; nowPlaying.theater.refresh(); };
  settings.subscribe('theme', () => setTimeout(read, 0));
  read();
}).catch(() => {});
const visuals = mountVisuals({ commands, settings, i18n, engine, inks: npInks, art: npArt.get, onArt: (f) => void npArt.on(f) });
const nowPlaying = mountNowPlaying({ commands, settings, i18n, engine, art: npArt, inks: npInks, themeDisc: () => npThemeDisc, visual: visuals.create });
const mini = mountMiniLink({ bridge, commands, settings, i18n, engine, lyrics: () => lyricsArea.lyrics, face: () => stack?.face, art: npArt });
if (bridge.testMode)
  /** @type {any} */ (globalThis).__stack.nowplaying = () => ({ ...nowPlaying.hook(), visuals: visuals.hook(), mini: mini.hook(), themeDisc: npThemeDisc });

/* B17: the parametric EQ (profiles, AutoEq import, per device / album / genre, A/B, crossfeed,
   swap, polarity). Mounted at load: the engine's output must open with the EQ stage in it. */
import { mountEq } from './eq/index.js';
const eqArea = mountEq({ commands, settings, i18n, engine, bridge, ready, face: () => stack?.face });
if (bridge.testMode) /** @type {any} */ (globalThis).__stack.eq = eqArea;

/* B15: lyrics tools (Get lyrics with an AI, .lrc folder import, tap-to-sync) */
import { mountLyricsTools } from './lyrics-tools/index.js';
const lyricsTools = mountLyricsTools({ commands, settings, i18n, engine, bridge, library: () => lib.current, ui: () => stack?.lib.L ?? null, lyricsNow: () => lyricsArea.lyrics.get() });
if (bridge.testMode) /** @type {any} */ (globalThis).__stack.lyricsTools = lyricsTools.hook;

/* B26: playback extras (quick skip lengths, speed with pitch kept, a wait step for sequences) */
import { mountPlayback } from './playback/index.js';
const playback = mountPlayback({ commands, settings, i18n, ready, say: (k, p) => stack?.face.say(k, p) });
if (bridge.testMode) /** @type {any} */ (globalThis).__stack.playback = playback.hook;
/* B20: native output (stack-out: exclusive / bit-perfect) and the signal path panel.
   Mounted at load: the engine's route must be in place before the first track opens. */
import { mountOutput } from './signalpath/index.js';
const outputArea = mountOutput({ commands, settings, i18n, engine, bridge, ready, say: (k, p) => stack?.face.say(k, p) });
if (bridge.testMode) /** @type {any} */ (globalThis).__stack.output = outputArea;
/* B26: library tools (duplicate finder, cover art manager, liner notes, on this day) */
import { mountLibraryTools } from './library-tools/index.js';
const libraryTools = mountLibraryTools({ commands, settings, i18n, engine, bridge, ready, say: (k, p) => stack?.face.say(k, p) });
if (bridge.testMode) /** @type {any} */ (globalThis).__stack.libraryTools = libraryTools.hook;
/* B26: the batch tag editor (real tags into FLAC and MP3 files, preview first, one Undo) */
import { mountTagEditor } from './tag-edit/index.js';
const tagEditor = mountTagEditor({ commands, settings, i18n, bridge, ready, ui: () => stack?.lib.L ?? null });
if (bridge.testMode) /** @type {any} */ (globalThis).__stack.tagEditor = tagEditor.hook;
/* B26: analysis (live LUFS and true peak, goniometer, spectrogram, album DR and transcode check) */
import { mountAnalysis } from './analysis/index.js';
const analysis = mountAnalysis({ commands, i18n, engine, bridge, settings, inks: () => /** @type {Record<string, string>} */ (stack?.face?.P || {}) });
if (bridge.testMode) /** @type {any} */ (globalThis).__stack.analysis = analysis.hook;
/* B26: looks (theme schedule and album rules, birthday, fonts per role, community folder, .wsz) */
import { mountLooks } from './looks/index.js';
const looks = mountLooks({ commands, settings, i18n, engine, bridge, theme, say: (k, p) => stack?.face.say(k, p) });
if (bridge.testMode) /** @type {any} */ (globalThis).__stack.looks = looks.hook;
