/* The keep-pitch switch, held beside the engine rather than in it: an output is rebuilt for
   each new sample rate, and the switch must outlive it. output.js registers its pitch node
   and hands it every speed it gives the player; the playback area flips `keep`. */

/** @type {{keep: boolean, speed: number, port: MessagePort | null}} */
const L = { keep: false, speed: 1, port: null };

const send = () => L.port?.postMessage({ cmd: 'ratio', value: ratioFor(L.speed, L.keep) });

/** The pitch factor that undoes a varispeed. @param {number} speed @param {boolean} keep */
export const ratioFor = (speed, keep) => (keep && speed > 0 && speed !== 1 ? 1 / speed : 1);

/** @param {MessagePort | null} port the live output's pitch node */
export function attachPitch(port) {
  L.port = port;
  send();
}

/** @param {number} speed */
export function pitchSpeed(speed) {
  L.speed = speed;
  send();
}

/** @param {boolean} on */
export function setKeepPitch(on) {
  L.keep = !!on;
  send();
}

export const keepPitch = () => L.keep;
