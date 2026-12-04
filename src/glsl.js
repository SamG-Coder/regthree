import { FX_LOCAL, FX_WORLD, fxMotionPrelude } from './glsl-fx.js'; // --- fx/compute additions ---
// All GLSL lives here. Every motion runs in the vertex shader: zero CPU cost per instance,
// which is why 200k animated instances is one draw call and ~0ms of JavaScript per frame.

export const COMMON = /* glsl */`
uniform float rtTime;
uniform vec3 rtSunDir, rtSunColor, rtSkyColor, rtGroundColor, rtFogColor;
uniform float rtFogDensity;
uniform vec3 rtMouse, rtClick, rtCenter;
uniform float rtMouseR, rtClickT, rtRadius;

float rtHash1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
float rtHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float rtNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(rtHash(i), rtHash(i + vec3(1,0,0)), f.x), mix(rtHash(i + vec3(0,1,0)), rtHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(rtHash(i + vec3(0,0,1)), rtHash(i + vec3(1,0,1)), f.x), mix(rtHash(i + vec3(0,1,1)), rtHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float rtFbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * rtNoise(p); p *= 2.03; a *= 0.5; } return s; }
mat3 rtRotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rtRotAxis(vec3 ax, float a) {
  ax = normalize(ax); float c = cos(a), s = sin(a), t = 1.0 - c;
  return mat3(t*ax.x*ax.x + c, t*ax.x*ax.y + s*ax.z, t*ax.x*ax.z - s*ax.y,
              t*ax.x*ax.y - s*ax.z, t*ax.y*ax.y + c, t*ax.y*ax.z + s*ax.x,
              t*ax.x*ax.z + s*ax.y, t*ax.y*ax.z - s*ax.x, t*ax.z*ax.z + c);
}
float rtWave(vec2 q) {
  return sin(q.x * 0.35 + rtTime * 1.1) * 0.5 + sin(q.y * 0.27 - rtTime * 0.9) * 0.4
       + sin((q.x + q.y) * 0.6 + rtTime * 1.7) * 0.18 + (rtNoise(vec3(q * 0.4, rtTime * 0.3)) - 0.5) * 0.6;
}
vec3 rtLight(vec3 albedo, vec3 n) {
  float d = max(dot(n, rtSunDir), 0.0);
  vec3 hemi = mix(rtGroundColor, rtSkyColor, n.y * 0.5 + 0.5);
  return albedo * (hemi * 0.55 + rtSunColor * d);
}
vec3 rtApplyFog(vec3 c, vec3 w) {
  float d = length(w - cameraPosition);
  return mix(c, rtFogColor, 1.0 - exp(-pow(rtFogDensity * d, 2.0)));
}
`;

