/* L5 (B20): the native path, bit for bit. Files play through the app in Bit-perfect mode
   (FFmpeg integer PCM -> stack-out -> ALSA) into a `file` PCM that records exactly the
   bytes a sound card would get (no plug, no dmix; snd-aloop is not available in the cloud
   or on GitHub's runners, docs/decisions/008). The capture's sha256 must equal the
   generator's raw PCM. The runner gives the app STACK_OUT_HOME (where this suite writes
   the .asoundrc) and STACK_OUT_PACED=1 (a real-time clock for the clockless tap). */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const COLS = ['case', 'detail', 'status'];
const sha = (/** @type {Buffer} */ b) => createHash('sha256').update(b).digest('hex');

/** @param {string} dir */
function makeFiles(dir) {
  mkdirSync(dir, { recursive: true });
  const ff = (/** @type {string[]} */ a) => execFileSync(process.env.STACK_FFMPEG_SYSTEM || 'ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', ...a]);
  /** @type {Record<string, {src: string, raw: string}>} */
  const out = {};
  const make = (/** @type {string} */ name, /** @type {string} */ gen, /** @type {string} */ fmt) => {
    const raw = join(dir, `${name}.raw`);
    const flac = join(dir, `${name}.flac`);
    /* the raw PCM is the reference; the FLAC is encoded from those very samples */
    ff(['-f', 'lavfi', '-i', gen, '-ac', '2', '-f', fmt, '-c:a', `pcm_${fmt}`, raw]);
    const ch = ['-f', fmt, '-ar', /r=(\d+)/.exec(gen)?.[1] || '44100', '-ac', '2', '-i', raw];
    ff([...ch, '-c:a', 'flac', ...(fmt === 's24le' ? ['-sample_fmt', 's32', '-bits_per_raw_sample', '24'] : []), flac]);
    out[name] = { src: flac, raw };
  };
  make('a-24-96', 'anoisesrc=d=2:c=white:r=96000:a=0.5:s=7', 's24le');
  make('b-24-96', 'sine=f=997:r=96000:d=1.5', 's24le');
  make('c-16-44', 'anoisesrc=d=1.5:c=pink:r=44100:a=0.3:s=9', 's16le');
  return out;
}

