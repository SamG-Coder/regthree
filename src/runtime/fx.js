// fx/compute/audio/xr/perf runtime. src/runtime.js calls these hooks; everything else lives here.
//   fxUniforms(rt, draw, shared)  per material: audio + GPU-compute uniforms (creates the draw's simulation)
//   fxBuild(rt, plan, scene, cam, w, h)  after the camera: composer (plan.fx.passes, in order), time, audio, xr, perf
//   fxTimeStep(rt, dt) -> scaled dt, or null to skip this frame   (*SLOWMO) (*REVERSE) (*PAUSE) (*SKIP)
//   fxPreRender(rt, step) / fxPostRender(rt)   around the render call
//   fxResize(rt, w, h) / fxClear(rt)
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPixelatedPass } from 'three/addons/postprocessing/RenderPixelatedPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { SAOPass } from 'three/addons/postprocessing/SAOPass.js';
import { OutlinePass } from 'three/addons/postprocessing/OutlinePass.js';
import { AfterimagePass } from 'three/addons/postprocessing/AfterimagePass.js';
import { HalftonePass } from 'three/addons/postprocessing/HalftonePass.js';
import { DotScreenPass } from 'three/addons/postprocessing/DotScreenPass.js';
import { GlitchPass } from 'three/addons/postprocessing/GlitchPass.js';
import { FilmPass } from 'three/addons/postprocessing/FilmPass.js';
import { LUTPass } from 'three/addons/postprocessing/LUTPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { RGBShiftShader } from 'three/addons/shaders/RGBShiftShader.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { SobelOperatorShader } from 'three/addons/shaders/SobelOperatorShader.js';
import { LuminosityShader } from 'three/addons/shaders/LuminosityShader.js';
import { POST } from '../glsl.js';
import { DEPTH_FX, TILT_SHIFT } from '../glsl-fx.js';
import { COMPUTE_MOTIONS } from '../parse.js';
import { createSim } from './compute.js';
import { startAudio } from './audio.js';
import { startXR } from './xr.js';
import { startPerf } from './perf.js';

const EMPTY_FX = { passes: [], time: {}, audio: {}, xr: {}, perf: {}, compute: [], verbs: {} };

/* ------------------------------------------------------------ procedural 3D LUTs for (*LUT:name), sRGB in -> sRGB out */
const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
const sat = x => Math.min(1, Math.max(0, x));
const scurve = x => x * x * (3 - 2 * x);
const LUT_FNS = {
  noir: (r, g, b) => { const l = scurve(sat((lum(r, g, b) - 0.5) * 1.35 + 0.5)); return [l, l, l * 0.97]; },
  sepia: (r, g, b) => [sat(r * 0.393 + g * 0.769 + b * 0.189), sat(r * 0.349 + g * 0.686 + b * 0.168), sat(r * 0.272 + g * 0.534 + b * 0.131)],
  warm: (r, g, b) => [sat(r * 1.08 + 0.03), sat(g * 1.02 + 0.01), sat(b * 0.86)],
  cool: (r, g, b) => [sat(r * 0.88), sat(g * 1.0 + 0.01), sat(b * 1.1 + 0.04)],
  teal: (r, g, b) => { // teal shadows, orange highlights: every trailer ever
    const l = lum(r, g, b), k = scurve(l), t = [0.0, 0.32, 0.36], o = [1.0, 0.62, 0.3];
    const base = [r, g, b].map(c => sat(l + (c - l) * 1.25));
    return base.map((c, i) => sat(c * 0.75 + (t[i] * (1 - k) + o[i] * k) * 0.25 * (0.4 + l)));
  },
  vapor: (r, g, b) => { const l = lum(r, g, b); return [sat(0.3 + l * 0.9 + r * 0.2), sat(l * 0.55 + g * 0.2), sat(0.35 + l * 0.75)]; },
  matrix: (r, g, b) => { const l = scurve(lum(r, g, b)); return [l * 0.15, sat(l * 1.15 + 0.03), l * 0.3]; },
  blood: (r, g, b) => { const l = scurve(sat((lum(r, g, b) - 0.5) * 1.6 + 0.5)); return [sat(l * 1.2 + 0.06), l * 0.12, l * 0.1]; },
  gameboy: (r, g, b) => { const P = [[15, 56, 15], [48, 98, 48], [139, 172, 15], [155, 188, 15]]; const q = P[Math.min(3, Math.floor(lum(r, g, b) * 4))]; return q.map(v => v / 255); },
  invert: (r, g, b) => [1 - r, 1 - g, 1 - b],
};
const lutCache = new Map();
function makeLUT(name) {
  if (lutCache.has(name)) return lutCache.get(name);
  const S = 32, data = new Uint8Array(S * S * S * 4), fn = LUT_FNS[name] ?? LUT_FNS.teal;
  for (let b = 0; b < S; b++) for (let g = 0; g < S; g++) for (let r = 0; r < S; r++) {
    const o = fn(r / (S - 1), g / (S - 1), b / (S - 1)), i = (r + g * S + b * S * S) * 4;
    data[i] = o[0] * 255; data[i + 1] = o[1] * 255; data[i + 2] = o[2] * 255; data[i + 3] = 255;
  }
  const t = new THREE.Data3DTexture(data, S, S, S);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
  t.unpackAlignment = 1; t.needsUpdate = true;
  lutCache.set(name, t);
  return t;
}

