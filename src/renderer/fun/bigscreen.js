/* B26 big-screen (car) mode: the whole window, three huge buttons and the song in large
   type, readable from across the room. Escape or the X leaves. Buttons run commands. */

/** @param {number} s */
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** @param {{t: (k: string, p?: any) => string, commands: {run: (id: string, args?: unknown) => unknown}, engine: any}} o */
export function createBigScreen(o) {
  /** @type {{root: HTMLElement, title: HTMLElement, sub: HTMLElement, time: HTMLElement, play: HTMLButtonElement, timer: any} | null} */
  let V = null;
  /** @param {string} cls @param {string} text @param {string} label @param {string} cmd */
  const btn = (cls, text, label, cmd) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = text;
    b.setAttribute('aria-label', label);
    b.addEventListener('click', () => o.commands.run(cmd));
    return b;
  };
  const div = (/** @type {string} */ cls) => Object.assign(document.createElement('div'), { className: cls });
  function refresh() {
    if (!V) return;
    const tr = o.engine.current?.();
    V.title.textContent = tr?.title || o.t('fun:big.nothing');
    V.sub.textContent = tr ? [tr.artist, tr.album].filter(Boolean).join(' · ') : '';
    const pos = o.engine.clock?.() || 0;
    const dur = o.engine.duration?.() || tr?.duration || 0;
    V.time.textContent = tr ? `${clock(pos)} / ${clock(dur)}` : '';
    const playing = o.engine.state?.() === 'playing';
    V.play.textContent = playing ? '❚❚' : '▶'; // i18n-ok: symbols
    V.play.setAttribute('aria-label', o.t(playing ? 'fun:big.pause' : 'fun:big.play'));
  }
  return {
    isOpen: () => !!V,
    open() {
      if (V) return;
      const root = document.body.appendChild(div('fn-big'));
      root.setAttribute('role', 'dialog');
      root.setAttribute('aria-modal', 'true');
      root.setAttribute('aria-label', o.t('fun:big.title'));
      root.addEventListener('keydown', (ev) => ev.key === 'Escape' && o.commands.run('fun.big-screen'));
      const title = root.appendChild(div('fn-big-title'));
      const sub = root.appendChild(div('fn-big-sub'));
      const time = root.appendChild(div('fn-big-time'));
      const row = root.appendChild(div('fn-big-row'));
      const play = btn('fn-big-btn on', '▶', o.t('fun:big.play'), 'player.toggle'); // i18n-ok: a symbol
      row.append(btn('fn-big-btn', '⏮', o.t('fun:big.prev'), 'player.prev'), play, btn('fn-big-btn', '⏭', o.t('fun:big.next'), 'player.next')); // i18n-ok: symbols
      root.appendChild(btn('fn-big-x', '✕', o.t('fun:big.close'), 'fun.big-screen')); // i18n-ok: a symbol
      V = { root, title, sub, time, play, timer: setInterval(refresh, 500) };
      refresh();
      play.focus();
    },
    close() {
      if (!V) return;
      clearInterval(V.timer);
      V.root.remove();
      V = null;
    },
    refresh,
  };
}
