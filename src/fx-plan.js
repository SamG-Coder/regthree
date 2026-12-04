// RegThree fx planner — (*VERBS) + flags  ->  a post-processing pipeline, time/audio/xr/perf options and GPU-compute
// sims, as plain data. Pure JS, no three.js: runs in Node for `r3 explain` and the tests.
// The runtime (src/runtime/fx.js) builds exactly the pipeline listed here, in this order.

import { RegThreeError, VERBS, COMPUTE_MOTIONS } from './parse.js';

/** Composer order. Depth-reading passes come first (they need the depth buffer before anything overwrites it);
 *  anti-aliasing comes last, after tone mapping (FXAA/SMAA expect sRGB). `fetches` = full-screen texture samples per
 *  output pixel (counted from the shaders); `ms` = cost at 1920×1080 on a mid desktop GPU (GTX 1660 / M1 class),
 *  calibrated from GPU timer queries on an RTX 5080 (see docs/POSTFX_COMPUTE_AUDIO_XR.md §5) scaled by pixels and ~5×
 *  bandwidth. Multiply by ~5 again for a mid phone at DPR 2. `scene` = extra scene renders (cost grows with the scene). */
export const PASSES = {
  PIXELATE:   { fetches: 9,  ms: 0.25, scene: 1,   depth: 'own',  note: 'replaces the main render (low-res scene + normal/depth edge pass)' },
  SSAO:       { fetches: 17, ms: 0.4, scene: 0,   depth: 'real', note: '16-tap depth-difference AO (no normals); follows GPU motions; shares a pass with DOF' },
  GTAO:       { fetches: 40, ms: 1.0, scene: 1,   depth: 'rest', note: 'GTAOPass: re-renders normals/depth with override materials (rest pose)' },
  SAO:        { fetches: 30, ms: 1.0, scene: 1,   depth: 'rest', note: 'SAOPass: re-renders depth+normals (rest pose), 2 blur passes' },
  DOF:        { fetches: 65, ms: 1.4, scene: 0,   depth: 'real', note: '32-tap golden-angle bokeh (color + depth per tap), CoC from the real depth buffer' },
  TILTSHIFT:  { fetches: 24, ms: 0.3, scene: 0,   depth: null,   note: '24-tap blur weighted by distance from the screen band' },
  OUTLINE:    { fetches: 25, ms: 1.2, scene: 2,   depth: 'rest', note: 'OutlinePass: 2 extra renders of the selected (motionless) draws + 5 passes' },
  BLOOM:      { fetches: 48, ms: 0.9, scene: 0,   depth: null,   note: 'UnrealBloomPass: 5 mip levels × separable blur + composite' },
  AFTERIMAGE: { fetches: 2,  ms: 0.3, scene: 0,   depth: null,   note: 'AfterimagePass: max(previous × damp, current) — motion trails' },
  FLAGS:      { fetches: 4,  ms: 0.2, scene: 0,   depth: null,   note: 'the built-in flags pass (v k p t c o), one shader with #defines' },
  RGBSHIFT:   { fetches: 3,  ms: 0.1, scene: 0,  depth: null,   note: 'RGBShiftShader' },
  HALFTONE:   { fetches: 12, ms: 1.9, scene: 0,   depth: null,   note: 'HalftonePass: per-channel rotated dot grids' },
  DOTSCREEN:  { fetches: 1,  ms: 0.1, scene: 0,   depth: null,   note: 'DotScreenShader' },
  SOBEL:      { fetches: 10, ms: 0.3, scene: 0,   depth: null,   note: 'LuminosityShader + SobelOperatorShader (2 passes)' },
  GLITCH:     { fetches: 4,  ms: 0.15, scene: 0,   depth: null,   note: 'GlitchPass (random displacement map)' },
  FILM:       { fetches: 1,  ms: 0.1, scene: 0,   depth: null,   note: 'FilmPass grain + scanlines' },
  LUT:        { fetches: 2,  ms: 0.12, scene: 0,  depth: null,   note: 'LUTPass: one 32³ Data3DTexture lookup' },
  OUTPUT:     { fetches: 1,  ms: 0.25, scene: 0,   depth: null,   note: 'OutputPass: tone mapping + sRGB' },
  FXAA:       { fetches: 9,  ms: 0.2, scene: 0,  depth: null,   note: 'FXAAShader' },
  SMAA:       { fetches: 20, ms: 0.4, scene: 0,   depth: null,   note: 'SMAAPass: edges, weights, blend (3 passes)' },
};
export const PASS_ORDER = ['PIXELATE', 'SSAO', 'DOF', 'GTAO', 'SAO', 'TILTSHIFT', 'OUTLINE', 'BLOOM', 'AFTERIMAGE', 'FLAGS',
  'RGBSHIFT', 'HALFTONE', 'DOTSCREEN', 'SOBEL', 'GLITCH', 'FILM', 'OUTPUT', 'LUT', 'FXAA', 'SMAA'];