/* ------------------------------------------------------------ hooks */
export function fxUniforms(rt, d, shared) {
  rt.fxU ??= { beat: { value: 0 } };
  shared.rtfxBeatU = rt.fxU.beat;
  if (d.motions.some(m => COMPUTE_MOTIONS.includes(m.name))) {
    const sim = createSim(rt.renderer, d, rt.plan, rt.U);
    (rt.fxSims ??= []).push(sim);
    Object.assign(shared, sim.uniforms);
  }
}

export function fxBuild(rt, plan, scene, cam, w, h) {
  const fx = plan.fx ?? EMPTY_FX, F = plan.flags;
  rt.fxPlan = fx;
  // ---- time
  const t = fx.time;
  rt.fxTime = { scale: t.pause !== undefined ? 0 : (t.slowmo ?? 1) * (t.reverse ? -1 : 1), skip: t.skip ?? 1, frame: 0, acc: 0 };
  if (t.pause !== undefined) rt.time = t.pause;
  else if (t.reverse && rt.time < 600) rt.time += 600; // run backwards from 10 minutes in, so shaders keep positive time
  // ---- composer
  rt.composer = null; rt.fxPass = null; rt.fxPasses = [];
  if (fx.passes.length) buildComposer(rt, fx, plan, scene, cam, w, h);
  // ---- (*DOLLY): an AnimationClip on the camera, played by an AnimationMixer
  if (t.dolly) {
    const T = t.dolly, c = rt.target, dist = rt.camDist, K = 8, times = [], vals = [];
    for (let i = 0; i <= K; i++) {
      const a = (i / K) * Math.PI * 2, r = dist * (0.7 + 0.3 * Math.cos(2 * a));
      times.push((i / K) * T);
      vals.push(c.x + Math.sin(a) * r, c.y + dist * (0.12 + 0.3 * (0.5 + 0.5 * Math.sin(3 * a))), c.z + Math.cos(a) * r);
    }
    const clip = new THREE.AnimationClip('dolly', T, [new THREE.VectorKeyframeTrack('.position', times, vals, THREE.InterpolateSmooth)]);
    rt.fxMixer = new THREE.AnimationMixer(cam);
    rt.fxMixer.clipAction(clip).play();
  }
  // ---- audio, xr, perf
  rt.fxAudio = startAudio(rt, fx.audio, scene, cam, plan);
  if (fx.xr.vr !== undefined || fx.xr.ar !== undefined) rt.fxXR = startXR(rt, fx.xr, scene, plan);
  if (F.d || fx.perf.hud !== undefined || fx.perf.bench !== undefined) rt.fxPerf = startPerf(rt, { bench: fx.perf.bench, hudBelow: !!F.d });
}

