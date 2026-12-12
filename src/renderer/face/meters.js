/* Reading the meters (the gift's apps/hifi/index.js): the analysers tap the master. A
   needle is a second-order thing with a spring and some friction, so it overshoots a
   transient and settles back. That lag is the whole reason an analogue meter reads as one. */

/** @param {Record<string, any>} S @param {{analysers: {an: AnalyserNode, anL: AnalyserNode, anR: AnalyserNode}}} engine */
export function createMeters(S, engine) {
  let ampNow = 0, bassNow = 0;
  const M = { freq: /** @type {Uint8Array | null} */ (null), wave: /** @type {Uint8Array | null} */ (null), amp: 0, bass: 0 };
  /* B09: the engine makes a new output (and analysers) per sample rate, and none before
     the first track, so they are looked up each frame; the sizes never change */
  const fBuf = new Uint8Array(1024);
  const wBuf = new Uint8Array(2048);
  const lBuf = new Float32Array(1024);
  const rBuf = new Float32Array(1024);

  function meters(dt) {
    /* a suspended context (paused, B09) leaves its analysers holding the last sound */
    const live = /** @type {any} */ (engine).ctx?.state === 'running';
    const { an, anL, anR } = live ? engine.analysers : { an: null, anL: null, anR: null };
    if (!an) { fBuf.fill(0); wBuf.fill(128); lBuf.fill(0); rBuf.fill(0); }
    if (an) { an.getByteFrequencyData(fBuf); an.getByteTimeDomainData(wBuf); }
    M.freq = fBuf; M.wave = wBuf;
    let lo = 0; for (let i = 1; i < 10; i++) lo += fBuf[i];
    M.bass = bassNow = Math.min(1, lo / (9 * 255));
    let peak = 0; for (let i = 0; i < wBuf.length; i += 8) peak = Math.max(peak, Math.abs(wBuf[i] - 128) / 128);
    M.amp = ampNow = peak;
    S.glow += (bassNow - S.glow) * Math.min(1, dt * 6);

    const getF = (an, out) => { if (an && an.getFloatTimeDomainData) { an.getFloatTimeDomainData(out); return true; } return false; };
    let rmsL = 0, rmsR = 0, dot = 0, magL = 0, magR = 0;
    if (getF(anL, lBuf) && getF(anR, rBuf)) {
      for (let i = 0; i < lBuf.length; i++) {
        const a = lBuf[i], b = rBuf[i];
        rmsL += a * a; rmsR += b * b; dot += a * b; magL += a * a; magR += b * b;
      }
      rmsL = Math.sqrt(rmsL / lBuf.length); rmsR = Math.sqrt(rmsR / rBuf.length);
      const den = Math.sqrt(magL * magR);
      const c = den > 1e-9 ? dot / den : 1;
      S.corr += (c - S.corr) * Math.min(1, dt * 4);
    } else { rmsL = rmsR = ampNow * 0.7; }

    /* a needle is a mass on a spring: drive it, damp it, let it overshoot */
    const drive = (val, pos, vel) => {
      /* calibrated so an ordinary track sits around 0VU — three quarters
         across — rather than never leaving the peg */
      const target = Math.min(1.08, Math.pow(val * 7, 0.55));
      const k = 190, damp = 17;
      vel += (target - pos) * k * dt;
      vel -= vel * damp * dt;
      pos += vel * dt;
      if (pos < 0) { pos = 0; vel = 0; }
      return [pos, vel];
    };
    let a = drive(rmsL, S.vuL, S.vuLv); S.vuL = a[0]; S.vuLv = a[1];
    let b = drive(rmsR, S.vuR, S.vuRv); S.vuR = b[0]; S.vuRv = b[1];
    S.peakL = Math.max(S.peakL - dt * 0.22, S.vuL);
    S.peakR = Math.max(S.peakR - dt * 0.22, S.vuR);
    /* B12: the output's clip and limiting lamps (after the limiter, which the analysers precede) */
    const lm = /** @type {any} */ (engine).loudness?.meter();
    S.clip = !!lm?.clip; S.limiting = !!lm?.limiting;
  }
  return { M, meters };
}
