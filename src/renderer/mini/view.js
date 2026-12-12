/* The mini player's elements: the art (L), title and artist, prev / play / next, the
   position bar (M, L), the lyric strip, and S/M/L, pin and close. Every button only runs
   its command. */

/** @param {HTMLElement} root @param {import('../../contracts/commands.js').Commands} commands */
export function buildMini(root, commands) {
  const el = (/** @type {string} */ tag, /** @type {string} */ cls) => { const e = document.createElement(tag); e.className = cls; return e; };
  const img = /** @type {HTMLImageElement} */ (el('img', 'mini-art'));
  img.alt = '';
  const words = el('div', 'mini-words');
  const title = el('p', 'mini-title'), artist = el('p', 'mini-artist');
  words.append(title, artist);
  const bar = el('div', 'mini-bar');
  const fill = el('div', 'mini-fill');
  bar.append(fill);
  bar.setAttribute('role', 'progressbar');
  const line = el('p', 'mini-line'), next = el('p', 'mini-next');
  line.setAttribute('aria-live', 'off');
  const strip = el('div', 'mini-strip');
  strip.append(line, next);
  const btn = (/** @type {string} */ id, /** @type {string} */ cls) => {
    const b = /** @type {HTMLButtonElement} */ (el('button', cls));
    b.dataset.cmd = id;
    b.addEventListener('click', () => void commands.run(id).catch(() => {}));
    return b;
  };
  const transport = el('div', 'mini-transport');
  const prev = btn('player.prev', 'mini-prev'), play = btn('player.toggle', 'mini-play'), nxt = btn('player.next', 'mini-next-btn');
  transport.append(prev, play, nxt);
  const tools = el('div', 'mini-tools');
  const sizes = ['s', 'm', 'l'].map((s) => btn(`mini.size-${s}`, 'mini-size'));
  const pin = btn('mini.on-top', 'mini-pin'), main = btn('mini.main', 'mini-main'), close = btn('mini.toggle', 'mini-close');
  tools.append(...sizes, pin, main, close);
  root.append(img, words, transport, tools, bar, strip);

  const mmss = (/** @type {number} */ s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  return {
    el: { title, line },
    /** @param {any} s @param {string} art @param {(k: string, p?: any) => string} t */
    show(s, art, t) {
      document.title = s.title ? t('nowplaying:mini.window', { title: s.title }) : t('nowplaying:mini.idle');
      title.textContent = s.title || t('nowplaying:idle');
      artist.textContent = s.artist;
      img.hidden = !art;
      if (art && img.src !== art) img.src = art;
      line.textContent = s.line;
      next.textContent = s.next;
      strip.hidden = !s.line && !s.next;
      const word = (/** @type {HTMLButtonElement} */ b, /** @type {string} */ k, /** @type {string} */ glyph) => { b.textContent = glyph; b.title = t(k); b.setAttribute('aria-label', t(k)); };
      word(prev, 'nowplaying:mini.prev', t('nowplaying:mini.glyph.prev'));
      word(play, s.playing ? 'nowplaying:mini.pause' : 'nowplaying:mini.play', t(s.playing ? 'nowplaying:mini.glyph.pause' : 'nowplaying:mini.glyph.play'));
      word(nxt, 'nowplaying:mini.next', t('nowplaying:mini.glyph.next'));
      sizes.forEach((b, i) => word(b, `nowplaying:mini.size.${'sml'[i]}`, t(`nowplaying:mini.glyph.${'sml'[i]}`)));
      word(pin, 'nowplaying:mini.pin', t('nowplaying:mini.glyph.pin'));
      word(main, 'nowplaying:mini.main', t('nowplaying:mini.glyph.main'));
      word(close, 'nowplaying:mini.close', t('nowplaying:mini.glyph.close'));
      bar.setAttribute('aria-label', t('nowplaying:mini.position'));
    },
    /** @param {number} p @param {number} dur */
    position(p, dur) {
      const k = dur > 0 ? Math.min(1, p / dur) : 0;
      fill.style.transform = `scaleX(${k})`;
      bar.setAttribute('aria-valuenow', String(Math.round(k * 100)));
      bar.setAttribute('aria-valuetext', `${mmss(p)} / ${mmss(dur)}`);
    },
  };
}
