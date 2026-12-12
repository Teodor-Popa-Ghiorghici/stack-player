/* Tap-to-sync editor: paste plain lyrics, Start plays the song from the top, each Space or
   Enter stamps the next line (or word) at the audio clock, Backspace takes one back,
   Up/Down choose a line and Left/Right move it, a click on a line taps again from there,
   Preview lights the lines as they would play, Save writes the .lrc. */
import { el, cmdButton } from '../library/dom.js';

/** @typedef {import('./api.js').ToolsCtx} ToolsCtx */
/**
 * @typedef {object} TapState
 * @property {import('../../contracts/library.js').Track | null} track
 * @property {string} text
 * @property {ReturnType<typeof import('../../shared/lyrics-tools/tap.js').createTap> | null} model
 * @property {number} sel      the chosen line (arrows move it, Left/Right nudge it)
 * @property {boolean} preview
 * @property {string} note
 */

/** @returns {TapState} */
export const emptyTap = () => ({ track: null, text: '', model: null, sel: -1, preview: false, note: '' });

/** Keys the list takes: everything else goes on to the app. */
export const TAP_KEYS = new Set([' ', 'Enter', 'Backspace', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

/** @param {{c: ToolsCtx, s: TapState, body: HTMLElement}} o @returns {{lines: () => void}} */
export function drawTap(o) {
  const { c, s, body } = o;
  const { t, commands } = c;
  body.replaceChildren();
  if (!s.track) return body.appendChild(el('p', 'lt-note', t('lyricstools:tap.nosong'))), { lines() {} };
  const song = el('p', 'lt-title', t('lyricstools:tap.song', { title: s.track.title || t('lyricstools:review.untitled'), artist: s.track.artist || '' }));
  song.dir = 'auto';
  body.appendChild(song);

  const text = el('textarea', 'lt-tap-text');
  text.rows = s.model ? 3 : 10;
  text.value = s.text;
  text.dir = 'auto';
  text.spellcheck = false;
  text.setAttribute('aria-label', t('lyricstools:tap.text-label'));
  text.addEventListener('input', () => void commands.run('lyricstools.tap-text', text.value).catch(() => {}));
  body.appendChild(text);

  const bar = el('div', 'lt-row');
  bar.appendChild(cmdButton(commands, t(s.model ? 'lyricstools:tap.restart' : 'lyricstools:tap.start'), 'lyricstools.tap-start', undefined, 'lt-primary'));
  const words = el('label', 'lt-check');
  const wbox = el('input');
  wbox.type = 'checkbox';
  wbox.checked = !!c.settings.get('lyricstools.tapWords');
  wbox.addEventListener('change', () => void commands.run('lyricstools.tap-words', wbox.checked).catch(() => {}));
  words.append(wbox, el('span', null, t('lyricstools:tap.words')));
  bar.appendChild(words);
  if (s.model) {
    const pv = cmdButton(commands, t('lyricstools:tap.preview'), 'lyricstools.tap-preview', undefined, 'lt-seg');
    pv.setAttribute('aria-pressed', String(s.preview));
    const save = cmdButton(commands, t('lyricstools:tap.save'), 'lyricstools.tap-save', undefined, 'lt-primary lt-save');
    save.disabled = !s.model.tapped();
    bar.append(pv, save);
  }
  if (s.note) bar.appendChild(el('span', 'lt-note', t(s.note)));
  body.appendChild(bar);
  if (!s.model) return { lines() {} };

  body.appendChild(el('p', 'lt-hint', t('lyricstools:tap.help')));
  const progress = el('p', 'lt-note lt-progress');
  body.appendChild(progress);
  const list = el('div', 'lt-tap-lines');
  list.tabIndex = 0;
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', t('lyricstools:tap.title'));
  list.addEventListener('keydown', (ev) => wants(ev) && (ev.preventDefault(), ev.stopPropagation(), void commands.run('lyricstools.tap-key', keyArgs(ev)).catch(() => {})));
  list.addEventListener('click', (ev) => void commands.run('lyricstools.tap-from', lineOf(ev.target)).catch(() => {}));
  body.appendChild(list);
  if (s.preview) body.appendChild(el('div', 'lt-preview lt-tap-pv'));

  const lines = () => {
    const m = /** @type {NonNullable<TapState['model']>} */ (s.model);
    progress.textContent = t('lyricstools:tap.progress', { n: m.tapped(), total: m.lines.length });
    const save = /** @type {HTMLButtonElement | null} */ (body.querySelector('.lt-save'));
    if (save) save.disabled = !m.tapped();
    list.replaceChildren(
      ...m.lines.map((l, i) => {
        const row = el('div', `lt-tap-line${i === m.at.line ? ' next' : ''}${i === s.sel ? ' sel' : ''}`);
        row.dataset.i = String(i);
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', String(i === s.sel));
        const txt = el('span', 'lt-tap-txt');
        txt.dir = 'auto';
        if (m.words() && l.words.length) for (const w of l.words) txt.appendChild(el('span', w.t === null ? 'w' : 'w on', `${w.text} `));
        else txt.textContent = l.text;
        row.append(el('span', 'lt-tap-t', l.t === null ? t('lyricstools:tap.untimed') : stamp(l.t)), txt);
        return row;
      }),
    );
    list.querySelector('.sel, .next')?.scrollIntoView?.({ block: 'nearest' });
  };
  lines();
  return { lines };
}

/** The line a click landed on, or null. @param {EventTarget | null} t */
const lineOf = (t) => {
  const v = /** @type {HTMLElement} */ (t)?.closest?.('[data-i]')?.getAttribute('data-i');
  return v === null || v === undefined ? null : Number(v);
};

/** A key the list takes itself. @param {KeyboardEvent} ev */
const wants = (ev) => TAP_KEYS.has(ev.key) && !ev.ctrlKey && !ev.altKey && !ev.metaKey && !ev.repeat;
/* the stamp is when the key went down, not when the handler got to run */
/** @param {KeyboardEvent} ev */
const keyArgs = (ev) => ({ key: ev.key, shift: ev.shiftKey, lag: Math.max(0, performance.now() - ev.timeStamp) });

/** mm:ss.mmm, the same width on every line. @param {number} t seconds */
const stamp = (t) => {
  const ms = Math.round(t * 1000);
  return `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
};