// Local motions deform the mesh before the instance matrix (p, n are in model space).
// World motions move/rotate the whole instance after it (off = offset, orb = angle around the scene center).
const LOCAL = {
  spin: 'p = rtRotY(t*S + id*0.618) * p; n = rtRotY(t*S + id*0.618) * n;',
  tumble: '{ mat3 r = rtRotAxis(vec3(sin(id*1.7), 1.0, cos(id*2.3)), t*S*1.3 + id); p = r*p; n = r*n; }',
  pulse: 'p *= 1.0 + 0.25*sin(t*S*3.0 + id*0.5);',
  jelly: 'p += n * sin(p.y*6.0 + t*S*4.0 + id) * 0.06;',
  twist: '{ mat3 r = rtRotY(p.y * sin(t*S*1.5 + id*0.3) * 2.0); p = r*p; n = r*n; }',
  squash: '{ float q = sin(t*S*6.0 + id); p.y *= 1.0 + 0.3*q; p.xz *= 1.0 - 0.15*q; }',
  blink: 'p *= 0.05 + 0.95*smoothstep(-0.3, 0.3, sin(t*S*2.0 + id*1.3));',
  wobble: '{ mat3 r = rtRotAxis(vec3(0.0, 0.0, 1.0), sin(t*S*4.0 + id)*0.35); p = r*p; n = r*n; }',
  melt: '{ float m = 0.5 + 0.5*sin(t*S*0.7 + id*0.4); float k = clamp(0.5 - p.y, 0.0, 1.0); p.y -= m*(p.y + 0.5)*0.6; p.xz *= 1.0 + m*k*0.8; }',
};
const WORLD = {
  bob: 'off.y += sin(t*S*2.0 + id*0.7 + o.x*0.3) * 0.4;',
  wave: 'off.y += sin(o.x*0.45 + t*S*2.0) * cos(o.z*0.45 + t*S*1.6) * 1.2;',
  orbit: 'orb += t*S*0.3;',
  bounce: 'off.y += abs(sin(t*S*3.0 + id*0.9)) * 2.0;',
  fall: '{ float h = rtRadius*2.0; off.y += h*0.5 - mod(t*S*4.0 + rtHash1(id)*h, h); }',
  rise: '{ float h = rtRadius*2.0; off.y -= h*0.5 - mod(t*S*4.0 + rtHash1(id)*h, h); }',
  explode: '{ float k = fract(t*S*0.25 + rtHash1(id)*0.3); vec3 d = o - rtCenter; off += normalize(d + vec3(1e-4, 2e-4, 3e-4)) * k * rtRadius * 1.2; }',
  swarm: 'off += vec3(sin(t*S*1.3 + id*1.7 + o.y), sin(t*S*1.7 + id*2.3 + o.z), cos(t*S*1.1 + id*1.1 + o.x)) * 1.5;',
  shake: '{ float f = floor(t*S*30.0); off += (vec3(rtHash1(id + f), rtHash1(id*1.3 + f + 7.0), rtHash1(id*1.7 + f + 3.0)) - 0.5) * 0.3; }',
  vortex: 'orb += t*S*1.5 / (0.3 + length(o.xz - rtCenter.xz) / rtRadius);',
  flee: '{ vec3 d = o + off - rtMouse; d.y = 0.0; float L = length(d); off += (L > 1e-3 ? d / L : vec3(0.0)) * max(0.0, rtMouseR - L) * 1.5 * S; }',
  chase: '{ vec3 d = rtMouse - (o + off); float L = length(d); off += d * smoothstep(rtMouseR*3.0, 0.0, L) * 0.8 * min(S, 1.0); }',
  boom: '{ float dt = t - rtClickT; vec3 d = o - rtClick; float L = length(d); float f = exp(-dt*2.0*S) * smoothstep(rtRadius, 0.0, L) * step(0.0, dt); off += (L > 1e-3 ? d / L : vec3(0.0, 1.0, 0.0)) * f * rtRadius * 0.6 + vec3(0.0, f*rtRadius*0.4, 0.0); }',
};

// --- fx/compute additions: audio, morph and GPU-compute motions (src/glsl-fx.js) ---
Object.assign(LOCAL, FX_LOCAL); Object.assign(WORLD, FX_WORLD);

const f = x => { const s = String(+x); return s.includes('.') || s.includes('e') ? s : s + '.0'; };

/** GLSL defining `mat4 rtIM` and `void rtMotion(inout vec3 p, inout vec3 n)` for a list of motions. */
export function motionGLSL(motions) {
  const local = [], world = [];
  for (const m of motions) {
    if (LOCAL[m.name]) local.push(LOCAL[m.name].replaceAll('S', `(${f(m.speed)})`));
    else if (WORLD[m.name]) world.push(WORLD[m.name].replaceAll('S', `(${f(m.speed)})`)); // capital S is only ever the speed
  }
  return /* glsl */`
${fxMotionPrelude(motions)}
mat4 rtIM;
void rtMotion(inout vec3 p, inout vec3 n) {
  float id = float(gl_InstanceID);
  vec3 o = instanceMatrix[3].xyz;
  float t = rtTime;
  vec3 off = vec3(0.0); float orb = 0.0;
  ${local.join('\n  ')}
  ${world.join('\n  ')}
  mat4 M = instanceMatrix;
  M[3].xyz += off - rtCenter;
  float c = cos(orb), s = sin(orb);
  rtIM = mat4(c, 0.0, -s, 0.0, 0.0, 1.0, 0.0, 0.0, s, 0.0, c, 0.0, 0.0, 0.0, 0.0, 1.0) * M;
  rtIM[3].xyz += rtCenter;
}
`;
}

/* ------------------------------------------------------------ shader presets (the &name in a class)
   Fragment code sees: n (normal), V (view dir), vW (world pos), vL (local pos), vC (instance color),
   vId, vUv, t. It writes col (and optionally alpha). Vertex code may displace p/n (model space). */
