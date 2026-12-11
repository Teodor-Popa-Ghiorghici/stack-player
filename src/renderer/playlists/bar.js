/* B16: beside the library's now-playing strip: the heart and half-star rating of the
   playing track, the shuffle mode, and the sleep timer / stop-after state. */
import { el, cmdButton } from '../library/dom.js';

/** @typedef {import('./index.js').PlaylistsCtx} PlaylistsCtx */

/** @param {PlaylistsCtx} P @param {HTMLElement} host */
export function createBar(P, host) {
  const { t, commands } = P;
  const bar = el('div', 'pl-bar');
  host.appendChild(bar);

  function draw() {
    const cur = P.engine.current();
    const r = cur ? (P.ratingOf(cur.id) ?? cur.rating ?? 0) : 0;
    const st = P.transport.state();
    const heart = cmdButton(commands, r >= 5 ? '♥' : '♡', 'playlists.favourite-current', undefined, r >= 5 ? 'heart on' : 'heart');
    heart.setAttribute('aria-label', t('playlists:cmd.favourite-current'));
    heart.disabled = !cur;
    const starBox = el('span', 'stars');
    starBox.setAttribute('role', 'group');
    starBox.setAttribute('aria-label', t('playlists:bar.rating', { stars: r }));
    for (let n = 1; n <= 5; n++) {
      const s = el('span', r >= n ? 'st on' : r >= n - 0.5 ? 'st half' : 'st', '★');
      s.dataset.n = String(n);
      /* the left half of a star gives half a star */
      s.addEventListener('click', (ev) => commands.run('playlists.rate', { stars: n - (ev.offsetX < s.offsetWidth / 2 ? 0.5 : 0), current: true }));
      starBox.appendChild(s);
    }
    const shuffle = cmdButton(commands, t(`playlists:bar.shuffle.${st.shuffle}`), 'playlists.shuffle-mode', undefined, st.shuffle !== 'off' ? 'on' : '');
    shuffle.title = t('playlists:cmd.shuffle-mode');
    const sleepText = st.after ? t('playlists:bar.after') : !st.sleep ? t('playlists:bar.sleep')
      : st.sleep.kind === 'album' ? t('playlists:bar.sleepAlbum') : t('playlists:bar.sleepAt', { time: new Date(st.sleep.kind === 'minutes' ? st.sleep.until : 0).toLocaleTimeString(document.documentElement.lang || undefined, { timeStyle: 'short' }) });
    const sleep = cmdButton(commands, sleepText, 'playlists.sleep-menu', undefined, st.sleep || st.after ? 'on' : '');
    bar.replaceChildren(heart, starBox, shuffle, sleep);
  }
  draw();
  return { draw, root: bar };
}
