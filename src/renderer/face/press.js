/* What a press on the face does (the gift's apps/hifi/index.js press()). Every switch
   only changes the face's state; the engine is set from it each frame (face/index.js). */
import { ROOMS } from '../engine/legacy/chain.js';

/** @param {any} X  the face's scope (face/index.js) */
export function createPress(X) {
  const { S, hits } = X.F;
  const T = X.transport, say = X.say;
  const onOff = (/** @type {boolean} */ on) => ({ state: on ? 'on' : 'off' });
  const at = ev => {
    if (X.map) return X.map(ev);           /* a part of the face in a layout panel (views.js) */
    const r = X.cv.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / r.width * 480, y: (ev.clientY - r.top) / r.height * 386 };
  };
  const hitAt = p => { for (let i = hits.length - 1; i >= 0; i--) { const h = hits[i];
    if (p.x >= h.x && p.x <= h.x + h.w && p.y >= h.y && p.y <= h.y + h.h) return h; } return null; };

  function press(id) {
    if (id === 'play' || id === 'next' || id === 'prev' || id === 'stop') S.touched = true;
    switch (id) {
      case 'play': T.toggle(); break;
      case 'stop': T.stop(); break;
      case 'prev': if (S.pos > 3) T.seek(0); else T.skip(-1); break;
      case 'next': T.skip(1); break;
      case 'shuffle': S.shuffle = !S.shuffle; say('face:note.shuffle', onOff(S.shuffle)); X.persist(); break;
      case 'fade': S.fade = !S.fade; say('face:note.fade', onOff(S.fade)); X.persist(); break;
      case 'auto': S.auto = !S.auto; say('face:note.autoplay', onOff(S.auto)); X.persist(); break;
      case 'repeat': S.repeat = (S.repeat + 1) % 3; say('face:note.repeat', { mode: ['off', 'all', 'one'][S.repeat] }); X.persist(); break;
      case 'tray': X.pick.click(); break;
      case 'eqon': S.eqOn = !S.eqOn; say('face:note.eq', onOff(S.eqOn)); break;
      case 'loud': S.loud = !S.loud; say('face:note.loudness', onOff(S.loud)); break;
      case 'bass': S.bassBoost = !S.bassBoost; say('face:note.bass', onOff(S.bassBoost)); break;
      case 'mono': S.mono = !S.mono; say('face:note.mono', onOff(S.mono)); break;
      case 'scan': S.scan = !S.scan; break;
      case 'style': S.style = (S.style + 1) % 3; break;
      case 'tex': S.texture = S.texture === 'off' ? 'crackle' : S.texture === 'crackle' ? 'hiss' : 'off';
                  say('face:note.noise', { noise: { k: 'face:noise.' + S.texture } }); break;
      case 'roomsel': S.roomIx = (S.roomIx + 1) % ROOMS.length;
                      say('face:note.room', { room: { k: 'face:room.' + ROOMS[S.roomIx].toLowerCase() } }); break;
    }
  }
  return { at, hitAt, press };
}
