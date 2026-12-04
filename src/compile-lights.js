// RegThree compiler, lights/cameras/environment part. Pure JS, no three.js: everything here ends up as plain data
// in plan.stage, which src/runtime/lights.js turns into real lights, shadows, cameras and skies.
//
//   \p{Spot}[red 2]{6}   light atoms: placed by layouts like shapes, colored by classes, moved by lookaheads
//   \P{Point}            an anti-light (negative intensity: it *removes* light)
//   \p{Shadow=VSM}       stage settings: zero-width, last one wins
//   (?-c:…) (?t:…)       inline modifiers: shadow casting / receiving, camera target

import { TIME_NAMES } from './parse.js';

export const MAX_LIGHTS = 8;          // real three.js lights; more are faked with glowing particles
export const MAX_SHADOW_LIGHTS = 4;   // lights that actually render a shadow map
export const LIGHT_COLORS = {
  point: '#ffd9a0', spot: '#ffffff', area: '#c8e0ff', hemi: '#bcd0ff', sun: '#fff1d6', ambient: '#ffffff',
  probe: '#ffffff', candle: '#ff9a3c', disco: '#ff2bd6', lightning: '#cfe0ff',
};
const POSITIONAL = new Set(['point', 'spot', 'area', 'candle', 'disco']);
const CASTERS = new Set(['point', 'spot', 'sun', 'candle', 'disco', 'lightning']);

const hexToRgb = h => { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
const maxScale = m => Math.sqrt(Math.max(m[0] ** 2 + m[1] ** 2 + m[2] ** 2, m[4] ** 2 + m[5] ** 2 + m[6] ** 2, m[8] ** 2 + m[9] ** 2 + m[10] ** 2));

/** A \p{Key=Value} term: record the setting (a class colors it, e.g. fog color or env tint). Produces no instances. */
export function stageTerm(ctx, term) {
  const { key, value } = term.atom;
  (ctx.stage ??= {})[key] = { value, color: term.cls?.colors?.[0] ?? null, scale: term.cls?.scale ?? 1 };
  return [];
}

/** Inline modifier state (?c-r-t) of a term: fill in what inner terms did not already decide (inner wins). */
export function applyMods(out, mods) {
  if (!mods) return;
  for (const it of out) {
    if (it.cast === undefined) it.cast = mods.c;
    if (it.recv === undefined) it.recv = mods.r;
    if (it.tgt === undefined) it.tgt = mods.t;
  }
}

/** Split light items out of the instance list and build plan.stage. May push fake-light particles into `all`. */
export function finalizeStage(lightItems, all, ctx, flags, bounds) {
  const W = ctx.warnings, S = ctx.stage ?? {};
  const val = k => S[k]?.value;
  const lights = [];
  let faked = 0, dropped = 0;
  for (const it of lightItems) {
    const kind = it.light.kind;
    const color = it.c ?? hexToRgb(LIGHT_COLORS[kind]);
    if (lights.length >= MAX_LIGHTS) {
      if (POSITIONAL.has(kind)) { // too many real lights: fake it with a big additive particle (still GPU-animated)
        const M = it.M.slice(); for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10]) M[i] *= 2.5;
        all.push({ g: 'dot', wire: false, bg: false, m: null, c: color, mo: it.mo, neg: null, M });
        faked++;
      } else dropped++;
      continue;
    }
    const m = it.m ?? {};
    lights.push({
      kind, neg: !!it.light.neg, pos: [it.M[12], it.M[13], it.M[14]], scale: maxScale(it.M), color,
      motions: it.mo, cast: it.cast !== false && CASTERS.has(kind), wire: !!(m.wire || it.wire), glow: !!m.glow,
    });
  }
  if (faked) W.push(`${lightItems.length} lights: only ${MAX_LIGHTS} are real three.js lights (every light costs every pixel). The other ${faked} are glowing particles that light nothing.`);
  if (dropped) W.push(`${dropped} hemisphere/sun/ambient/probe lights beyond the first ${MAX_LIGHTS} lights were dropped (they cannot be faked).`);

  // shadows: on by default as soon as you place a light that can cast; \P{Shadow} turns them off
  const explicit = S.shadow !== undefined;
  const shadow = explicit ? (val('shadow') || null) : lights.some(l => l.cast) ? 'soft' : null;
  if (shadow) {
    let n = 0, cost = 0;
    for (const l of lights) if (l.cast) {
      if (n >= MAX_SHADOW_LIGHTS) { l.cast = false; continue; }
      n++; cost += l.kind === 'point' || l.kind === 'candle' ? 6 : 1;
    }
    if (lights.filter(l => CASTERS.has(l.kind) && !l.cast).length && n >= MAX_SHADOW_LIGHTS)
      W.push(`Only the first ${MAX_SHADOW_LIGHTS} lights cast shadows. Wrap the rest in (?-c:…) to make that explicit.`);
    if (cost > 18) W.push(`Shadows: ${cost} shadow-map renders per frame (each point light renders 6). Prefer \\p{Spot} or \\p{Sun} for shadows.`);
  } else for (const l of lights) l.cast = false;

  // camera target: (?t:…) instances, else the whole scene
  let target = null;
  const T = all.filter(it => it.tgt && !it.bg);
  if (T.length) {
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const it of T) { const e = 0.5 * maxScale(it.M); for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], it.M[12 + a] - e); mx[a] = Math.max(mx[a], it.M[12 + a] + e); } }
    target = { center: mn.map((v, a) => (v + mx[a]) / 2), radius: Math.max(0.75, Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2) };
  }

  let time = val('time');
  const cycle = time === 'cycle';
  if (typeof time === 'string') time = TIME_NAMES[time] ?? null;
  const stage = {
    lights, shadow, explicitShadow: explicit && !!shadow, target,
    camera: val('camera') ?? 'perspective', fov: val('fov') ?? null, zoom: val('zoom') ?? 1,
    controls: val('controls') ?? (flags.f ? 'fly' : null), view: val('view') ?? 'single',
    env: S.env ? { preset: val('env') || null, color: S.env.color } : null, blur: val('blur') ?? null,
    sky: S.sky ? (val('sky') || false) : null, time: time ?? null, cycle,
    fog: S.fog ? { type: val('fog') || null, color: S.fog.color, scale: S.fog.scale } : null,
    exposure: val('exposure') ?? null, tone: val('tone') ?? null,
    mirror: !!S.mirror, water: !!S.water, reflect: !!S.reflect,
  };

  // lint
  const fx = Object.keys(flags).filter(f => 'vkptco'.includes(f) || f === 'u');
  if (['fisheye', 'panorama', 'planet'].includes(stage.camera)) {
    W.push(`\\p{Camera=${stage.camera}} renders the scene 6 times per frame (cube camera). Keep instances modest.`);
    if (fx.length) W.push(`\\p{Camera=${stage.camera}} bypasses post-FX flags (${fx.join('')}).`);
  }
  if (stage.view !== 'single' && fx.length) W.push(`\\p{View=${stage.view}} renders several viewports and bypasses post-FX flags (${fx.join('')}).`);
  if (stage.reflect && bounds && all.length > 50000) W.push(`\\p{Reflect} re-renders ${all.length.toLocaleString()} instances into a cube map every 4th frame. Expensive.`);
  if (flags.l && !lights.length && !stage.env && !stage.sky) W.push('Flag l turns the lights out, and you placed no \\p{…} lights. Enjoy the void (only glowing things are visible).');
  return stage;
}

