/* B26: Analysis (command analysis.show): live loudness (momentary, short-term, integrated,
   range, true peak), a goniometer with the L/R correlation, a rolling spectrogram with the
   live cutoff estimate, and "Analyse album": DR score per track and for the album, and the
   fake-lossless check (src/main/library/analysis/). Meters run only while it is open. */
import { el, cmdButton } from '../library/dom.js';
import { drawGonio, drawSpectroColumn, rowOf } from './draw.js';
import { findCutoff } from '../../shared/analysis/spectrum.js';

/**
 * @param {{commands: import('../../contracts/commands.js').Commands, i18n: import('../../contracts/i18n.js').I18n,
 *   engine: any, bridge: any, settings: import('../../contracts/settings.js').Settings, inks: () => Record<string, string>}} o
 */
export function mountAnalysis(o) {
  const { commands, i18n, engine } = o;
  const t = i18n.t;
  /** @type {{root: HTMLElement, read: HTMLElement, gonio: HTMLCanvasElement, spec: HTMLCanvasElement, report: HTMLElement, node: AudioWorkletNode | null, raf: number, avg: Float32Array | null, frames: number} | null} */
  let V = null;
  /** @type {any} */
  let last = null;
  const fmt = (/** @type {number} */ v) => (Number.isFinite(v) ? v.toFixed(1) : '−∞');

  async function attach() {
    if (!V) return;
    V.node?.disconnect();
    V.node = null;
    const an = engine.analysers?.an;
    const ctx = an?.context;
    if (!an || !ctx) return;
    await ctx.audioWorklet.addModule(new URL('./meter-worklet.js', import.meta.url).href);
    if (!V) return;
    const node = new AudioWorkletNode(ctx, 'stack-meter', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 2, channelCountMode: 'explicit' });
    an.connect(node);
    node.port.onmessage = (e) => onMeter(e.data);
    V.node = node;
  }
  /** @param {any} d */
  function onMeter(d) {
    if (!V) return;
    last = d;
    V.read.textContent = t('analysis:read', { m: fmt(d.m), s: fmt(d.s), i: fmt(d.i), lra: fmt(d.lra), tp: fmt(d.tp), corr: d.corr.toFixed(2) });
    const ink = o.inks();
    drawGonio(V.gonio, d.pts, { ink: ink.a || '#e0b050', dim: 'rgba(255,255,255,0.15)' });
  }
  function frame() {
    if (!V) return;
    V.raf = requestAnimationFrame(frame);
    const an = engine.analysers?.an;
    if (!an || document.hidden || engine.state?.() !== 'playing') return;
    const db = new Float32Array(an.frequencyBinCount);
    an.getFloatFrequencyData(db);
    drawSpectroColumn(V.spec, db, an.context.sampleRate);
    V.avg ??= new Float32Array(db.length);
    for (let k = 0; k < db.length; k++) V.avg[k] += Number.isFinite(db[k]) ? db[k] : -200;
    if (++V.frames % 60 === 0) {
      const c = findCutoff(V.avg.map((v) => v / /** @type {any} */ (V).frames), an.context.sampleRate);
      const g = /** @type {CanvasRenderingContext2D} */ (V.spec.getContext('2d'));
      const y = rowOf(c.cutoffHz, V.spec.height, an.context.sampleRate);
      g.fillStyle = c.cliff ? '#ff5050' : '#80ff80';
      g.fillRect(V.spec.width - 6, y, 6, 1);
      V.spec.title = t('analysis:cutoff', { hz: c.cutoffHz });
    }
  }

  function open() {
    if (V) return;
    const root = el('div', 'tl-veil an-veil');
    const card = el('div', 'an');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    const h = el('h2', null, t('analysis:title'));
    h.id = 'an-h';
    card.setAttribute('aria-labelledby', h.id);
    card.addEventListener('keydown', (ev) => ev.key === 'Escape' && commands.run('analysis.close'));
    const read = el('pre', 'an-read', t('analysis:waiting'));
    read.setAttribute('aria-live', 'off');
    const gonio = el('canvas', 'an-gonio');
    gonio.width = gonio.height = 220;
    gonio.setAttribute('aria-label', t('analysis:gonio'));
    const spec = el('canvas', 'an-spec');
    spec.width = 520;
    spec.height = 220;
    spec.setAttribute('aria-label', t('analysis:spectrogram'));
    const report = el('div', 'an-report');
    const bar = el('div', 'tl-bar');
    bar.append(cmdButton(commands, t('analysis:act.album'), 'analysis.album'), cmdButton(commands, t('analysis:act.close'), 'analysis.close'));
    const row = el('div', 'an-row');
    row.append(gonio, spec);
    card.append(h, read, row, report, bar);
    root.appendChild(card);
    document.body.appendChild(root);
    V = { root, read, gonio, spec, report, node: null, raf: 0, avg: null, frames: 0 };
    void attach();
    V.raf = requestAnimationFrame(frame);
    /** @type {HTMLElement} */ (bar.firstChild).focus();
  }
  function close() {
    if (!V) return;
    cancelAnimationFrame(V.raf);
    V.node?.disconnect();
    V.root.remove();
    V = null;
  }
  engine.events?.on?.('output', () => void attach());

  const reg = (/** @type {Omit<import('../../contracts/commands.js').CommandSpec, 'labelKey'>} */ s) =>
    commands.register({ labelKey: `analysis:cmd.${s.id.split('.')[1]}`, ...s });
  reg({ id: 'analysis.show', icon: 'meter', run: () => (V ? close() : open()) });
  reg({ id: 'analysis.close', hidden: true, when: () => !!V, run: close });
  reg({
    id: 'analysis.album',
    icon: 'meter',
    /* args: an album id; else the playing track's album */
    async run(album) {
      const id = typeof album === 'string' ? album : engine.current?.()?.albumId;
      if (!V) open();
      const v = /** @type {NonNullable<typeof V>} */ (V);
      if (!id || o.settings.get('library.source') !== 'db') return void (v.report.textContent = t('analysis:noAlbum'));
      v.report.textContent = t('analysis:working');
      const r = await o.bridge.library.call('anAlbum', id);
      if (!V) return;
      const rows = r.tracks.map((/** @type {any} */ x, /** @type {number} */ n) =>
        t(x.a ? 'analysis:track' : 'analysis:trackFailed', { n: n + 1, dr: x.a?.dr == null ? '–' : Math.round(x.a.dr) + 0, lufs: fmt(x.a?.lufs), tp: fmt(x.a?.truePeakDb), cut: x.a?.cutoffHz ?? 0, flag: x.a?.transcoded ? t('analysis:transcoded') : '' }));
      V.report.textContent = [t('analysis:album', { dr: r.dr ?? '–' }), ...rows].join('\n');
      last = { ...last, album: r };
    },
  });
  const ok = i18n.load(['analysis']);
  return { ready: ok, hook: () => ({ open: !!V, last }) };
}
