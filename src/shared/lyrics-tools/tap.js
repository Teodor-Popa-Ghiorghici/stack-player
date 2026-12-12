/* Tap-to-sync: plain lines become synced ones, one tap per line (or per word) while the
   song plays. Times are seconds on the audio clock. Mutable on purpose: the editor taps
   tens of times a minute and redraws one line. */

/** @typedef {import('../../contracts/lyrics.js').LyricDoc} LyricDoc */
/** @typedef {import('../../contracts/lyrics.js').LyricLine} LyricLine */
/** @typedef {{text: string, t: number | null}} TapWord */
/** @typedef {{text: string, t: number | null, words: TapWord[]}} TapLine */

/** Lines and words of pasted plain lyrics; blank lines and bracketed stamps are dropped. @param {string} text */
export function tapLines(text) {
  return String(text ?? '')
    .slice(0, 200000)
    .split(/\r\n?|\n/)
    .map((l) => l.replace(/^\s*(\[[^\]]{0,12}\])+/, '').replace(/[\u0000-\u001F\u007F]/g, '').trim())
    .filter(Boolean)
    .slice(0, 2000)
    .map((text) => ({ text, t: /** @type {number | null} */ (null), words: text.split(/\s+/).map((w) => ({ text: w, t: /** @type {number | null} */ (null) })) }));
}

/**
 * @param {string} text  plain lyrics, one line per line
 * @param {{words?: boolean}} [o]  words: a tap per word (enhanced LRC)
 */
export function createTap(text, o = {}) {
  const lines = tapLines(text);
  let words = !!o.words;
  /* where the next tap goes */
  const at = { line: 0, word: 0 };
  /** taps in order, so Backspace takes back the last one @type {{line: number, word: number}[]} */
  const done = [];

  /** @param {number} t */
  function tap(t) {
    const l = lines[at.line];
    if (!l) return false;
    const v = Math.max(0, Math.round(t * 1000) / 1000);
    if (words) {
      l.words[at.word].t = v;
      if (at.word === 0) l.t = v;
      done.push({ ...at });
      if (++at.word >= l.words.length) (at.line++, (at.word = 0));
    } else {
      l.t = v;
      done.push({ line: at.line, word: 0 });
      at.line++;
      at.word = 0;
    }
    return true;
  }
  function undo() {
    const last = done.pop();
    if (!last) return false;
    const l = lines[last.line];
    if (words) {
      l.words[last.word].t = null;
      if (last.word === 0) l.t = null;
    } else {
      l.t = null;
      l.words.forEach((w) => (w.t = null));
    }
    at.line = last.line;
    at.word = last.word;
    return true;
  }
  /** Tap again from line i: the taps from there on are cleared. @param {number} i */
  function from(i) {
    const n = Math.max(0, Math.min(lines.length, Math.floor(i)));
    for (let k = n; k < lines.length; k++) (lines[k].t = null), lines[k].words.forEach((w) => (w.t = null));
    while (done.length && done[done.length - 1].line >= n) done.pop();
    at.line = n;
    at.word = 0;
  }
  /** Move line i (and its words) by ds seconds. @param {number} i @param {number} ds */
  function nudge(i, ds) {
    const l = lines[i];
    if (!l || l.t === null) return null;
    const d = Math.max(-l.t, ds);
    l.t = round(l.t + d);
    for (const w of l.words) if (w.t !== null) w.t = round(Math.max(0, w.t + d));
    return l.t;
  }
  /**
   * The tapped lines as a synced doc; untapped lines are left out.
   * @param {LyricDoc['meta']} [meta]
   * @returns {LyricDoc}
   */
  function toDoc(meta = {}) {
    /** @type {LyricLine[]} */
    const out = [];
    for (const l of lines) {
      if (l.t === null) continue;
      /** @type {LyricLine} */
      const line = { t: l.t, text: l.text };
      if (words && l.words.every((w) => w.t !== null))
        line.words = l.words.map((w, k) => ({ t: /** @type {number} */ (w.t), text: k < l.words.length - 1 ? `${w.text} ` : w.text }));
      out.push(line);
    }
    out.sort((a, b) => a.t - b.t);
    return { kind: 'synced', lines: out, meta: { ...meta } };
  }

  return {
    lines,
    at,
    tap,
    undo,
    from,
    nudge,
    toDoc,
    words: () => words,
    /** Switching modes starts the taps over. @param {boolean} on */
    setWords(on) {
      words = !!on;
      from(0);
    },
    /** All lines tapped. */
    complete: () => lines.length > 0 && lines.every((l) => l.t !== null),
    tapped: () => lines.filter((l) => l.t !== null).length,
  };
}

/** @param {number} s */
const round = (s) => Math.round(s * 1000) / 1000;