const AFTER_OUTPUT = ['LUT', 'FXAA', 'SMAA']; // these expect display-referred sRGB
export const DEFAULTS = {
  PIXELATE: 6, SSAO: 1, GTAO: 1, SAO: 1, DOF: 6, TILTSHIFT: 6, OUTLINE: 2, BLOOM: 0.9, AFTERIMAGE: 0.92, RGBSHIFT: 0.004,
  HALFTONE: 4, DOTSCREEN: 1.2, GLITCH: 1, FILM: 0.5, LUT: 'teal', SLOWMO: 0.25, PAUSE: 1, SKIP: 2, DOLLY: 16, BEAT: 120,
  TONE: 110, BENCH: 5,
};
/** Flags that are shorthands for verbs (flag letters b j n q r w z belong to this module). */
export const FLAG_VERBS = {
  b: [['BEAT', null]], j: [['GLITCH', 1]], n: [['LUT', 'noir'], ['FILM', 0.6]], q: [['SSAO', 1], ['SMAA', null]],
  r: [['REVERSE', null]], w: [['AFTERIMAGE', null]], z: [['SLOWMO', 0.3]], u: [['BLOOM', 0.55]],
};
/** Real PCRE verbs that expand to other verbs. */
const VERB_MACROS = { FAIL: [['GLITCH', 2], ['LUT', 'blood'], ['RGBSHIFT', 0.01]], ACCEPT: [['LUT', 'warm'], ['BLOOM', 0.6]] };
export const COMPUTE_MAX = 262144; // 512×512 state texture

