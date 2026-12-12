/* How many particles: enough to read as a field at 1280 x 720, few enough for 60 fps on a
   software renderer (B21 perf check). */
export { stepParticles, particleAt, createParticles } from '../../shared/visuals/particles.js';
export const PARTICLE_COUNT = 420;
