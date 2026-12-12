/* The review: counts per group, then one row per song of the batch with its status, its
   problems, the source address (text, never a link: the app stays offline), Preview,
   the offset slider and the Save tick; then where to save and Save. */
import { el, cmdButton } from '../library/dom.js';
import { CATEGORIES, countRows, problemKey } from '../../shared/lyrics-tools/review.js';

/** @typedef {import('./api.js').ToolsCtx} ToolsCtx */
/** @typedef {import('./ai.js').AiState} AiState */

/** @param {{c: ToolsCtx, s: AiState, host: HTMLElement}} o */
export function drawReview(o) {
  const { c, s, host } = o;
  const { t, commands } = c;
  host.replaceChildren();
  if (!s.parsed) return;
  if (!s.found) return void host.append(el('p', 'lt-note', t('lyricstools:ai.nothing')));

  const counts = countRows(s.rows);
  const sum = el('div', 'lt-row lt-counts');
  for (const k of CATEGORIES)
    if (counts[k]) sum.appendChild(el('span', `lt-chip cat-${k}`, t('lyricstools:count', { n: counts[k], label: t(`lyricstools:cat.${k}`) })));
  host.appendChild(sum);
  if (s.replyProblems.length) {
    const ul = el('ul', 'lt-problems');
    for (const p of s.replyProblems) ul.appendChild(el('li', null, problemText(t, p)));
    host.appendChild(ul);
  }

  const list = el('div', 'lt-songs');
  list.setAttribute('role', 'list');
  for (const r of s.rows) {
    const tr = s.byId.get(r.id);
    const row = el('div', `lt-song cat-${r.category}`);
    row.setAttribute('role', 'listitem');
    row.dataset.id = r.id;
    const tick = el('input');
    tick.type = 'checkbox';
    tick.checked = r.save;
    tick.disabled = !r.canSave || !!s.saved[r.id];
    tick.setAttribute('aria-label', t('lyricstools:review.save'));
    tick.addEventListener('change', () => void commands.run('lyricstools.pick', { id: r.id, on: tick.checked }).catch(() => {}));
    const main = el('div', 'lt-song-main');
    const name = el('div', 'lt-title', t('lyricstools:review.song', { title: tr?.title || t('lyricstools:review.untitled'), artist: tr?.artist || '' }));
    name.dir = 'auto';
    main.append(name, el('span', `lt-chip cat-${r.category}`, t(`lyricstools:cat.${r.category}`)));
    if (s.saved[r.id]) main.appendChild(el('span', 'lt-saved', '✓'));
    if (r.problems.length) {
      const ul = el('ul', 'lt-problems');
      for (const p of r.problems) ul.appendChild(el('li', null, t(p.key, p.params)));
      main.appendChild(ul);
    }
    if (r.source) {
      const src = el('div', 'lt-src');
      const url = el('span', 'lt-url', r.source);
      url.dir = 'ltr';
      src.append(el('span', null, `${t('lyricstools:review.source')} `), url, cmdButton(commands, t('lyricstools:review.copy-source'), 'lyricstools.copy', { text: r.source }, 'lt-small'));
      main.appendChild(src);
    }
    const side = el('div', 'lt-song-side');
    if (r.doc) {
      const playing = s.preview === r.id;
      side.appendChild(cmdButton(commands, t(playing ? 'lyricstools:review.stop' : 'lyricstools:review.preview'), 'lyricstools.preview', playing ? null : r.id, 'lt-small'));
    }
    if (r.doc?.kind === 'synced') side.appendChild(offsetSlider(c, r.id, r.offset));
    if (tr && (r.category === 'notfound' || r.category === 'unsynced' || r.category === 'instrumental'))
      side.appendChild(cmdButton(commands, t('lyricstools:review.tap'), 'lyricstools.tap', { track: tr, text: r.doc ? r.doc.lines.map((l) => l.text).join('\n') : '' }, 'lt-small'));
    row.append(tick, main, side);
    list.appendChild(row);
  }
  host.appendChild(list);

  const pv = el('div', 'lt-preview');
  pv.setAttribute('aria-live', 'off');
  pv.appendChild(el('p', 'lt-note', t('lyricstools:review.empty-preview')));
  host.appendChild(pv);

  host.appendChild(saveBar(c, s.rows.filter((r) => r.save && r.canSave && !s.saved[r.id]).length, s.saving, s.note ? t(s.note, s.noteParams) : ''));
}

/** @param {ToolsCtx} c @param {string} id @param {number} value */
function offsetSlider(c, id, value) {
  const { t, commands } = c;
  const wrap = el('label', 'lt-offset');
  const r = el('input');
  r.type = 'range';
  r.min = '-5';
  r.max = '5';
  r.step = '0.05';
  r.value = String(value);
  const out = el('span', 'lt-offset-v', t('lyricstools:review.offset-value', { s: value }));
  r.addEventListener('input', () => {
    void commands.run('lyricstools.offset', { id, s: Number(r.value) }).catch(() => {});
    out.textContent = t('lyricstools:review.offset-value', { s: Number(r.value) });
  });
  wrap.append(el('span', null, t('lyricstools:review.offset')), r, out);
  return wrap;
}

/**
 * Where to save, Save, and what the last save did. Shared with the import.
 * @param {ToolsCtx} c @param {number} n @param {boolean} saving @param {string} note @param {string} [cmd]
 */
export function saveBar(c, n, saving, note, cmd = 'lyricstools.save') {
  const { t, commands } = c;
  const bar = el('div', 'lt-row lt-savebar');
  const where = el('select');
  for (const w of ['music', 'store']) where.appendChild(new Option(t(`lyricstools:save.to-${w}`), w));
  where.value = /** @type {string} */ (c.settings.get('lyricstools.saveTo'));
  where.setAttribute('aria-label', t('lyricstools:save.to'));
  where.addEventListener('change', () => void commands.run('lyricstools.save-to', where.value).catch(() => {}));
  const lab = el('label');
  lab.append(el('span', null, t('lyricstools:save.to')), where);
  const save = cmdButton(commands, saving ? t('lyricstools:save.saving') : t('lyricstools:save.button', { count: n }), cmd, undefined, 'lt-primary lt-save');
  save.disabled = saving || !n;
  bar.append(lab, save);
  if (note) bar.appendChild(el('span', 'lt-note', note));
  return bar;
}

/* the reply's own problems are B06's English strings: the same table as a song's */
/** @param {(k: string, p?: any) => string} t @param {string} msg */
const problemText = (t, msg) => {
  const p = problemKey(msg);
  return t(p.key, p.params);
};