/** verbs (AST atoms), flags, draws -> fx plan. Pushes lint into `warnings`. Throws for (*LIMIT_MATCH) overruns. */
export function planFx(verbAtoms, flags, draws, warnings, { instances = 0, src = '' } = {}) {
  const v = {};
  const set = (name, arg) => { v[name] = arg ?? DEFAULTS[name] ?? true; };
  for (const [f, list] of Object.entries(FLAG_VERBS)) if (flags[f]) for (const [n, a] of list) set(n, a);
  for (const atom of verbAtoms) {
    if (VERB_MACROS[atom.name]) { for (const [n, a] of VERB_MACROS[atom.name]) set(n, a); continue; }
    if (VERBS[atom.name]?.group === 'noop') continue;
    if (atom.name === 'LIMIT_MATCH' && atom.arg !== null && instances > atom.arg)
      throw new RegThreeError(`Catastrophic backtracking: ${instances.toLocaleString()} instances exceed (*LIMIT_MATCH=${atom.arg})`, src, atom.pos, 'CatastrophicBacktrackingError');
    set(atom.name, atom.arg);
  }

  const fxFlags = ['v', 'k', 'p', 't', 'c', 'o'].filter(k => flags[k]);
  const passes = [];
  for (const name of PASS_ORDER) {
    if (name === 'FLAGS') { if (fxFlags.length) passes.push({ name, arg: fxFlags.join(''), ...PASSES[name] }); continue; }
    if (name === 'OUTPUT') continue; // added below only if there is a composer at all
    if (v[name] !== undefined) passes.push({ name, arg: v[name], ...PASSES[name] });
  }
  if (passes.length) { // tone mapping goes right before the LUT / anti-aliasing (or last)
    const aa = passes.findIndex(p => AFTER_OUTPUT.includes(p.name));
    passes.splice(aa < 0 ? passes.length : aa, 0, { name: 'OUTPUT', arg: null, ...PASSES.OUTPUT });
  }

  const animated = draws.some(d => d.motions.length);
  const compute = [];
  draws.forEach((d, i) => {
    const sims = d.motions.filter(m => COMPUTE_MOTIONS.includes(m.name));
    if (!sims.length) return;
    if (sims.length > 1) warnings.push(`Draw ${i + 1} has ${sims.map(s => s.name).join(' + ')}: one GPU simulation per draw, '${sims[sims.length - 1].name}' wins.`);
    const sim = sims[sims.length - 1];
    if (d.count > COMPUTE_MAX) throw new RegThreeError(`(?=${sim.name}) supports at most ${COMPUTE_MAX.toLocaleString()} instances per draw (a 512×512 state texture); this draw has ${d.count.toLocaleString()}`, src, 0, 'CatastrophicBacktrackingError');
    const W = Math.ceil(Math.sqrt(d.count)), H = Math.ceil(d.count / W);
    compute.push({ draw: i, motion: sim.name, speed: sim.speed, count: d.count, tex: [W, H], fetches: sim.name === 'boids' ? 26 : sim.name === 'gravity' ? 18 : 6 });
  });

  // lint: things an AI can fix
  const ms = passes.reduce((a, p) => a + p.ms, 0), fetches = passes.reduce((a, p) => a + p.fetches, 0);
  const extraScenes = passes.reduce((a, p) => a + p.scene, 0);
  if (ms > 3) warnings.push(`Post-processing ≈ ${ms.toFixed(1)} ms/frame at 1080p on a mid desktop GPU (≈ ${(ms * 5).toFixed(0)} ms on a mid phone). Mobile budget is ~4 ms of post on the phone (≈ 0.8 ms in these units): drop ${passes.slice().sort((a, b) => b.ms - a.ms)[0].name}.`);
  if (extraScenes >= 2) warnings.push(`${extraScenes} extra scene renders from ${passes.filter(p => p.scene).map(p => p.name).join(', ')}: every draw call is paid again.`);
  const rest = passes.filter(p => p.depth === 'rest' && p.name !== 'OUTLINE');
  if (rest.length && animated) warnings.push(`(*${rest[0].name}) re-renders with override materials, so GPU motions are invisible to it (occlusion at the rest pose). Use (*SSAO), which reads the real depth buffer.`);
  if (v.OUTLINE !== undefined && animated) warnings.push('(*OUTLINE) only outlines motionless draws (moving instances would be outlined where they used to be).');
  if (v.FXAA !== undefined && v.SMAA !== undefined) warnings.push('(*FXAA) and (*SMAA) together: pick one. SMAA is sharper, FXAA is cheaper.');
  if (v.PIXELATE !== undefined && (v.DOF !== undefined || v.SSAO !== undefined)) warnings.push('(*PIXELATE) renders its own low-res target without a depth texture: (*DOF)/(*SSAO) are skipped.');
  if (v.SLOWMO !== undefined && v.PAUSE !== undefined) warnings.push('(*PAUSE) wins over (*SLOWMO): a stopped clock has no speed.');
  const beats = draws.some(d => d.motions.some(m => m.name === 'beat' || m.name === 'groove'));
  if (beats && v.BEAT === undefined && v.MIC === undefined) warnings.push('(?=beat)/(?=groove) without (*BEAT), (*MIC) or flag b: dancing to an imaginary 120 bpm metronome.');
  if (compute.some(c => c.motion === 'cloth') && compute.some(c => c.motion === 'cloth' && c.count < 16)) warnings.push('(?=cloth) with fewer than 16 instances is not cloth, it is a sad string.');
  if (compute.length && (v.REVERSE !== undefined)) warnings.push('(*REVERSE) cannot rewind GPU physics (boids/gravity/cloth): entropy only goes one way.');

  const pick = (...names) => Object.fromEntries(names.filter(n => v[n] !== undefined).map(n => [n.toLowerCase(), v[n]]));
  return {
    verbs: v,
    passes,
    cost: { ms: +ms.toFixed(2), fetches, extraScenes },
    time: pick('SLOWMO', 'REVERSE', 'PAUSE', 'SKIP', 'DOLLY'),
    audio: pick('BEAT', 'TONE', 'THEREMIN', 'MIC'),
    xr: pick('VR', 'AR'),
    perf: pick('BENCH', 'HUD'),
    compute,
  };
}

/** Lines appended to `explain()`. */
export function explainFx(fx) {
  const L = [];
  const fmtArg = a => (a === true || a === null ? '' : `:${a}`);
  if (fx.passes.length) {
    L.push('');
    L.push(`post: ${fx.passes.map(p => p.name + fmtArg(p.arg)).join(' -> ')}`);
    L.push(`      ≈ ${fx.cost.ms} ms @1080p desktop · ${fx.cost.fetches} fetches/px · ${fx.cost.extraScenes} extra scene renders`);
  }
  const group = (label, o) => { const k = Object.entries(o); if (k.length) L.push(`${label}: ${k.map(([n, a]) => n + fmtArg(a)).join(' ')}`); };
  group('time', fx.time); group('audio', fx.audio); group('xr', fx.xr); group('perf', fx.perf);
  for (const c of fx.compute) L.push(`gpu compute: draw ${c.draw + 1} (?=${c.motion}) ${c.count} agents in a ${c.tex[0]}×${c.tex[1]} float texture, ${c.fetches} fetches/agent/step`);
  return L;
}
