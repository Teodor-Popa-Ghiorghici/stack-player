/* What FFmpeg says about its input on stderr (log level info): the container's duration
   and the first audio stream's codec, rate, layout and sample format. Used for the signal
   path (stages) and the duration of files the library has not tagged. Pure. */

const LOSSLESS = /^(flac|alac|wavpack|ape|tta|tak|truehd|mlp|wmalossless|pcm_.*|dsd_.*)$/;

/**
 * @typedef {{codec: string, rate: number, channels: number, layout: string,
 *   sampleFormat: string, bits: number | null, lossless: boolean, duration: number | null}} SourceInfo
 */

/** @param {string} layout */
const channelsOf = (layout) => {
  layout = layout.replace(/\(.*\)$/, ''); /* 5.1(side), 7.1(wide) */
  const named = { mono: 1, stereo: 2, '2.1': 3, '3.0': 3, quad: 4, '4.0': 4, '5.0': 5, '5.1': 6, '6.1': 7, '7.1': 8 };
  if (layout in named) return named[/** @type {keyof typeof named} */ (layout)];
  const m = /^(\d+) channels/.exec(layout);
  return m ? Number(m[1]) : 0;
};

/**
 * @param {string} text  stderr so far
 * @returns {SourceInfo | null}  null until the input's audio stream has been printed
 */
export function parseInfo(text) {
  const input = text.split(/^Output #/m)[0];
  const a = /^\s*Stream #\d+:\d+[^:]*: Audio: ([^\s,(]+)[^,]*, (\d+) Hz, ([^,]+), ([a-z0-9]+)(?: \((\d+) bit\))?/m.exec(input);
  if (!a) return null;
  const d = /Duration: (\d+):(\d\d):(\d\d(?:\.\d+)?)/.exec(input);
  const fmt = a[4];
  const codec = a[1];
  const lossless = LOSSLESS.test(codec);
  /* lossy decoders hand out float; their "depth" is not a property of the file */
  let bits = a[5] ? Number(a[5]) : null;
  if (bits === null && lossless) {
    const m = /^(?:s|u)(\d+)p?$/.exec(fmt);
    bits = m ? Number(m[1]) : /^fltp?$/.test(fmt) ? 32 : /^dblp?$/.test(fmt) ? 64 : null;
  }
  return {
    codec,
    rate: Number(a[2]),
    channels: channelsOf(a[3].trim()),
    layout: a[3].trim(),
    sampleFormat: fmt,
    bits,
    lossless,
    duration: d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : null,
  };
}

/** Last lines of stderr that read like errors, for a message. @param {string} text */
export const errorLines = (text) =>
  text
    .split('\n')
    .filter((l) => /error|invalid|no such|not found|unsupported|could not/i.test(l))
    .slice(-3)
    .join(' | ')
    .slice(0, 400);
