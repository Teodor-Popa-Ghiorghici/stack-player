/* The signal path panel (B20): every stage from file to device, green when it leaves the
   samples alone, amber when it changes them, grey when off, each with its reason. The
   verdict on top names what processes the sound. Used in the overlay and the layout's
   'signal-path' panel. Built from engine.stages(); nothing here decides anything. */
import { verdict } from '../../shared/signalpath/stages.js';
import { MODES } from './commands.js';

/** @typedef {import('../../contracts/engine.js').Stage} Stage */

/**
 * @param {{commands: import('../../contracts/commands.js').Commands, settings: import('../../contracts/settings.js').Settings,
 *   t: (k: string, p?: Record<string, string | number>) => string, has: (k: string) => boolean,
 *   stages: () => Stage[], why: () => {why: string | null, stages: string[], holder: string | null},
 *   playing: () => boolean, devices: () => Promise<{id: string, label: string}[]>}} o
 */
export function createPanel(o) {
  const { t } = o;
  const el = document.createElement('div');
  el.className = 'sp';
  const head = document.createElement('p');
  head.className = 'sp-verdict';
  head.setAttribute('role', 'status');
  const why = document.createElement('p');
  why.className = 'sp-why';
  const bar = document.createElement('div');
  bar.className = 'sp-bar';
  bar.setAttribute('role', 'group');
  /** @type {Record<string, HTMLButtonElement>} */
  const modeBtn = {};
  for (const m of MODES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sp-btn';
    b.dataset.mode = m;
    b.addEventListener('click', () => o.commands.run(`output.mode-${m}`));
    modeBtn[m] = b;
    bar.append(b);
  }
  const devLabel = document.createElement('label');
  devLabel.className = 'sp-dev';
  const devName = document.createElement('span');
  const dev = document.createElement('select');
  dev.className = 'sp-in';
  dev.addEventListener('change', () => o.commands.run('output.device', dev.value));
  devLabel.append(devName, dev);
  const list = document.createElement('ol');
  list.className = 'sp-list';
  el.append(head, why, bar, devLabel, list);

  const name = (/** @type {Stage} */ s) => {
    const k = `output:stage.${s.id}`;
    return o.has(k) ? t(k) : s.label; // i18n-ok: B09's own labels until every stage has a key
  };
  async function loadDevices() {
    const have = String(o.settings.get('output.device') || 'default');
    const all = await o.devices().catch(() => []);
    const opts = [{ id: 'default', label: t('output:panel.default') }, ...all.filter((d) => d.id !== 'default')];
    if (!opts.some((d) => d.id === have)) opts.push({ id: have, label: have });
    dev.replaceChildren(...opts.map((d) => {
      const op = document.createElement('option');
      op.value = d.id;
      op.textContent = d.label === d.id ? d.id : `${d.label} (${d.id})`;
      return op;
    }));
    dev.value = have;
  }

  function render() {
    bar.setAttribute('aria-label', t('output:panel.mode'));
    devName.textContent = t('output:panel.device');
    const mode = o.settings.get('output.mode');
    for (const m of MODES) {
      modeBtn[m].textContent = t(`output:mode.${m}`);
      modeBtn[m].setAttribute('aria-pressed', String(mode === m));
    }
    devLabel.hidden = mode === 'shared';
    const st = o.stages();
    const v = verdict(st);
    el.dataset.state = !o.playing() && !st.length ? 'idle' : v.bitPerfect ? 'pure' : 'processed';
    head.textContent = v.bitPerfect ? t('output:panel.pure') : t('output:panel.processed', { stages: v.processed.map(name).join(', ') });
    const w = o.why();
    why.hidden = !w.why;
    if (w.why) why.textContent = t(`output:why.${w.why}`, { stages: w.stages.join(', '), holder: w.holder || 'none' });
    list.replaceChildren(...st.map((s) => {
      const li = document.createElement('li');
      li.className = 'sp-row';
      li.dataset.id = s.id;
      li.dataset.tone = !s.active ? 'off' : s.bitPerfect ? 'pure' : 'processed';
      const dot = document.createElement('span');
      dot.className = 'sp-dot';
      dot.setAttribute('aria-hidden', 'true');
      const nm = document.createElement('span');
      nm.className = 'sp-name';
      nm.textContent = name(s);
      const tone = document.createElement('span');
      tone.className = 'sp-tone';
      tone.textContent = t(!s.active ? 'output:panel.off' : s.bitPerfect ? 'output:panel.untouched' : 'output:panel.changes');
      const det = document.createElement('span');
      det.className = 'sp-detail';
      det.textContent = [s.detail, s.reason].filter(Boolean).join(' · ');
      li.append(dot, nm, tone, det);
      return li;
    }));
  }
  return { el, render, loadDevices, focus: () => modeBtn[String(o.settings.get('output.mode'))]?.focus() };
}
