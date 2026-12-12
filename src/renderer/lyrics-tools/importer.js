/* Import a folder of .lrc files (or .lrc files opened from the OS): main lists them with
   their header tags, B06's matcher pairs them with library songs, the list shows each
   pair and how it matched, and Save writes the ticked ones like the AI review does. */
import { el, cmdButton } from '../library/dom.js';
import { matchImports } from '../../shared/lyrics-tools/import-match.js';
import { saveBar } from './review.js';

/** @typedef {import('./api.js').ToolsCtx} ToolsCtx */
/** @typedef {import('../../shared/lyrics-tools/import-match.js').ImportMatch} ImportMatch */
/**
 * @typedef {object} ImportState
 * @property {'idle' | 'scanning' | 'done'} phase
 * @property {number} files
 * @property {(ImportMatch & {save: boolean, saved?: boolean})[]} rows
 * @property {number} unmatched
 * @property {boolean} saving
 * @property {string} note
 * @property {any} noteParams
 */

/** @returns {ImportState} */
export const emptyImport = () => ({ phase: 'idle', files: 0, rows: [], unmatched: 0, saving: false, note: '', noteParams: {} });

/**
 * @param {ImportState} s
 * @param {import('../../shared/lyrics/match.js').LrcCandidate[]} files
 * @param {import('../../contracts/library.js').Track[]} tracks
 */
export function matchInto(s, files, tracks) {
  const { matches, unmatched } = matchImports(files, tracks);
  s.phase = 'done';
  s.files = files.length;
  s.rows = matches.map((m) => ({ ...m, save: true }));
  s.unmatched = unmatched.length;
  s.note = '';
}

/** @param {{c: ToolsCtx, s: ImportState, body: HTMLElement}} o */
export function drawImport(o) {
  const { c, s, body } = o;
  const { t, commands } = c;
  body.replaceChildren(el('p', null, t('lyricstools:import.intro')));
  const row = el('div', 'lt-row');
  row.appendChild(cmdButton(commands, t('lyricstools:import.choose'), 'lyricstools.import-folder', undefined, 'lt-primary'));
  body.appendChild(row);
  if (s.phase === 'scanning') return void body.appendChild(el('p', 'lt-note', t('lyricstools:import.scanning')));
  if (s.phase !== 'done') return;
  if (!s.files) return void body.appendChild(el('p', 'lt-note', t('lyricstools:import.none')));
  body.appendChild(el('p', null, t('lyricstools:import.found', { files: s.files, matched: s.rows.length })));
  if (s.unmatched) body.appendChild(el('p', 'lt-hint', t('lyricstools:import.unmatched', { count: s.unmatched })));
  const list = el('div', 'lt-songs');
  list.setAttribute('role', 'list');
  s.rows.forEach((r, i) => {
    const line = el('div', 'lt-song');
    line.setAttribute('role', 'listitem');
    line.dataset.i = String(i);
    const tick = el('input');
    tick.type = 'checkbox';
    tick.checked = r.save;
    tick.disabled = !!r.saved;
    tick.setAttribute('aria-label', t('lyricstools:review.save'));
    tick.addEventListener('change', () => void commands.run('lyricstools.pick', { i, on: tick.checked }).catch(() => {}));
    const main = el('div', 'lt-song-main');
    const name = el('div', 'lt-title', t('lyricstools:review.song', { title: r.track.title || t('lyricstools:review.untitled'), artist: r.track.artist || '' }));
    name.dir = 'auto';
    const file = el('div', 'lt-url', r.lrc.path.split(/[\\/]/).pop() || '');
    file.dir = 'auto';
    main.append(name, file, el('span', 'lt-chip', t(`lyricstools:import.by-${r.by}`)));
    if (r.saved) main.appendChild(el('span', 'lt-saved', '✓'));
    line.append(tick, main);
    list.appendChild(line);
  });
  body.appendChild(list);
  body.appendChild(saveBar(c, s.rows.filter((r) => r.save && !r.saved).length, s.saving, s.note ? t(s.note, s.noteParams) : '', 'lyricstools.import-save'));
}
