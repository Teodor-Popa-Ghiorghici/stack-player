/* Composition root: builds the contracts once and hands them to each area. Areas
   (engine/, face/, library/ ...) add one import + one mount line each, at the end. */
import { bridge } from './bridge.js';
import { createCommands } from '../contracts/commands.js';
import { createI18n } from '../contracts/i18n.js';
import { createSettings } from '../contracts/settings.js';
import { createNullEngine } from '../contracts/engine.js';
import { createTestHook } from '../contracts/testhook.js';
import { SCHEMAS } from '../shared/settings/schema/index.js';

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
const engine = createNullEngine();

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
  await i18n.setLang(settings.get('app.lang'));
  await i18n.load(['app']);
  render();
  performance.mark('stack:ready');
  bridge.log('info', 'ready', { ms: Math.round(performance.now()) });
}

function render() {
  const root = /** @type {HTMLElement} */ (document.getElementById('app'));
  const h1 = document.createElement('h1');
  h1.textContent = i18n.t('app:title');
  const p = document.createElement('p');
  p.textContent = i18n.t('app:tagline', { version: bridge.version });
  root.replaceChildren(h1, p);
  root.setAttribute('aria-busy', 'false');
  document.title = i18n.t('app:title');
}

const ready = boot();

if (bridge.testMode) {
  /** @type {any} */ (globalThis).__stack = createTestHook({
    ready,
    commands,
    engine,
    state: () => ({ lang: i18n.lang(), title: document.title }),
  });
}

import { mountShell } from './shell/index.js';
ready.then(() => mountShell(ctx)).catch((e) => bridge.log('error', `shell: ${e?.stack || e}`));