function buildComposer(rt, fx, plan, scene, cam, w, h) {
  const r = rt.renderer, dpr = r.getPixelRatio(), W = Math.round(w * dpr), H = Math.round(h * dpr);
  const names = new Set(fx.passes.map(p => p.name)), arg = n => fx.passes.find(p => p.name === n)?.arg;
  const animated = plan.draws.some(d => d.motions.length);
  const depthFx = !names.has('PIXELATE') && (names.has('SSAO') || names.has('DOF'));
  const target = depthFx ? new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(W, H) }) : undefined;
  const comp = new EffectComposer(r, target);
  // the composer clones target 1; a cloned DepthTexture shares its GPU texture (same Source) = feedback loop. Unshare.
  if (depthFx) comp.renderTarget2.depthTexture = new THREE.DepthTexture(W, H);
  const add = p => { comp.addPass(p); rt.fxPasses.push(p); return p; };
  const res = () => ({ value: new THREE.Vector2(W, H) });

  if (names.has('PIXELATE')) {
    const p = add(new RenderPixelatedPass(arg('PIXELATE'), scene, cam));
    p.normalEdgeStrength = animated ? 0 : 0.3; p.depthEdgeStrength = animated ? 0 : 0.4; // edges come from a rest-pose render
  } else add(new RenderPass(scene, cam));

  for (const { name, arg: a } of fx.passes) {
    switch (name) {
      case 'SSAO': case 'DOF': {
        if (!depthFx || rt.fxDepth) break; // one pass does both, right after the render (it reads that render's depth)
        const pass = new ShaderPass({
          ...DEPTH_FX,
          defines: { ...(names.has('SSAO') ? { SSAO: '' } : {}), ...(names.has('DOF') ? { DOF: '' } : {}) },
          uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, res: res(), near: { value: cam.near }, far: { value: cam.far },
            focus: { value: rt.camDist }, dofAmount: { value: (arg('DOF') ?? 0) * 0.5 }, aoAmount: { value: arg('SSAO') ?? 0 },
            aoRadius: { value: 1.0 }, fovScale: { value: 0.5 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) } },
        });
        const render = pass.render.bind(pass);
        pass.render = (rr, wb, rb, dt, m) => { pass.uniforms.tDepth.value = rb.depthTexture; render(rr, wb, rb, dt, m); };
        rt.fxDepth = add(pass); pass.fxRes = true;
        break;
      }
      case 'GTAO': { const p = add(new GTAOPass(scene, cam, W, H)); p.blendIntensity = Math.min(1, a); break; }
      case 'SAO': { const p = add(new SAOPass(scene, cam, new THREE.Vector2(W, H))); p.params.saoIntensity *= a; break; }
      case 'TILTSHIFT': add(new ShaderPass({ ...TILT_SHIFT, uniforms: { tDiffuse: { value: null }, res: res(), amount: { value: a } } })).fxRes = true; break;
      case 'OUTLINE': {
        const meshes = scene.children.filter(o => o.isInstancedMesh);
        const still = meshes.filter((m, i) => plan.draws[i] && !plan.draws[i].motions.length && !plan.draws[i].bg);
        const p = add(new OutlinePass(new THREE.Vector2(W, H), scene, cam, still));
        p.edgeThickness = a; p.edgeStrength = 5; p.visibleEdgeColor.set('#ffffff'); p.hiddenEdgeColor.set('#3a2b5a');
        break;
      }
      case 'BLOOM': add(new UnrealBloomPass(new THREE.Vector2(w, h), a, 0.4, 0.85)); break;
      case 'AFTERIMAGE': add(new AfterimagePass(a)); break;
      case 'FLAGS': {
        const pass = new ShaderPass({ uniforms: { tDiffuse: { value: null }, time: { value: 0 }, res: res() }, ...POST });
        const D = { v: 'VAPOR', k: 'KALEIDO', p: 'PIXEL', t: 'TRIP', c: 'CRT', o: 'OUTLINE' };
        pass.material.defines = Object.fromEntries([...a].map(k => [D[k], '']));
        rt.fxPass = add(pass);
        break;
      }
      case 'RGBSHIFT': add(new ShaderPass(RGBShiftShader)).uniforms.amount.value = a; break;
      case 'HALFTONE': add(new HalftonePass(W, H, { shape: 1, radius: a * dpr, scatter: 0, blending: 1, blendingMode: 1, greyscale: false })); break;
      case 'DOTSCREEN': add(new DotScreenPass(new THREE.Vector2(0.5, 0.5), 0.5, a)); break;
      case 'SOBEL': { add(new ShaderPass(LuminosityShader)); add(new ShaderPass(SobelOperatorShader)).fxRes = 'sobel'; break; }
      case 'GLITCH': { const p = add(new GlitchPass()); p.goWild = a >= 2; break; }
      case 'FILM': add(new FilmPass(a, false)); break;
      case 'OUTPUT': add(new OutputPass()); break;
      case 'LUT': add(new LUTPass({ lut: makeLUT(a), intensity: 1 })); break;
      case 'FXAA': add(new ShaderPass(FXAAShader)).fxRes = 'fxaa'; break;
      case 'SMAA': add(new SMAAPass(W, H)); break;
    }
  }
  rt.composer = comp;
}

