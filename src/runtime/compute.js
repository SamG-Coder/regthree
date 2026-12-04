// GPU compute motions: (?=boids) (?=gravity) (?=cloth).
// Each draw with one of these motions gets a GPUComputationRenderer whose float textures hold every instance's
// position and velocity (or previous position, for Verlet cloth). The vertex shader reads its own texel by
// gl_InstanceID (see rtfxApply in src/glsl-fx.js), so the CPU never touches an instance after setup.
import * as THREE from 'three';
import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js';
import { COMPUTE_MOTIONS } from '../parse.js';
import { boidsVelocityShader, EULER_POSITION, GRAVITY_VELOCITY, CLOTH_POSITION, CLOTH_PREVIOUS } from '../glsl-fx.js';

const STEP = { boids: 1 / 120, gravity: 1 / 120, cloth: 1 / 360 }; // fixed sim steps (stable, frame-rate independent)
const MAX_STEPS = 10;

/** Create the simulation for one draw. `U` is the runtime's shared uniforms (mouse, radius...). */
export function createSim(renderer, d, plan, U) {
  const motion = d.motions.filter(m => COMPUTE_MOTIONS.includes(m.name)).pop();
  const n = d.count, W = Math.ceil(Math.sqrt(n)), H = Math.ceil(n / W);
  const uniforms = {
    rtfxPosT: { value: null }, rtfxVelT: { value: null }, rtfxW: { value: W }, rtfxOn: { value: 0 },
  };
  const noop = { uniforms, step() {}, dispose() {}, motion: motion.name };
  let gpu;
  try { gpu = new GPUComputationRenderer(W, H, renderer); } catch (e) { console.warn('[RegThree] GPU compute unavailable:', e.message); return noop; }

  const { center, radius } = plan.bounds;
  const pos0 = gpu.createTexture(), vel0 = gpu.createTexture();
  const P = pos0.image.data, V = vel0.image.data;
  for (let i = 0; i < n; i++) P.set([d.matrices[i * 16 + 12], d.matrices[i * 16 + 13], d.matrices[i * 16 + 14], 1], i * 4);
  // deterministic per-agent noise (runtime may use Math.random, but the same program should fly the same way)
  const h = i => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };
  const maxV = radius * 0.45 * motion.speed;
  for (let i = 0; i < n; i++) {
    const x = P[i * 4] - center[0], y = P[i * 4 + 1] - center[1], z = P[i * 4 + 2] - center[2];
    if (motion.name === 'boids') V.set([(h(i) - 0.5) * maxV, (h(i + 0.3) - 0.5) * maxV * 0.4, (h(i + 0.7) - 0.5) * maxV, 1], i * 4);
    else if (motion.name === 'gravity') { // tangential velocity for a circular orbit around +Y (matches GM in the shader)
      const r = Math.max(Math.hypot(x, z), radius * 0.05), eps = radius * 0.08;
      const GM = (2 * Math.PI / 14) ** 2 * (radius * 0.6) ** 3 * motion.speed ** 2;
      const R = Math.hypot(x, y, z), r2 = R * R + eps * eps;
      const v = Math.sqrt(GM * R * R / (r2 ** 1.5)) * (0.9 + 0.2 * h(i));
      V.set([-z / r * v, 0, x / r * v, 1], i * 4);
    } else V.set(P.subarray(i * 4, i * 4 + 4), i * 4); // cloth: previous position = current (at rest)
  }
  const origin = new THREE.DataTexture(P.slice(), W, H, THREE.RGBAFormat, THREE.FloatType);
  origin.needsUpdate = true;

  // cloth hangs from the texel row with the highest average Y (the top of a (?<wall>…)); flat grids hang by their last full row
  let pinRow = -1;
  if (motion.name === 'cloth') {
    let best = -Infinity; const fullRows = Math.floor(n / W);
    for (let r = 0; r < fullRows; r++) {
      let s = 0; for (let c = 0; c < W; c++) s += P[(r * W + c) * 4 + 1];
      if (s / W >= best - 1e-6) { best = s / W; pinRow = r; }
    }
  }

  const full = motion.name === 'boids' && n <= 512; // O(n²) is exact but 1024 agents already cost ~0.4 ms on an RTX 5080
  const velShader = motion.name === 'boids' ? boidsVelocityShader(full) : motion.name === 'gravity' ? GRAVITY_VELOCITY : CLOTH_PREVIOUS;
  const posShader = motion.name === 'cloth' ? CLOTH_POSITION : EULER_POSITION;
  const vVar = gpu.addVariable('textureVelocity', velShader, vel0);
  const pVar = gpu.addVariable('texturePosition', posShader, pos0);
  gpu.setVariableDependencies(vVar, [pVar, vVar]);
  gpu.setVariableDependencies(pVar, [pVar, vVar]);
  const SU = {
    dt: { value: STEP[motion.name] }, time: { value: 0 }, radius: { value: radius }, count: { value: n },
    mouseR: U.rtMouseR, mouse: U.rtMouse, speed: { value: motion.speed }, pinRow: { value: pinRow },
    center: { value: new THREE.Vector3(...center) }, origin: { value: origin },
  };
  for (const v of [vVar, pVar]) Object.assign(v.material.uniforms, SU);
  const err = gpu.init();
  if (err) { console.warn('[RegThree] GPU compute unavailable:', err); gpu.dispose(); origin.dispose(); return noop; }

  const publish = () => {
    uniforms.rtfxPosT.value = gpu.getCurrentRenderTarget(pVar).texture;
    uniforms.rtfxVelT.value = gpu.getCurrentRenderTarget(vVar).texture;
  };
  publish(); uniforms.rtfxOn.value = 1;
  let acc = 0, simTime = 0;
  return {
    uniforms, motion: motion.name, size: [W, H],
    /** Advance by dt seconds of (scaled) scene time. Negative dt is ignored: physics does not rewind. */
    step(dt) {
      acc = Math.min(acc + Math.max(0, dt), STEP[motion.name] * MAX_STEPS);
      let steps = 0;
      while (acc >= STEP[motion.name] && steps < MAX_STEPS) {
        acc -= STEP[motion.name]; simTime += STEP[motion.name]; SU.time.value = simTime;
        gpu.compute(); steps++;
      }
      if (steps) publish();
    },
    dispose() { gpu.dispose(); origin.dispose(); },
  };
}
