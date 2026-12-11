/* Invented lyric text for tag fixtures (never real songs): plain, LRC, enhanced LRC
   (word timings) and SYLT entries, all from one list of timed lines. */

export const LINES = [
  { ms: 500, text: 'Paper lanterns over the harbour' },
  { ms: 3200, text: 'Counting signals in the static' },
  { ms: 6100, text: 'Every engine hums a quiet tide' },
  { ms: 9000, text: 'Ăstra, Kōri, nordlys: light' },
];

/** @param {number} ms */
const stamp = (ms) => {
  const m = Math.floor(ms / 60000);
  const s = (ms % 60000) / 1000;
  return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
};

export const plain = () => LINES.map((l) => l.text).join('\n');

/** @param {{title: string, artist: string}} meta */
export const lrc = (meta) =>
  [`[ti:${meta.title}]`, `[ar:${meta.artist}]`, ...LINES.map((l) => `[${stamp(l.ms)}]${l.text}`)].join('\n') + '\n';

/** Enhanced LRC: each word carries its own <mm:ss.xx> start, 350 ms apart. @param {{title: string, artist: string}} meta */
export const enhancedLrc = (meta) =>
  [
    `[ti:${meta.title}]`,
    `[ar:${meta.artist}]`,
    ...LINES.map((l) => `[${stamp(l.ms)}]${l.text.split(' ').map((w, i) => `<${stamp(l.ms + i * 350)}>${w}`).join(' ')}`),
  ].join('\n') + '\n';
