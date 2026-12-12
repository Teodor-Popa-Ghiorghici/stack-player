/* The EQ editor: profile bar, why this profile plays (and pins), the curve, the band
   table, the stereo tools and the AutoEq import box. The same component sits in the
   overlay (eq.editor) and in the layout's 'peq' panel. Handlers turn an event into a
   command (intents below); everything shown is read back from settings and the engine. */
import { createCurve } from './canvas.js';
import { BAND_TYPES } from '../../shared/dsp/biquad.js';
import { INVERTS, MAX_BANDS } from '../engine/eq/model.js';

/**
 * @param {{commands: import('../../contracts/commands.js').Commands, settings: import('../../contracts/settings.js').Settings,
 *   eq: import('../engine/eq/index.js').Eq, t: (k: string, p?: Record<string, any>) => string}} o
 */
export function createEditor(o) {
  const { commands, settings: s, eq } = o;
  const t = (/** @type {string} */ k, /** @type {Record<string, any> | undefined} */ p = undefined) => o.t(`eq:${k}`, p);
  /* every word is put back on each render: the namespace may load (or the language
     change) after the editor is built */
  /** @type {Array<[HTMLElement, string, 'text' | 'placeholder' | 'aria-label']>} */
  const words = [];
  /** @param {HTMLElement} e @param {string} key @param {'text' | 'placeholder' | 'aria-label'} [how] */
  const word = (e, key, how = 'text') => (words.push([e, key, how]), e);
  /** @param {string} tag @param {string} [cls] @param {string} [key] an eq: key for its words */
  const el = (tag, cls = '', key = '') => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (key) word(e, key);
    return e;
  };
  const putWords = () => {
    for (const [e, key, how] of words) {
      const w = t(key);
      if (how === 'text') e.textContent !== w && (e.textContent = w);
      else if (how === 'placeholder') /** @type {HTMLInputElement} */ (e).placeholder = w;
      else e.setAttribute('aria-label', w);
    }
  };
  /** @param {string} key @param {string} cmd @param {unknown} [args] */
  const btn = (key, cmd, args) => {
    const b = /** @type {HTMLButtonElement} */ (el('button', 'eq-btn', key));
    b.type = 'button';
    b.dataset.cmd = cmd;
    if (args !== undefined) b.dataset.args = JSON.stringify(args);
    return b;
  };
  /** @param {string} cmd @param {Array<[string, string]>} opts */
  const select = (cmd, opts, cls = 'eq-in') => {
    const sl = /** @type {HTMLSelectElement} */ (el('select', cls));
    sl.dataset.cmd = cmd;
    for (const [v, key] of opts) {
      const op = /** @type {HTMLOptionElement} */ (el('option', '', key));
      op.value = v;
      sl.append(op);
    }
    return sl;
  };
  /** @param {string} key @param {string} cmd */
  const check = (key, cmd) => {
    const l = el('label', 'eq-check');
    const c = /** @type {HTMLInputElement} */ (el('input'));
    c.type = 'checkbox';
    c.dataset.cmd = cmd;
    l.append(c, el('span', '', key));
    return { l, c };
  };

  const root = el('div', 'eq-ed');
  const curve = createCurve({ commands, eq, t: o.t });
  const prof = select('eq.profile', []);
  word(prof, 'editor.profile', 'aria-label');
  const top = el('div', 'eq-bar');
  const onB = check('editor.on', 'eq.toggle');
  const abB = btn('editor.compare', 'eq.compare');
  words.pop(); /* its words follow the A/B state (render) */
  top.append(prof, onB.l, abB, btn('editor.import', 'eq.editor', 'import'), btn('editor.export', 'eq.export'), btn('editor.delete', 'eq.delete'));
  const why = el('div', 'eq-bar eq-why');
  const whyText = el('span', 'eq-dim');
  why.append(whyText, btn('editor.forDevice', 'eq.for-device'), btn('editor.forAlbum', 'eq.for-album'), btn('editor.forGenre', 'eq.for-genre'));
  const pre = el('div', 'eq-bar');
  const preIn = /** @type {HTMLInputElement} */ (el('input', 'eq-in eq-num'));
  preIn.type = 'number';
  preIn.step = '0.1';
  preIn.dataset.cmd = 'eq.preamp';
  word(preIn, 'editor.preamp', 'aria-label');
  const preOut = el('span', 'eq-dim');
  const autoB = check('editor.autoPreamp', 'eq.auto-preamp');
  pre.append(el('span', '', 'editor.preamp'), preIn, autoB.l, preOut);
  const table = el('table', 'eq-bands');
  const add = btn('editor.add', 'eq.band-add', { type: 'peaking', freq: 1000, gain: 0, q: 1 });
  const tools = el('div', 'eq-bar');
  const cf = select('eq.crossfeed', [0, 1, 2, 3].map((n) => [String(n), `crossfeed.${n}`]));
  const inv = select('eq.invert', INVERTS.map((v) => [v, `invert.${v}`]));
  word(cf, 'editor.crossfeed', 'aria-label');
  word(inv, 'editor.polarity', 'aria-label');
  const swapB = check('editor.swap', 'eq.swap');
  const lmB = check('editor.levelMatch', 'eq.level-match');
  tools.append(el('span', '', 'editor.crossfeed'), cf, swapB.l, el('span', '', 'editor.polarity'), inv, lmB.l);
  const imp = el('div', 'eq-import');
  imp.hidden = true;
  const impName = /** @type {HTMLInputElement} */ (el('input', 'eq-in'));
  word(impName, 'import.name', 'placeholder');
  const impText = /** @type {HTMLTextAreaElement} */ (el('textarea', 'eq-in eq-paste'));
  word(impText, 'import.paste', 'placeholder');
  impText.spellcheck = false;
  const impGo = btn('import.go', 'eq.import');
  const impMsg = el('div', 'eq-dim');
  imp.append(el('div', '', 'import.hint'), impName, impText, impGo, impMsg);
  root.append(top, why, curve.el, pre, table, add, tools, imp);

  /* --- intents: what an event asks for --- */
  /** @param {Event} ev */
  function clickIntent(ev) {
    const b = /** @type {HTMLElement | null} */ (ev.target)?.closest?.('button[data-cmd]');
    if (!(b instanceof HTMLElement) || !b.dataset.cmd) return null;
    if (b === impGo) return { id: 'eq.import', args: { text: impText.value, name: impName.value } };
    return { id: b.dataset.cmd, args: b.dataset.args ? JSON.parse(b.dataset.args) : undefined };
  }
  /** @param {Event} ev */
  function changeIntent(ev) {
    const i = /** @type {HTMLInputElement} */ (ev.target);
    const row = i.closest?.('tr[data-i]');
    if (row instanceof HTMLElement && i.dataset.field) {
      const f = i.dataset.field;
      const v = f === 'on' ? i.checked : f === 'type' ? i.value : Number(i.value);
      return { id: 'eq.band-set', args: { i: Number(row.dataset.i), patch: { [f]: v } } };
    }
    if (i.type === 'checkbox' && i.dataset.cmd) return { id: i.dataset.cmd, args: undefined };
    if (i.dataset.cmd) return { id: i.dataset.cmd, args: i.dataset.cmd === 'eq.crossfeed' || i.dataset.cmd === 'eq.preamp' ? Number(i.value) : i.value };
    return null;
  }
  /** A dropped Equalizer APO / AutoEq file. @param {DragEvent} ev */
  async function dropIntent(ev) {
    const f = ev.dataTransfer?.files?.[0];
    if (!f || f.size > 256 * 1024) return null;
    return { id: 'eq.import', args: { text: await f.text(), name: f.name } };
  }
  root.addEventListener('click', (ev) => {
    const c = clickIntent(ev);
    if (c) void commands.run(c.id, c.args).then((r) => showResult(c.id, r));
  });
  root.addEventListener('change', (ev) => {
    const c = changeIntent(ev);
    if (c) void commands.run(c.id, c.args).then((r) => showResult(c.id, r));
  });
  root.addEventListener('dragover', (ev) => ev.preventDefault());
  root.addEventListener('drop', (ev) => {
    ev.preventDefault();
    /* the file's text arrives later; then the same command as a paste */
    void dropIntent(ev).then((c) => c && commands.run(c.id, c.args).then((r) => showResult(c.id, r)));
  });

  /** The import box says what the file gave. @param {string} id @param {any} r */
  function showResult(id, r) {
    if (id !== 'eq.import' || !r || typeof r !== 'object') return;
    impMsg.textContent = r.id ? t('import.done', { bands: s.get('eq.profiles')[r.id]?.bands.length || 0, dropped: r.dropped || 0, warnings: r.warnings.length }) : t('import.none');
    if (r.id) (impText.value = ''), (impName.value = '');
  }

  /* --- render: read back --- */
  let shape = '';
  function renderTable() {
    const a = eq.active();
    const bands = a.profile?.bands || [];
    const key = `${a.id}:${bands.length}`;
    if (key !== shape) {
      shape = key;
      /* the old rows' words go with them */
      words.splice(0, words.length, ...words.filter(([e]) => !table.contains(e)));
      table.replaceChildren();
      const head = el('tr');
      for (const k of ['n', 'on', 'type', 'freq', 'gain', 'q', 'x']) head.append(el('th', '', k === 'n' || k === 'x' ? '' : `band.${k}`));
      table.append(head);
      bands.forEach((_, i) => {
        const tr = el('tr');
        tr.dataset.i = String(i);
        const on = /** @type {HTMLInputElement} */ (el('input'));
        on.type = 'checkbox';
        on.dataset.field = 'on';
        const ty = select('', BAND_TYPES.map((v) => [v, `type.${v}`]));
        ty.dataset.field = 'type';
        delete ty.dataset.cmd;
        const num = (/** @type {string} */ f, /** @type {string} */ step) => {
          const n = /** @type {HTMLInputElement} */ (el('input', 'eq-in eq-num'));
          n.type = 'number';
          n.step = step;
          n.dataset.field = f;
          word(n, `band.${f}`, 'aria-label');
          return n;
        };
        const no = el('span');
        no.textContent = String(i + 1);
        const cells = [no, on, ty, num('freq', '1'), num('gain', '0.1'), num('q', '0.01'), btn('band.remove', 'eq.band-remove', i)];
        for (const c of cells) {
          const td = el('td');
          td.append(c);
          tr.append(td);
        }
        table.append(tr);
      });
    }
    table.querySelectorAll('tr[data-i]').forEach((tr) => {
      const b = bands[Number(/** @type {HTMLElement} */ (tr).dataset.i)];
      if (!b) return;
      tr.querySelectorAll('[data-field]').forEach((f) => {
        const i = /** @type {HTMLInputElement} */ (f);
        if (document.activeElement === i) return;
        if (i.dataset.field === 'on') i.checked = b.on !== false;
        else i.value = String(/** @type {any} */ (b)[/** @type {string} */ (i.dataset.field)]);
      });
    });
    add.disabled = bands.length >= MAX_BANDS;
  }
  function render() {
    const a = eq.active();
    renderTable();
    putWords();
    const all = /** @type {Record<string, any>} */ (s.get('eq.profiles'));
    const opts = [['', t('profile.flat')], ...Object.entries(all).map(([id, p]) => [id, p.name || id])];
    if (prof.options.length !== opts.length || [...prof.options].some((op, i) => op.value !== opts[i][0] || op.text !== opts[i][1])) {
      prof.replaceChildren(...opts.map(([v, w]) => Object.assign(document.createElement('option'), { value: v, textContent: w })));
    }
    prof.value = a.id;
    onB.c.checked = !!s.get('eq.on');
    abB.setAttribute('aria-pressed', String(eq.comparing()));
    abB.textContent = t(eq.comparing() ? 'editor.comparingB' : 'editor.compare');
    whyText.textContent = t('editor.why', { why: t(`why.${a.why}`) });
    if (document.activeElement !== preIn) preIn.value = String(a.profile?.preamp ?? 0);
    autoB.c.checked = a.profile?.auto !== false;
    preOut.textContent = t('editor.preampNow', { db: eq.plan().preampDb.toFixed(2) });
    cf.value = String(s.get('eq.crossfeed'));
    inv.value = String(s.get('eq.invert'));
    swapB.c.checked = !!s.get('eq.swap');
    lmB.c.checked = !!s.get('eq.levelMatch');
    curve.draw();
  }
  return {
    el: root,
    render,
    /** @param {boolean} on */
    showImport(on) {
      imp.hidden = !on;
      if (on) setTimeout(() => impText.focus(), 0);
    },
    focus: () => curve.el.focus(),
    handleAt: curve.handleAt,
  };
}
