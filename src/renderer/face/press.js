/* What a press on the face does (the gift's apps/hifi/index.js press()). Every switch
   only changes the face's state; the engine is set from it each frame (face/index.js). */
import { ROOMS } from '../engine/legacy/chain.js';

/** @param {any} X  the face's scope (face/index.js) */
export function createPress(X) {
  const { S, hits } = X.F;
  const T = X.transport, say = X.say;
  const at = ev => {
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
      case 'shuffle': S.shuffle = !S.shuffle; say('SHUFFLE ' + (S.shuffle ? 'ON' : 'OFF')); X.persist(); break;
      case 'fade': S.fade = !S.fade; say('FADE BETWEEN DISCS ' + (S.fade ? 'ON' : 'OFF')); X.persist(); break;
      case 'auto': S.auto = !S.auto; say('AUTOPLAY ' + (S.auto ? 'ON' : 'OFF')); X.persist(); break;
      case 'repeat': S.repeat = (S.repeat + 1) % 3; say(['REPEAT OFF', 'REPEAT ALL', 'REPEAT ONE'][S.repeat]); X.persist(); break;
      case 'tray': X.pick.click(); break;
      case 'eqon': S.eqOn = !S.eqOn; say(S.eqOn ? 'EQUALISER IN CIRCUIT' : 'EQUALISER BYPASSED'); break;
      case 'loud': S.loud = !S.loud; say('LOUDNESS ' + (S.loud ? 'ON' : 'OFF')); break;
      case 'bass': S.bassBoost = !S.bassBoost; say('BASS BOOST ' + (S.bassBoost ? 'ON' : 'OFF')); break;
      case 'mono': S.mono = !S.mono; say(S.mono ? 'MONO SUM' : 'STEREO'); break;
      case 'scan': S.scan = !S.scan; break;
      case 'style': S.style = (S.style + 1) % 3; break;
      case 'tex': S.texture = S.texture === 'off' ? 'crackle' : S.texture === 'crackle' ? 'hiss' : 'off';
                  say('SURFACE NOISE: ' + S.texture.toUpperCase()); break;
      case 'roomsel': S.roomIx = (S.roomIx + 1) % ROOMS.length;
                      say('ROOM: ' + ROOMS[S.roomIx]); break;
    }
  }
  return { at, hitAt, press };
}