export const PRESETS = {
  toon: { frag: `float d = dot(n, rtSunDir); float k = d > 0.6 ? 1.0 : d > 0.15 ? 0.65 : 0.35;
    float rim = pow(1.0 - max(dot(n, V), 0.0), 3.0); col = vC * k * (rtSunColor + 0.2) + vC * rtSkyColor * 0.1 + rim * 0.3;` },
  plasma: { frag: `float v = sin(vW.x*2.0 + t) + sin(vW.y*2.3 - t*1.3) + sin(length(vW.xz)*3.0 - t*2.0) + sin(dot(vL, vec3(4.0)) + t);
    col = (0.5 + 0.5*cos(v*1.5 + vec3(0.0, 2.1, 4.2))) * mix(vec3(1.0), vC, 0.5) * 1.4;` },
  holo: { additive: true, frag: `float fr = pow(1.0 - abs(dot(n, V)), 2.0); float scan = smoothstep(0.4, 0.5, fract(vW.y*12.0 - t*2.0)) * 0.25;
    col = vC * (fr*1.8 + scan + 0.05);` },
  xray: { additive: true, frag: `float fr = 1.0 - abs(dot(n, V)); col = mix(vec3(0.1, 0.4, 1.0), vC, 0.5) * pow(fr, 1.5) * 1.5;` },
  fire: { additive: true,
    vert: `p.xz *= 1.0 - (p.y + 0.5)*0.5; p += n * rtNoise(p*4.0 - vec3(0.0, rtTime*3.0, 0.0)) * 0.15;`,
    frag: `float fb = rtFbm(vL*3.0 + vec3(0.0, -t*2.0, 0.0) + vId); float h = clamp(vL.y + 0.5, 0.0, 1.0); float k = fb * (1.2 - h);
    col = mix(vec3(1.0, 0.2, 0.0), vec3(1.0, 0.9, 0.3), k) * k * 2.5 * mix(vec3(1.0), vC, 0.3);` },
  lava: { vert: `p += n * (rtNoise(p*3.0 + vec3(0.0, rtTime*0.6, 0.0)) - 0.5) * 0.12;`,
    frag: `float fb = rtFbm(vL*2.5 + vec3(0.0, -t*0.5, t*0.2) + vId);
    vec3 c = mix(vec3(0.05, 0.0, 0.0), vec3(0.9, 0.1, 0.0), smoothstep(0.35, 0.55, fb));
    c = mix(c, vec3(1.0, 0.7, 0.1), smoothstep(0.55, 0.7, fb)); c = mix(c, vec3(1.0, 1.0, 0.6), smoothstep(0.72, 0.8, fb));
    col = c * 2.0 * mix(vec3(1.0), vC, 0.3);` },
  rainbow: { frag: `vec3 h = 0.5 + 0.5*cos(6.2831*(fract(vId*0.0618 + t*0.08 + vW.y*0.03) + vec3(0.0, 0.33, 0.67))); col = rtLight(h, n);` },
  ocean: { facet: true, vert: `p += n * rtWave(p.xz + o.xz);`,
    frag: `vec3 deep = vec3(0.0, 0.08, 0.18) * mix(vec3(1.0), vC, 0.6); vec3 shallow = vec3(0.0, 0.45, 0.55);
    float fr = pow(1.0 - max(dot(n, V), 0.0), 4.0); vec3 R = reflect(-V, n); float spec = pow(max(dot(R, rtSunDir), 0.0), 64.0);
    float crest = smoothstep(0.4, 1.1, vL.y);
    col = mix(deep, shallow, crest*0.7) + rtSkyColor*fr*0.6 + rtSunColor*spec*1.5 + vec3(crest*crest*0.4);` },
  terrain: { facet: true, vert: `p.y += (rtFbm(vec3((p.xz + o.xz)*0.06, 0.0)) - 0.45) * 14.0;`,
    frag: `float h = vL.y; vec3 c = h < -1.5 ? vec3(0.76, 0.70, 0.5) : h < 2.0 ? vec3(0.25, 0.5, 0.2) : h < 4.5 ? vec3(0.42, 0.38, 0.33) : vec3(0.95);
    col = rtLight(c * mix(vec3(1.0), vC, 0.5), n);` },
  glitch: { vert: `float g = step(0.92, rtHash1(floor(rtTime*8.0) + floor(p.y*6.0) + float(gl_InstanceID))); p.x += g * (rtHash1(floor(rtTime*20.0) + float(gl_InstanceID)) - 0.5) * 0.6;`,
    frag: `vec3 c = rtLight(vC, n); col = c; if (rtHash1(floor(vW.y*15.0) + floor(t*12.0)) > 0.9) col = vec3(c.g, c.b, c.r) * 1.8;
    col += step(0.5, fract(vW.y*20.0 + t*3.0)) * 0.05;` },
  matrix: { frag: `vec2 g = floor(vUv * vec2(12.0, 24.0)); float sp = rtHash1(g.x + vId) * 3.0 + 1.0;
    float y = fract(g.y/24.0 + t*sp*0.2 + rtHash1(g.x*7.0)); float on = step(0.5, rtHash1(g.x*13.0 + g.y*7.0 + floor(t*8.0)));
    col = vec3(0.1, 1.0, 0.35) * pow(y, 4.0) * (0.4 + 0.6*on) * 1.6 + vec3(0.0, 0.05, 0.0);` },
  zebra: { frag: `float st = step(0.5, fract((vL.y + vL.x*0.3) * 6.0)); col = rtLight(mix(vec3(0.05), vC, st), n);` },
  chrome: { frag: `vec3 R = reflect(-V, n); float h = R.y*0.5 + 0.5;
    vec3 env = mix(rtGroundColor*0.3, rtSkyColor*1.2 + 0.2, smoothstep(0.45, 0.55, h)) + pow(max(dot(R, rtSunDir), 0.0), 80.0) * rtSunColor * 3.0;
    col = env * mix(vec3(1.0), vC, 0.4);` },
  sparkle: { frag: `vec3 c = rtLight(vC*0.6, n); float s = rtHash(floor(vL*14.0) + vId);
    col = c + vec3(pow(max(0.0, sin(t*4.0 + s*40.0)), 40.0) * step(0.85, s) * 4.0);` },
  normals: { frag: `col = n*0.5 + 0.5;` },
  cursed: { vert: `p += n * (rtHash1(float(gl_InstanceID) + floor(rtTime*10.0) + p.x*3.0) - 0.5) * 0.15;`,
    frag: `float fl = step(0.5, fract(t*2.0 + vId*0.13)); vec3 c = rtLight(vC, n); col = mix(c, 1.0 - c, fl); col *= 0.6 + 0.4*sin(vW.y*40.0 + t*20.0);` },
};

