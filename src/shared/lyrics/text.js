/* Text hygiene shared by every parser. Lyrics come from files and pasted AI replies, so they
   are untrusted: control characters go, sizes are capped, nothing is ever interpreted. */

/** Longest lyric line kept; longer ones are cut (real lines are far shorter). */
export const MAX_LINE_CHARS = 1000;
/** Most lines kept in one document. */
export const MAX_LINES = 10000;
/** Most problems reported for one input, so hostile files cannot flood the review screen. */
export const MAX_PROBLEMS = 50;

/* C0 controls except tab, plus DEL and C1 controls */
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000A-\u001F\u007F-\u009F]/g;

/**
 * @param {string} s
 * @returns {string}
 */
export function cleanText(s) {
  return s.replace(CONTROL, '').replace(/\t/g, ' ');
}

/**
 * Split into lines, accepting \n, \r\n and lone \r, and dropping a leading BOM.
 * @param {string} text
 * @returns {string[]}
 */
export function splitLines(text) {
  return String(text ?? '')
    .replace(/^﻿/, '')
    .split(/\r\n|\r|\n/);
}

/**
 * A problem collector with a cap.
 * @returns {{list: string[], add: (msg: string) => void}}
 */
export function problems() {
  /** @type {string[]} */
  const list = [];
  let dropped = 0;
  return {
    list,
    add(msg) {
      if (list.length < MAX_PROBLEMS) list.push(msg);
      else if (++dropped === 1) list.push('more problems not shown');
    },
  };
}

/**
 * Trim and cut one line of lyric text.
 * @param {string} s
 * @param {(msg: string) => void} [onCut]
 * @returns {string}
 */
export function lineText(s, onCut) {
  let v = cleanText(s).trim();
  if (v.length > MAX_LINE_CHARS) {
    v = v.slice(0, MAX_LINE_CHARS);
    onCut?.('line too long, cut');
  }
  return v;
}

/**
 * Plain lines as stanzas: blank runs collapse to one empty line, none at either end.
 * @param {string[]} lines
 * @returns {string[]}
 */
export function stanzas(lines) {
  /** @type {string[]} */
  const out = [];
  for (const l of lines) {
    if (l === '' && (out.length === 0 || out[out.length - 1] === '')) continue;
    out.push(l);
  }
  while (out.length && out[out.length - 1] === '') out.pop();
  return out;
}