/** @param {import('./index.mjs').SuiteCtx} ctx */
export async function run(ctx) {
  /** @type {Record<string, unknown>[]} */
  const rows = [];
  /* the capture tap is ALSA's: elsewhere stack-out would play to a real device (V3 by hand) */
  if (process.platform !== 'linux') {
    rows.push({ case: 'native output', detail: 'the L5 capture tap is ALSA (Linux only)', status: 'pending' });
    return { cols: COLS, rows };
  }
  const home = process.env.STACK_OUT_HOME;
  const hook = await ctx.page.evaluate(() => /** @type {any} */ (window).__stack.output?.hook());
  if (!hook?.available || !home) {
    const why = !home ? 'STACK_OUT_HOME not set' : 'stack-out not built (cargo build in native/stack-out)';
    rows.push({ case: 'native output', detail: why, status: `FAIL ${why}` });
    return { cols: COLS, rows };
  }
  const dir = join(ctx.fixtures, 'native');
  const f = makeFiles(dir);
  const caps = [1, 2, 3, 4].map((i) => join(dir, `cap${i}.raw`));
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, '.asoundrc'), caps.map((c, i) => `pcm.stack_tap${i + 1} { type file; slave.pcm "null"; file "${c}"; format "raw" }\n`).join(''));
  caps.forEach((c) => rmSync(c, { force: true }));

  /** @param {string} dev @param {string[]} files @param {{eq?: boolean}} [o] */
  const play = (dev, files, o = {}) =>
    ctx.page.evaluate(
      async ({ dev, files, o }) => {
        const h = /** @type {any} */ (window).__stack;
        const e = h.engine;
        const s = h.settings;
        for (const [k, v] of Object.entries({ fade: false, auto: true, repeat: 0, shuffle: false })) e.setParam('transport', k, v);
        s.set('eq.on', !!o.eq);
        if (o.eq) s.set('eq.profiles', { l5: { name: 'L5', preamp: -3, auto: false, bands: [{ type: 'peaking', freq: 1000, q: 1, gain: 3 }] } }), s.set('eq.profile', 'l5');
        s.set('output.device', dev);
        s.set('output.mode', 'bitperfect');
        await new Promise((r) => setTimeout(r, 400));
        const tracks = files.map((p, i) => ({ id: `l5-${i}-${Math.random()}`, path: p, title: `l5 ${i}`, artist: '', album: '', duration: 0 }));
        /** @type {number[]} */
        const starts = [];
        const off = e.events.on('track', (/** @type {any} */ x) => starts.push(x.index));
        await e.queue.set(tracks, 0);
        await e.play();
        const t0 = performance.now();
        await new Promise((r) => setTimeout(r, 300));
        const mid = { native: h.output.hook().native, stages: e.stages() };
        while (e.state() !== 'ended' && performance.now() - t0 < 20000) await new Promise((r) => setTimeout(r, 100));
        off?.();
        const out = { state: e.state(), index: e.queue.index(), starts, ms: Math.round(performance.now() - t0), ...mid };
        s.set('eq.on', false);
        s.set('output.mode', 'shared');
        await e.queue.set([], 0);
        await new Promise((r) => setTimeout(r, 300));
        return out;
      },
      { dev, files, o },
    );
  const capOf = (/** @type {number} */ i) => (existsSync(caps[i]) ? readFileSync(caps[i]) : Buffer.alloc(0));
  const verdict = (/** @type {any[]} */ st) => st.filter((x) => x.active && !x.bitPerfect).map((x) => x.id);

  /* 1: 24/96 twice, gapless: one open, the capture is both tracks end to end */
  const r1 = await play('stack_tap1', [f['a-24-96'].src, f['b-24-96'].src]);
  const want1 = sha(Buffer.concat([readFileSync(f['a-24-96'].raw), readFileSync(f['b-24-96'].raw)]));
  const got1 = sha(capOf(0));
  const ok1 = got1 === want1 && r1.state === 'ended' && r1.index === 1 && r1.native && !verdict(r1.stages).length;
  rows.push({ case: '24/96 FLAC x2, gapless, Bit-perfect', detail: `sha ${got1.slice(0, 16)} vs ${want1.slice(0, 16)}; tracks ${r1.index + 1}; ${r1.ms} ms; processed: ${verdict(r1.stages).join(',') || 'none'}`, status: ok1 ? 'pass' : `FAIL ${got1 === want1 ? 'route/stages' : 'hash'}` });

  /* 2: 16/44.1 */
  const r2 = await play('stack_tap2', [f['c-16-44'].src]);
  const want2 = sha(readFileSync(f['c-16-44'].raw));
  const got2 = sha(capOf(1));
  const ok2 = got2 === want2 && r2.state === 'ended' && r2.native;
  rows.push({ case: '16/44.1 FLAC, Bit-perfect', detail: `sha ${got2.slice(0, 16)} vs ${want2.slice(0, 16)}; ${r2.ms} ms`, status: ok2 ? 'pass' : 'FAIL hash' });

  /* 3: a format change on the way: the device reopens (the tap keeps only the last open) */
  const r3 = await play('stack_tap3', [f['a-24-96'].src, f['c-16-44'].src]);
  const got3 = sha(capOf(2));
  const ok3 = got3 === want2 && r3.state === 'ended' && r3.index === 1;
  rows.push({ case: '24/96 then 16/44.1 (reopen at the join)', detail: `second track sha ${got3.slice(0, 16)}; tracks ${r3.index + 1}`, status: ok3 ? 'pass' : 'FAIL' });

  /* 4: DSP on: Web Audio plays and the signal path names the stage */
  const r4 = await play('stack_tap4', [f['c-16-44'].src], { eq: true });
  const named = verdict(r4.stages);
  const ok4 = !r4.native && named.includes('peq') && !existsSync(caps[3]);
  rows.push({ case: 'EQ on in Bit-perfect mode', detail: `route ${r4.native ? 'native' : 'shared'}; processed: ${named.join(',')}`, status: ok4 ? 'pass' : 'FAIL' });
  return { cols: COLS, rows };
}
