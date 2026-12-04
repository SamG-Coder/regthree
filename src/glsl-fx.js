// GLSL for the fx/compute/audio additions. Pure strings: no three.js import, so Node can load it.
//
// Motion snippets follow the rules of src/glsl.js: they run inside rtMotion(p, n) with `id`, `o`, `t`, `off`, `orb`
// in scope, and every capital S is replaced by the motion's speed — so these snippets never contain a capital S.
// Anything with capitals lives in fxMotionPrelude(), which is emitted at global scope before rtMotion.

import { COMPUTE_MOTIONS } from './parse.js';

export const FX_LOCAL = {
  // scale with the audio kick (rtfxBeat() is 0..1; synthesized from the clock until audio is unmuted)
  beat: 'p *= 1.0 + rtfxBeat() * 0.45 * S;',
  // morph-target-ish: blend the mesh toward a sphere, then a cube, and back (per-vertex, no morph attributes needed)
  morph: `{ float k = 0.5 - 0.5*cos(t*S*1.1 + id*0.37); vec3 q = normalize(p + vec3(1e-5)); vec3 a = abs(q);
    vec3 cube = q / max(max(a.x, a.y), a.z) * 0.5; vec3 ball = q * 0.5;
    vec3 tg = mix(ball, cube, step(0.5, fract(t*S*0.0875 + id*0.13)));
    p = mix(p, tg, k*0.9); n = normalize(mix(n, normalize(p), k*0.9)); }`,
};

export const FX_WORLD = {
  groove: 'off.y += rtfxBeat() * (0.5 + rtHash1(id)) * 1.4 * S;',
  // GPU-compute motions: the instance's position comes from a float texture updated by GPUComputationRenderer
  boids: 'rtfxApply(p, n, off, o, id, true);',
  gravity: 'rtfxApply(p, n, off, o, id, false);',
  cloth: 'rtfxApply(p, n, off, o, id, false);',
};

/** Global-scope GLSL emitted before rtMotion: uniforms + helpers the snippets call. */
export function fxMotionPrelude(motions) {
  const names = new Set(motions.map(m => m.name));
  let s = '';
  if (names.has('beat') || names.has('groove')) s += 'uniform float rtfxBeatU;\nfloat rtfxBeat() { return rtfxBeatU; }\n';
  if (COMPUTE_MOTIONS.some(m => names.has(m))) s += /* glsl */`
uniform sampler2D rtfxPosT, rtfxVelT; uniform float rtfxW, rtfxOn;
vec4 rtfxTex(sampler2D T, float id) { int i = int(id + 0.5), w = int(rtfxW); return texelFetch(T, ivec2(i % w, i / w), 0); }
// Move the instance to its simulated position; optionally turn its +Y axis toward the velocity (boids).
void rtfxApply(inout vec3 p, inout vec3 n, inout vec3 off, vec3 o, float id, bool face) {
  if (rtfxOn < 0.5) return;
  off += rtfxTex(rtfxPosT, id).xyz - o;
  vec3 v = rtfxTex(rtfxVelT, id).xyz;
  if (!face || dot(v, v) < 1e-8) return;
  vec3 y = normalize(v), ref = abs(y.y) > 0.99 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 x = normalize(cross(ref, y)), z = cross(x, y);
  mat3 F = mat3(x, y, z);
  mat3 R = mat3(instanceMatrix); float k = max(dot(R[0], R[0]), 1e-8); // undo the layout's rotation, keep its scale
  p = transpose(R) * (F * p) / sqrt(k); n = transpose(R) * (F * n) / sqrt(k);
}
`;
  return s;
}

/* ------------------------------------------------------------ GPU compute (GPUComputationRenderer fragment shaders)
   Each sim has two variables: texturePosition (xyz) and textureVelocity (xyz; for cloth: the previous position, Verlet).
   GPUComputationRenderer prepends `uniform sampler2D texturePosition, textureVelocity;` and `#define resolution`. */
const SIM_COMMON = /* glsl */`
uniform float dt, time, radius, count, mouseR, speed, pinRow;
uniform vec3 center, mouse;
uniform sampler2D origin;
float h1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
float selfIndex() { return floor(gl_FragCoord.y) * resolution.x + floor(gl_FragCoord.x); }
vec2 uvOf(float j) { return (vec2(mod(j, resolution.x), floor(j / resolution.x)) + 0.5) / resolution.xy; }
`;

