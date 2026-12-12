/* Native output and the signal path (B20, docs/decisions/008). */
/** @type {import('../migrate.js').AreaSchema} */
export default {
  area: 'output',
  version: 1,
  defaults: {
    /* 'shared': Web Audio with every DSP stage; 'exclusive': the device held by stack-out,
       converting the format when the device asks; 'bitperfect': the file's own samples or
       Shared with a message */
    mode: 'shared',
    /* the native mode the one-click toggle (output.exclusive) turns on */
    native: 'bitperfect',
    /* stack-out's device: 'default', an ALSA name (hw:1,0) or a WASAPI endpoint id */
    device: 'default',
  },
  migrations: {},
};
