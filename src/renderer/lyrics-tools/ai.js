/* "Get lyrics with an AI": the batch, Copy prompt, the "where to find" mode, Paste reply,
   and the review (review.js). The reply is untrusted: it is parsed by B06's parseReply and
   only ever shown as text. */
import { el, cmdButton } from '../library/dom.js';
import { toPromptSongs, batches } from '../../shared/lyrics-tools/songs.js';
import { BATCH_SIZE } from '../../shared/lyrics/prompt.js';
import { parseReply } from '../../shared/lyrics/reply.js';
import { reviewRows } from '../../shared/lyrics-tools/review.js';
import { drawReview } from './review.js';

/** @typedef {import('./api.js').ToolsCtx} ToolsCtx */
/** @typedef {import('../../contracts/library.js').Track} Track */
/** @typedef {import('../../shared/lyrics-tools/review.js').ReviewRow} ReviewRow */
/**
 * @typedef {object} AiState
 * @property {boolean} looking
 * @property {Track[]} tracks
 * @property {Map<string, Track>} byId
 * @property {{songs: import('../../shared/lyrics/prompt.js').PromptSong[], prompt: string}[]} batches
 * @property {number} batch
 * @property {string} reply
 * @property {ReviewRow[]} rows
 * @property {boolean} parsed      a reply was read (even an empty one)
 * @property {boolean} found       the reply held entries
 * @property {string[]} replyProblems
 * @property {'' | 'ok' | 'fail'} copied
 * @property {string | null} preview  row id playing
 * @property {Record<string, boolean>} saved
 * @property {string} note        i18n key + params of the last save, shown under Save
 * @property {any} noteParams
 * @property {boolean} saving
 */

/** @returns {AiState} */
export const emptyAi = () => ({
  looking: true, tracks: [], byId: new Map(), batches: [], batch: 0, reply: '', rows: [], parsed: false, found: false,
  replyProblems: [], copied: '', preview: null, saved: {}, note: '', noteParams: {}, saving: false,
});

/**
 * @param {AiState} s @param {Track[]} tracks @param {'lyrics' | 'sources'} mode
 */
export function loadTracks(s, tracks, mode) {
  const { songs, byId } = toPromptSongs(tracks);
  s.looking = false;
  s.tracks = tracks;
  s.byId = byId;
  s.batches = batches(songs, mode);
  setBatch(s, 0);
}

/** @param {AiState} s @param {number} i */
export function setBatch(s, i) {
  s.batch = Math.max(0, Math.min(s.batches.length - 1, i));
  s.reply = '';
  s.rows = [];
  s.parsed = false;
  s.found = false;
  s.replyProblems = [];
  s.copied = '';
  s.note = '';
}

/** @param {AiState} s @param {string} text */
export function readReply(s, text) {
  s.reply = String(text ?? '');
  const b = s.batches[s.batch];
  if (!b || !s.reply.trim()) return void ((s.rows = []), (s.parsed = false));
  const r = parseReply(s.reply, b.songs.map((x) => ({ id: x.id, duration: x.duration })));
  s.rows = reviewRows(r);
  s.parsed = true;
  s.found = r.found;
  s.replyProblems = r.problems;
  s.note = '';
}

/**
 * @param {{c: ToolsCtx, s: AiState, body: HTMLElement}} o
 * @returns {{review: () => void}}
 */
export function drawAi(o) {
  const { c, s, body } = o;
  const { t, commands } = c;
  body.replaceChildren();
  if (s.looking) return body.append(el('p', 'lt-note', t('lyricstools:ai.looking'))), { review() {} };
  const total = s.batches.reduce((n, b) => n + b.songs.length, 0);
  body.appendChild(el('p', null, t('lyricstools:ai.intro', { count: total, size: BATCH_SIZE })));
  if (!total) return body.append(el('p', 'lt-note', t('lyricstools:ai.none'))), { review() {} };

  const mode = /** @type {string} */ (c.settings.get('lyricstools.mode'));
  const modes = el('div', 'lt-row lt-mode');
  modes.setAttribute('role', 'radiogroup');
  modes.setAttribute('aria-label', t('lyricstools:ai.mode'));
  modes.appendChild(el('span', null, t('lyricstools:ai.mode')));
  for (const m of ['lyrics', 'sources']) {
    const b = cmdButton(commands, t(`lyricstools:ai.mode-${m}`), 'lyricstools.mode', m, 'lt-seg');
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(m === mode));
    modes.appendChild(b);
  }
  body.appendChild(modes);
  if (mode === 'sources') body.appendChild(el('p', 'lt-hint', t('lyricstools:ai.mode-hint-sources')));

  if (s.batches.length > 1) {
    const nav = el('div', 'lt-row lt-batch');
    const prev = cmdButton(commands, '‹', 'lyricstools.batch', s.batch - 1);
    prev.setAttribute('aria-label', t('lyricstools:ai.prev'));
    prev.disabled = s.batch === 0;
    const next = cmdButton(commands, '›', 'lyricstools.batch', s.batch + 1);
    next.setAttribute('aria-label', t('lyricstools:ai.next'));
    next.disabled = s.batch >= s.batches.length - 1;
    nav.append(prev, el('span', null, t('lyricstools:ai.batch', { n: s.batch + 1, total: s.batches.length })), next);
    body.appendChild(nav);
  }

  body.appendChild(el('p', 'lt-step', t('lyricstools:ai.step1')));
  const copyRow = el('div', 'lt-row');
  copyRow.appendChild(cmdButton(commands, t('lyricstools:ai.copy'), 'lyricstools.copy', undefined, 'lt-primary'));
  if (s.copied) copyRow.appendChild(el('span', `lt-note ${s.copied}`, t(s.copied === 'ok' ? 'lyricstools:ai.copied' : 'lyricstools:ai.copy-failed')));
  body.appendChild(copyRow);
  const prompt = el('textarea', 'lt-prompt');
  prompt.readOnly = true;
  prompt.rows = 4;
  prompt.spellcheck = false;
  prompt.value = s.batches[s.batch]?.prompt ?? '';
  prompt.setAttribute('aria-label', t('lyricstools:ai.prompt-label'));
  body.appendChild(prompt);

  body.appendChild(el('p', 'lt-step', t('lyricstools:ai.step2')));
  const pasteRow = el('div', 'lt-row');
  pasteRow.appendChild(cmdButton(commands, t('lyricstools:ai.paste'), 'lyricstools.paste', undefined, 'lt-primary'));
  body.appendChild(pasteRow);
  const reply = el('textarea', 'lt-reply');
  reply.rows = 4;
  reply.spellcheck = false;
  reply.value = s.reply;
  reply.setAttribute('aria-label', t('lyricstools:ai.reply-label'));
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  reply.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => void commands.run('lyricstools.reply', reply.value).catch(() => {}), 150);
  });
  body.appendChild(reply);

  const review = el('div', 'lt-review');
  body.appendChild(review);
  const draw = () => drawReview({ c, s, host: review });
  draw();
  return { review: draw };
}