/** Boids: cohesion, alignment, separation over all agents (<= 512) or 48 random ones per step (more). */
export function boidsVelocityShader(full) {
  return SIM_COMMON + /* glsl */`
void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  float me = selfIndex();
  vec3 p = texture2D(texturePosition, uv).xyz, v = texture2D(textureVelocity, uv).xyz;
  if (me >= count) { gl_FragColor = vec4(0.0); return; }
  float R = radius * 0.16, maxV = radius * 0.45 * speed, minV = maxV * 0.35;
  vec3 coh = vec3(0.0), ali = vec3(0.0), sep = vec3(0.0); float nc = 0.0;
  for (int k = 0; k < ${full ? 'int(resolution.x * resolution.y)' : '48'}; k++) {
    float j = ${full ? 'float(k)' : 'floor(h1(me * 0.618 + float(k) * 7.31 + floor(time * 4.0) * 1.37) * count)'};
    if (j >= count || j == me) continue;
    vec2 ju = uvOf(j);
    vec3 q = texture2D(texturePosition, ju).xyz; vec3 d = q - p; float L = length(d);
    if (L < R) { coh += q; ali += texture2D(textureVelocity, ju).xyz; nc += 1.0; }
    if (L < R * 0.45 && L > 1e-4) sep -= d / (L * L);
  }
  vec3 acc = vec3(0.0);
  if (nc > 0.0) { acc += (coh / nc - p) * 1.2; acc += (ali / nc - v) * 1.6; }
  acc += sep * R * 1.5;
  vec3 c = p - center; float L = length(c);
  acc -= c / max(L, 1e-3) * max(0.0, L - radius * 0.75) * 3.0;                     // stay near the scene
  acc += vec3(sin(time * 0.3 + me), cos(time * 0.23 + me * 1.3), sin(time * 0.17 + me * 0.7)) * radius * 0.05;
  vec3 m = p - mouse; float ml = length(m);                                        // flee the pointer
  if (ml < mouseR * 1.5) acc += m / max(ml, 1e-3) * (mouseR * 1.5 - ml) * 12.0;
  v += acc * dt * speed;
  float s = length(v); if (s > maxV) v *= maxV / s; if (s < minV && s > 1e-5) v *= minV / s;
  gl_FragColor = vec4(v, 1.0);
}`;
}

export const EULER_POSITION = SIM_COMMON + /* glsl */`
void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec4 P = texture2D(texturePosition, uv);
  gl_FragColor = vec4(P.xyz + texture2D(textureVelocity, uv).xyz * dt, P.w);
}`;

/** n-body-lite: a softened central mass + 16 sampled agents (scaled up to stand in for the rest). */
export const GRAVITY_VELOCITY = SIM_COMMON + /* glsl */`
void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  float me = selfIndex();
  vec3 p = texture2D(texturePosition, uv).xyz, v = texture2D(textureVelocity, uv).xyz;
  float GM = pow(6.2831853 / 14.0, 2.0) * pow(radius * 0.6, 3.0) * speed * speed, eps = radius * 0.08;
  vec3 d = center - p; float r2 = dot(d, d) + eps * eps;
  vec3 acc = d * GM / (r2 * sqrt(r2));
  for (int k = 0; k < 16; k++) {
    float j = floor(h1(me * 0.31 + float(k) * 3.7 + floor(time * 2.0)) * count);
    if (j == me) continue;
    vec3 e = texture2D(texturePosition, uvOf(j)).xyz - p; float s2 = dot(e, e) + eps * eps;
    acc += e * (GM * 0.25 / 16.0) / (s2 * sqrt(s2));
  }
  vec3 m = mouse - p; float ml = length(m);                                        // the pointer is a small black hole
  if (ml < mouseR * 2.0) acc += m / max(ml * ml * ml, 1e-2) * GM * 0.05;
  gl_FragColor = vec4(v + acc * dt, 1.0);
}`;

/** Cloth = Verlet + one Jacobi pass over 8 spring constraints per step. textureVelocity holds the previous position. */
export const CLOTH_POSITION = SIM_COMMON + /* glsl */`
vec3 corr(vec3 p, vec2 cell, vec2 o, vec3 p0) {
  vec2 c = cell + o;
  if (c.x < 0.0 || c.y < 0.0 || c.x >= resolution.x || c.y >= resolution.y) return vec3(0.0);
  float j = c.y * resolution.x + c.x; if (j >= count) return vec3(0.0);
  vec2 ju = (c + 0.5) / resolution.xy;
  vec3 q = texture2D(texturePosition, ju).xyz;
  float rest = length(texture2D(origin, ju).xyz - p0);
  vec3 d = q - p; float L = length(d);
  return L > 1e-5 ? d * (1.0 - rest / L) * 0.5 : vec3(0.0);
}
void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy, cell = floor(gl_FragCoord.xy);
  vec3 p0 = texture2D(origin, uv).xyz;
  if (cell.y == pinRow || selfIndex() >= count) { gl_FragColor = vec4(p0, 1.0); return; }
  vec3 p = texture2D(texturePosition, uv).xyz, prev = texture2D(textureVelocity, uv).xyz;
  vec3 c = corr(p, cell, vec2(1, 0), p0) + corr(p, cell, vec2(-1, 0), p0) + corr(p, cell, vec2(0, 1), p0) + corr(p, cell, vec2(0, -1), p0);
  vec3 s = corr(p, cell, vec2(1, 1), p0) + corr(p, cell, vec2(-1, -1), p0) + corr(p, cell, vec2(1, -1), p0) + corr(p, cell, vec2(-1, 1), p0);
  float g = 9.8 * radius * 0.04 * speed;
  float gust = 0.55 + 0.45 * sin(time * 0.9 + p0.x * 0.15) * sin(time * 0.37 + p0.y * 0.1);   // wind, gusting
  vec3 wind = vec3(0.25, 0.0, 1.0) * g * 0.9 * gust * (0.8 + 0.4 * h1(selfIndex() + floor(time * 6.0)));
  vec3 np = p + (p - prev) * 0.9985 + (vec3(0.0, -g, 0.0) + wind) * dt * dt;
  np += c * 0.45 + s * 0.2;
  vec3 m = np - mouse; float ml = length(m);                                       // poke it
  if (ml < mouseR) np += m / max(ml, 1e-3) * (mouseR - ml) * 0.08;
  gl_FragColor = vec4(np, 1.0);
}`;
export const CLOTH_PREVIOUS = /* glsl */`
void main() { gl_FragColor = texture2D(texturePosition, gl_FragCoord.xy / resolution.xy); }`;

