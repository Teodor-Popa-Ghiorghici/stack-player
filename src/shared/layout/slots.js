/* The rack face's own buttons (B02/B11 face/commands_more.js BUTTONS), as the layout knows
   them: each has a slot on the canvas and a default command. The A/B button (held, not
   pressed) and the cassette tray are not movable. The chin's buttons start in the chin. */

/** @type {Record<string, string>} */
export const FACE_SLOTS = {
  prev: 'player.prev',
  play: 'player.toggle',
  stop: 'player.stop',
  next: 'player.next',
  shuffle: 'player.shuffle',
  repeat: 'player.repeat',
  fade: 'face.fade',
  auto: 'face.autoplay',
  eqon: 'face.eq-bypass',
  loud: 'face.loudness',
  bass: 'face.bass-boost',
  mono: 'face.mono',
  tex: 'face.texture',
  scan: 'face.scan',
  style: 'face.style',
  roomsel: 'face.room',
};

/** The words a face button shows when it is not on the canvas (static keys of face.json). */
/** @type {Record<string, string>} */
export const SLOT_LABELS = {
  prev: 'face:btn.prev',
  play: 'face:btn.play',
  stop: 'face:btn.stop',
  next: 'face:btn.next',
  shuffle: 'face:btn.shuffle',
  repeat: 'face:btn.repeat',
  fade: 'face:btn.fade',
  auto: 'face:btn.auto',
  eqon: 'face:btn.eqOn',
  loud: 'face:btn.loud',
  bass: 'face:btn.bass',
  mono: 'face:btn.mono',
  scan: 'face:btn.scan',
};

/** @type {Record<string, import('./doc.js').Button>} */
export const CHIN_BUTTONS = {
  load: { cmd: 'face.load', label: 'face:chin.load' },
  save: { cmd: 'face.eq-save', label: 'face:chin.save' },
  flat: { cmd: 'face.eq-flat', label: 'face:chin.flat' },
};