export function presetShaders(name, motions) {
  const P = PRESETS[name];
  const vertexShader = /* glsl */`
${COMMON}
${motionGLSL(motions)}
varying vec3 vW, vN, vC, vL; varying vec2 vUv; varying float vId;
void main() {
  vec3 p = position, n = normal;
  rtMotion(p, n);
  vec3 o = rtIM[3].xyz;
  ${P.vert ?? ''}
  vec4 w = modelMatrix * rtIM * vec4(p, 1.0);
  vW = w.xyz; vL = p; vN = normalize(mat3(modelMatrix) * mat3(rtIM) * n); vUv = uv; vId = float(gl_InstanceID);
#ifdef USE_INSTANCING_COLOR
  vC = instanceColor;
#else
  vC = vec3(1.0);
#endif
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
  const fragmentShader = /* glsl */`
${COMMON}
varying vec3 vW, vN, vC, vL; varying vec2 vUv; varying float vId;
void main() {
  vec3 n = normalize(vN);
  ${P.facet ? 'n = normalize(cross(dFdx(vW), dFdy(vW)));' : 'if (!gl_FrontFacing) n = -n;'}
  vec3 V = normalize(cameraPosition - vW);
  float t = rtTime;
  vec3 col = vec3(1.0); float alpha = 1.0;
  ${P.frag}
  ${P.additive ? '' : 'col = rtApplyFog(col, vW);'}
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
  return { vertexShader, fragmentShader, additive: !!P.additive };
}

/* ------------------------------------------------------------ sprites: \. particles and \u{...} emoji */
export function spriteShaders(kind, motions) {
  const vertexShader = /* glsl */`
${COMMON}
${motionGLSL(motions)}
varying vec2 vUv; varying vec3 vC, vW;
void main() {
  vec3 p = position, n = vec3(0.0, 0.0, 1.0);
  rtMotion(p, n);
  vec4 c = modelMatrix * rtIM * vec4(0.0, 0.0, 0.0, 1.0);
  float sc = length(rtIM[0].xyz);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 w = c.xyz + (right * p.x + up * p.y) * sc;
  vW = w; vUv = uv;
#ifdef USE_INSTANCING_COLOR
  vC = instanceColor;
#else
  vC = vec3(1.0);
#endif
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
  const body = kind === 'dot'
    ? `float d = length(vUv - 0.5) * 2.0; float a = smoothstep(1.0, 0.0, d); a *= a; gl_FragColor = vec4(vC * a * 2.0, 1.0);`
    : `vec4 tex = texture2D(map, vUv); if (tex.a < 0.5) discard; gl_FragColor = vec4(tex.rgb * vC, 1.0);`;
  const fragmentShader = /* glsl */`
${COMMON}
uniform sampler2D map;
varying vec2 vUv; varying vec3 vC, vW;
void main() {
  ${body}
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
  return { vertexShader, fragmentShader };
}

/* ------------------------------------------------------------ sky dome */
export const SKY = {
  vertexShader: `varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
  fragmentShader: `uniform vec3 top, horizon, bottom, sunDir, sunColor; varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir); float h = d.y;
  vec3 c = h > 0.0 ? mix(horizon, top, pow(h, 0.6)) : mix(horizon, bottom, pow(-h, 0.4));
  float sd = max(dot(d, sunDir), 0.0);
  c += sunColor * (pow(sd, 800.0) * 4.0 + pow(sd, 12.0) * 0.25);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
};

/* ------------------------------------------------------------ post FX (flags v k p t c o) */
export const POST = {
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
uniform sampler2D tDiffuse; uniform float time; uniform vec2 res; varying vec2 vUv;
vec3 hueRot(vec3 c, float a) { const vec3 k = vec3(0.57735); float ca = cos(a); return c*ca + cross(k, c)*sin(a) + k*dot(k, c)*(1.0 - ca); }
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
void main() {
  vec2 uv = vUv;
#ifdef KALEIDO
  { vec2 q = uv - 0.5; float asp = res.x / res.y; q.x *= asp; float r = length(q), a = atan(q.y, q.x), seg = 6.2831853 / 6.0;
    a = mod(a + time*0.1, seg); a = abs(a - seg*0.5); q = vec2(cos(a), sin(a)) * r; q.x /= asp; uv = q + 0.5; }
#endif
#ifdef TRIP
  uv += vec2(sin(uv.y*10.0 + time*2.0), cos(uv.x*10.0 + time*1.7)) * 0.006;
#endif
#ifdef PIXEL
  { vec2 px = vec2(4.0) / res; uv = (floor(uv / px) + 0.5) * px; }
#endif
#ifdef CRT
  { vec2 cc = uv - 0.5; uv = 0.5 + cc * (1.0 + dot(cc, cc) * 0.25); }
#endif
  vec4 col = texture2D(tDiffuse, uv);
#ifdef VAPOR
  col.r = texture2D(tDiffuse, uv + vec2(0.004, 0.0)).r; col.b = texture2D(tDiffuse, uv - vec2(0.004, 0.0)).b;
  col.rgb = mix(col.rgb, col.rgb * vec3(1.1, 0.75, 1.25) + vec3(0.06, 0.0, 0.08), 0.7);
  col.rgb *= 0.92 + 0.08 * sin(uv.y * res.y * 1.5);
#endif
#ifdef OUTLINE
  { vec2 e = 1.0 / res; float l0 = lum(col.rgb);
    float edge = smoothstep(0.05, 0.2, abs(l0 - lum(texture2D(tDiffuse, uv + vec2(e.x, 0.0)).rgb)) + abs(l0 - lum(texture2D(tDiffuse, uv + vec2(0.0, e.y)).rgb)));
    col.rgb = mix(col.rgb, vec3(0.0), edge); }
#endif
#ifdef TRIP
  col.rgb = max(hueRot(col.rgb, time * 0.8), 0.0);
#endif
#ifdef PIXEL
  { const float B[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
    ivec2 ip = ivec2(mod(floor(vUv * res / 4.0), 4.0)); float b = B[ip.x + ip.y * 4] / 16.0 - 0.5;
    col.rgb = floor(pow(col.rgb, vec3(1.0/2.2)) * 4.0 + b + 0.5) / 4.0; col.rgb = pow(max(col.rgb, 0.0), vec3(2.2)); }
#endif
#ifdef CRT
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) col.rgb = vec3(0.0);
  col.rgb *= 0.85 + 0.15 * sin(vUv.y * res.y * 3.14159);
  col.rgb *= 1.0 - dot(vUv - 0.5, vUv - 0.5) * 1.2;
#endif
  gl_FragColor = col;
}`,
};