/* ------------------------------------------------------------ post: depth FX (one pass: SSAO + DOF) and tilt-shift */
const FS_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

/** Reads the real depth buffer of the main render (so GPU motions are respected). Defines: SSAO, DOF. */
export const DEPTH_FX = {
  vertexShader: FS_VERT,
  fragmentShader: /* glsl */`
uniform sampler2D tDiffuse, tDepth; uniform vec2 res; uniform float near, far, focus, dofAmount, aoAmount, aoRadius, fovScale;
varying vec2 vUv;
float viewZ(vec2 uv) { float d = texture2D(tDepth, uv).x; return near * far / (far - d * (far - near)); }
const float GA = 2.39996323;
void main() {
  float z = viewZ(vUv);
  bool sky = texture2D(tDepth, vUv).x > 0.99999;
  vec4 col = texture2D(tDiffuse, vUv);
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); // interleaved gradient noise
#ifdef DOF
  {
    float coc = clamp(abs(z - focus) / max(focus, 1e-3) * dofAmount, 0.0, 14.0);
    if (coc > 0.5) {
      vec3 acc = col.rgb; float wsum = 1.0;
      for (int i = 0; i < 32; i++) {
        float r = sqrt((float(i) + 0.5) / 32.0) * coc, a = float(i) * GA + ign * 6.2831853;
        vec2 o = vec2(cos(a), sin(a)) * r / res;
        float sz = viewZ(vUv + o);
        float sc = clamp(abs(sz - focus) / max(focus, 1e-3) * dofAmount, 0.0, 14.0);
        float w = sz < z ? smoothstep(r - 1.0, r + 1.0, sc) : 1.0; // sharp things behind don't bleed forward
        acc += texture2D(tDiffuse, vUv + o).rgb * w; wsum += w;
      }
      col.rgb = acc / wsum;
    }
  }
#endif
#ifdef SSAO
  if (!sky) {
    float rad = aoRadius * fovScale / z * res.y;   // world radius -> pixels
    rad = clamp(rad, 2.0, 80.0);
    float occ = 0.0;
    for (int i = 0; i < 16; i++) {
      float r = (float(i) + 0.5) / 16.0, a = float(i) * GA + ign * 6.2831853;
      vec2 o = vec2(cos(a), sin(a)) * r * rad / res;
      float dz = z - viewZ(vUv + o);                                  // > 0: the sample is in front of us
      occ += smoothstep(0.02 * aoRadius, 0.3 * aoRadius, dz) * (1.0 - smoothstep(aoRadius, aoRadius * 3.0, dz));
    }
    col.rgb *= 1.0 - clamp(occ / 16.0 * aoAmount * 1.4, 0.0, 0.85);
  }
#endif
  gl_FragColor = col;
}`,
};

export const TILT_SHIFT = {
  vertexShader: FS_VERT,
  fragmentShader: /* glsl */`
uniform sampler2D tDiffuse; uniform vec2 res; uniform float amount; varying vec2 vUv;
void main() {
  float band = smoothstep(0.08, 0.45, abs(vUv.y - 0.5)) * amount * 1.6;
  vec4 c = texture2D(tDiffuse, vUv);
  if (band > 0.3) {
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 24; i++) {
      float r = sqrt((float(i) + 0.5) / 24.0) * band, a = float(i) * 2.39996323;
      acc += texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * r / res).rgb;
    }
    c.rgb = acc / 24.0;
  }
  float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
  c.rgb = max(mix(vec3(l), c.rgb, 1.25), 0.0); // toy colors
  gl_FragColor = c;
}`,
};