export function fxTimeStep(rt, dt) {
  const T = rt.fxTime;
  if (!T) return dt;
  T.acc += dt;
  if (T.skip > 1 && T.frame++ % T.skip) return null;
  const real = T.acc; T.acc = 0;
  return real * T.scale;
}

export function fxPreRender(rt, step) {
  rt.fxPerf?.begin();
  if (rt.fxSims) for (const s of rt.fxSims) s.step(step);
  if (rt.fxU) rt.fxU.beat.value = rt.fxAudio ? rt.fxAudio.beat(rt.time) : 0;
  rt.fxAudio?.update();
  if (rt.fxMixer) { rt.fxMixer.update(step); rt.camera.lookAt(rt.target); }
  if (rt.fxDepth) {
    const u = rt.fxDepth.uniforms;
    u.near.value = rt.camera.near; u.far.value = rt.camera.far;
    u.focus.value = rt.camera.position.distanceTo(rt.controls ? rt.controls.target : rt.target);
  }
}

export function fxPostRender(rt) { rt.fxPerf?.end(); }

export function fxResize(rt, w, h) {
  if (!rt.fxPasses) return;
  const dpr = rt.renderer.getPixelRatio(), W = w * dpr, H = h * dpr;
  for (const p of rt.fxPasses) {
    if (p.fxRes === true) p.uniforms.res.value.set(W, H);
    else if (p.fxRes === 'sobel') p.uniforms.resolution.value.set(W, H);
    else if (p.fxRes === 'fxaa') p.uniforms.resolution.value.set(1 / W, 1 / H);
  }
}

export function fxClear(rt) {
  for (const s of rt.fxSims ?? []) s.dispose();
  rt.fxSims = null;
  for (const p of rt.fxPasses ?? []) p.dispose?.();
  rt.fxPasses = null; rt.fxDepth = null;
  rt.fxAudio?.dispose(); rt.fxAudio = null;
  rt.fxXR?.dispose(); rt.fxXR = null;
  rt.fxPerf?.dispose(); rt.fxPerf = null;
  rt.fxMixer?.stopAllAction(); rt.fxMixer = null;
}