/** Extra lines for explain(). */
export function explainStage(st) {
  if (!st) return [];
  const L = [];
  const hex = c => '#' + c.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
  if (st.lights.length) {
    L.push('', '  lights  kind      color    intensity  position                 shadow  motions');
    st.lights.forEach((l, i) => L.push(`  ${String(i + 1).padStart(6)}  ${(l.neg ? '-' : '') + l.kind}`.padEnd(18) + ` ${hex(l.color)}  ${(l.neg ? '-' : '') + l.scale.toFixed(2)}`.padEnd(20)
      + `${l.pos.map(v => v.toFixed(1)).join(', ')}`.padEnd(25) + `${l.cast ? 'yes' : '-'}`.padEnd(8) + (l.motions.map(m => m.name).join(',') || '-')));
  }
  const s = [];
  if (st.shadow) s.push(`shadows ${st.shadow}`);
  if (st.camera !== 'perspective') s.push(`camera ${st.camera}`);
  if (st.fov) s.push(`fov ${st.fov}`);
  if (st.zoom !== 1) s.push(`zoom ${st.zoom}`);
  if (st.controls) s.push(`controls ${st.controls}`);
  if (st.view !== 'single') s.push(`view ${st.view}`);
  if (st.env) s.push(`env ${st.env.preset ?? 'off'}`);
  if (st.blur !== null) s.push(`blur ${st.blur}`);
  if (st.sky !== null) s.push(`sky ${st.sky || 'off'}`);
  if (st.cycle) s.push('time cycle'); else if (st.time !== null) s.push(`time ${st.time}h`);
  if (st.fog) s.push(`fog ${st.fog.type ?? 'off'}`);
  if (st.exposure !== null) s.push(`exposure ${st.exposure}`);
  if (st.tone) s.push(`tone ${st.tone}`);
  if (st.mirror) s.push('mirror floor');
  if (st.water) s.push('water');
  if (st.reflect) s.push('cube-camera reflections');
  if (st.target) s.push(`camera target r=${st.target.radius.toFixed(1)}`);
  if (s.length) L.push('', `stage: ${s.join(' · ')}`);
  return L;
}
