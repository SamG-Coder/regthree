// GLSL for the materials/textures area: texture-atlas sampling, motion injection into ANY three.js material,
// and the extra &shader presets. Same contract as PRESETS in glsl.js:
//   fragment sees n (normal), V (view dir), vW (world pos), vL (local pos), vC (instance color × texture),
//   vId, vUv, t; writes col (and optionally alpha). Vertex code may displace p/n (model space), o = instance origin.
import { COMMON, motionGLSL, PRESETS } from './glsl.js';

/* ------------------------------------------------------------ texture atlas
   Every textured draw samples ONE atlas (G×G tiles). Per instance, attribute rtTex = (tile, repeatU, repeatV, seed).
   fract() makes repeat work inside a tile; textureGrad() with the *unwrapped* derivatives keeps mip selection
   continuous across the fract seam (otherwise every tile edge gets a 1-px line of the smallest mip). */
export const ATLAS_VERT = /* glsl */`
attribute vec4 rtTex;
varying vec4 vRtTex;
`;
export const ATLAS_FRAG = /* glsl */`
uniform vec2 rtAtlasGrid; // (tiles per side, padding as a fraction of a tile)
varying vec4 vRtTex;
vec4 rtAtlas(sampler2D s, vec2 uv) {
  float G = rtAtlasGrid.x, pad = rtAtlasGrid.y;
  float tile = mod(floor(vRtTex.x + 0.5), G * G);
  vec2 u = uv * vRtTex.yz + vec2(fract(vRtTex.w * 7.31), fract(vRtTex.w * 3.17));
  vec2 cell = vec2(mod(tile, G), floor(tile / G));
  float span = (1.0 - 2.0 * pad) / G;
  vec2 a = (cell + pad) / G + fract(u) * span;
  return textureGrad(s, a, dFdx(u) * span, dFdy(u) * span);
}
`;

/* ------------------------------------------------------------ motion surgery for ANY built-in material
   The trick (same as runtime.js, but chunk-agnostic so it also works for Basic/Lambert/Phong/Toon/Matcap/Normal,
   whose vertex shaders differ): run rtMotion first thing in main(), then #define instanceMatrix rtIM so every later
   chunk (defaultnormal, project_vertex, worldpos) uses the animated matrix. rtMotion itself was compiled before the
   #define, so it still reads the real attribute. Declarations go right before main(), never after
   #include <common>: some materials (MeshNormalMaterial's fragment shader) do not include it at all. */
export function injectVertex(src, motions, textured) {
  return src
    .replace('void main() {', `${COMMON}\n${motionGLSL(motions)}\n${textured ? ATLAS_VERT : ''}\nvoid main() {\n  vec3 rtP = position, rtN = normal;\n  rtMotion(rtP, rtN);\n${textured ? '  vRtTex = rtTex;\n' : ''}#define instanceMatrix rtIM\n`)
    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  objectNormal = rtN;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed = rtP;');
}

/** Fragment surgery: route map / normalMap / roughnessMap lookups through the atlas, add glow. */
export function injectFragment(src, chunks, { textured, glow }) {
  let out = src;
  if (textured) {
    out = out.replace('void main() {', `${ATLAS_FRAG}\nvoid main() {`);
    const swap = (name, from, to) => {
      const inc = `#include <${name}>`;
      if (!out.includes(inc)) return;
      out = out.replace(inc, chunks[name].replaceAll(from, to));
    };
    swap('map_fragment', 'texture2D( map, vMapUv )', 'rtAtlas( map, vMapUv )');
    swap('normal_fragment_maps', 'texture2D( normalMap, vNormalMapUv )', 'rtAtlas( normalMap, vNormalMapUv )');
    swap('roughnessmap_fragment', 'texture2D( roughnessMap, vRoughnessMapUv )', 'rtAtlas( roughnessMap, vRoughnessMapUv )');
  }
  if (glow) out = out.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * 1.1;');
  return out;
}

/* ------------------------------------------------------------ extra presets */
export const MATERIAL_PRESETS = {
  // internal: [:depth:] — linear depth around the scene, white = near. Uses the camera, so it follows OrbitControls.
  depth: { frag: `vec3 fw = normalize(rtCenter - cameraPosition); float cd = length(rtCenter - cameraPosition);
    float d = dot(vW - cameraPosition, fw); float k = 1.0 - smoothstep(cd - rtRadius, cd + rtRadius, d); col = vec3(k * k);` },

  dissolve: { double: true, frag: `float nz = rtFbm(vL * 4.0 + vId * 1.37); float th = 0.5 + 0.45 * sin(t * 0.8 + vId * 0.37);
    if (nz < th) discard; float e = 1.0 - smoothstep(0.0, 0.06, nz - th);
    col = rtLight(vC, n) + vec3(1.0, 0.45, 0.1) * e * 3.0;` },

  voronoi: { frag: `vec3 q = vL * 3.0 + vId * 3.7; vec3 qi = floor(q), qf = fract(q); float f1 = 9.0, f2 = 9.0; vec3 cid = vec3(0.0);
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
      vec3 g = vec3(float(x), float(y), float(z)); vec3 h = vec3(rtHash(qi + g), rtHash(qi + g + 17.0), rtHash(qi + g + 31.0));
      vec3 r = g + 0.5 + 0.4 * sin(t * 0.7 + 6.2831 * h) - qf; float d = dot(r, r);
      if (d < f1) { f2 = f1; f1 = d; cid = qi + g; } else if (d < f2) f2 = d; }
    float edge = smoothstep(0.0, 0.08, sqrt(f2) - sqrt(f1));
    vec3 cell = mix(vC, 0.5 + 0.5 * cos(6.2831 * (rtHash(cid) + vec3(0.0, 0.33, 0.67))), 0.45);
    col = rtLight(cell, n) * edge + (1.0 - edge) * vC * 1.6;` },

  rim: { frag: `float fr = pow(1.0 - max(dot(n, V), 0.0), 3.0); col = rtLight(vC * 0.35, n) + vC * fr * 2.8;` },

  hologram: { additive: true,
    vert: `float sl = floor((p.y + o.y) * 10.0); float g = step(0.93, rtHash1(sl + floor(rtTime * 12.0))); p.x += g * (rtHash1(sl * 3.1 + rtTime) - 0.5) * 0.5;`,
    frag: `float fr = pow(1.0 - abs(dot(n, V)), 1.6); float band = 0.5 + 0.5 * sin(vW.y * 60.0 - t * 8.0);
    float flick = 0.75 + 0.25 * step(0.2, rtHash1(floor(t * 15.0) + vId));
    vec3 c = vec3(vC.r, vC.g * 0.9, vC.b) + vec3(0.0, 0.25, 0.35);
    col = c * (fr * 1.7 + band * 0.18 + 0.06) * flick; col.r += step(0.97, fract(vW.y * 3.0 - t)) * 0.6;` },

  mercury: { vert: `p += n * (rtNoise(p * 2.5 + vec3(rtTime * 0.7, rtTime * 0.4, float(gl_InstanceID))) - 0.5) * 0.22;`,
    frag: `vec3 R = reflect(-V, n); float h = R.y * 0.5 + 0.5; float rip = sin(R.x * 18.0 + t * 2.0) * sin(R.z * 15.0 - t * 1.6) * 0.04;
    vec3 env = mix(rtGroundColor * 0.15, rtSkyColor + 0.35, smoothstep(0.38, 0.62, h + rip));
    env += pow(max(dot(R, rtSunDir), 0.0), 120.0) * rtSunColor * 6.0 + pow(1.0 - max(dot(n, V), 0.0), 4.0) * 0.4;
    col = env * mix(vec3(0.85, 0.88, 0.95), vC, 0.25);` },

  cosmos: { frag: `vec3 R = refract(-V, n, 0.8); vec3 sd = R * 120.0 + vId * 13.0; float st = step(0.985, rtHash(floor(sd))) * (0.6 + 0.4 * sin(t * 3.0 + rtHash(floor(sd)) * 40.0));
    float neb = rtFbm(R * 3.0 + vec3(t * 0.03, 0.0, vId)); vec3 nc = mix(vec3(0.05, 0.0, 0.15), mix(vC, vec3(0.9, 0.3, 0.9), 0.4), smoothstep(0.35, 0.8, neb));
    float fr = pow(1.0 - max(dot(n, V), 0.0), 3.0); col = nc * 1.4 + vec3(st * 2.0) + vC * fr * 0.8;` },

  haze: { vert: `p += n * sin(p.y * 12.0 - rtTime * 6.0 + float(gl_InstanceID)) * 0.015;`,
    frag: `vec3 w = vec3(rtNoise(vW * 3.0 + vec3(0.0, -t * 2.5, 0.0)), rtNoise(vW * 3.0 + vec3(7.0, -t * 2.5, 0.0)), 0.0) - 0.5;
    vec3 nn = normalize(n + w * 0.9); float sh = 0.5 + 0.5 * sin(vW.y * 9.0 - t * 5.0 + w.x * 6.0);
    col = rtLight(vC, nn) + vec3(1.0, 0.5, 0.15) * sh * 0.25 * pow(1.0 - max(dot(nn, V), 0.0), 2.0) + vec3(0.06, 0.02, 0.0);` },

  ink: { frag: `float d = dot(n, rtSunDir); float k = d > 0.5 ? 1.0 : d > 0.0 ? 0.6 : 0.3;
    float hatch = step(0.5, fract((gl_FragCoord.x + gl_FragCoord.y) * 0.18)); if (k < 0.5) k *= mix(1.0, 0.45, hatch);
    float sil = smoothstep(0.22, 0.32, abs(dot(n, V))); col = vC * k * 1.1 * sil;` },

  scanline: { frag: `vec2 g = vUv * vec2(48.0, 32.0); vec3 mask = vec3(step(0.66, fract(g.x)) , step(0.33, fract(g.x)) * step(fract(g.x), 0.66), step(fract(g.x), 0.33));
    float img = sin(vUv.x * 9.0 + t * 1.3) + sin(vUv.y * 11.0 - t * 1.7 + vId) + sin(length(vUv - 0.5) * 20.0 - t * 3.0);
    vec3 pic = (0.5 + 0.5 * cos(img + vec3(0.0, 2.0, 4.0))) * mix(vec3(1.0), vC, 0.5);
    float line = 0.6 + 0.4 * sin(g.y * 6.2831); float roll = 0.85 + 0.15 * smoothstep(0.0, 0.05, abs(fract(vUv.y - t * 0.2) - 0.5));
    float vig = 1.0 - dot(vUv - 0.5, vUv - 0.5) * 1.6;
    col = pic * (mask * 0.6 + 0.55) * line * roll * vig * 1.6 + rtLight(vec3(0.02), n);` },

  disco: { frag: `vec3 R = reflect(-V, normalize(n + (rtHash(floor(vL * 10.0)) - 0.5) * 0.3)); float h = rtHash(floor(vL * 10.0) + vId);
    float flash = pow(max(0.0, sin(t * 5.0 + h * 50.0)), 20.0); vec3 hue = 0.5 + 0.5 * cos(6.2831 * (h + t * 0.2 + vec3(0.0, 0.33, 0.67)));
    float tilegap = step(0.08, fract(vL.x * 10.0)) * step(0.08, fract(vL.y * 10.0)) * step(0.08, fract(vL.z * 10.0));
    vec3 env = mix(rtGroundColor * 0.2, rtSkyColor, R.y * 0.5 + 0.5) * 0.7 + pow(max(dot(R, rtSunDir), 0.0), 60.0) * rtSunColor * 4.0;
    col = (env * mix(vec3(0.9), vC, 0.3) + hue * flash * 3.0) * mix(0.15, 1.0, tilegap);` },
};

/** ShaderMaterial source for a preset (ours or glsl.js's), optionally sampling the texture atlas into vC. */
export function materialPresetShaders(name, motions, textured) {
  const P = MATERIAL_PRESETS[name] ?? PRESETS[name];
  const vertexShader = /* glsl */`
${COMMON}
${motionGLSL(motions)}
${textured ? ATLAS_VERT : ''}
varying vec3 vW, vN, vCi, vL; varying vec2 vUv; varying float vId;
void main() {
  vec3 p = position, n = normal;
  rtMotion(p, n);
  vec3 o = rtIM[3].xyz;
  ${P.vert ?? ''}
  vec4 w = modelMatrix * rtIM * vec4(p, 1.0);
  vW = w.xyz; vL = p; vN = normalize(mat3(modelMatrix) * mat3(rtIM) * n); vUv = uv; vId = float(gl_InstanceID);
  ${textured ? 'vRtTex = rtTex;' : ''}
#ifdef USE_INSTANCING_COLOR
  vCi = instanceColor;
#else
  vCi = vec3(1.0);
#endif
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
  const fragmentShader = /* glsl */`
${COMMON}
${textured ? ATLAS_FRAG + '\nuniform sampler2D rtMap;' : ''}
varying vec3 vW, vN, vCi, vL; varying vec2 vUv; varying float vId;
void main() {
  vec3 n = normalize(vN);
  ${P.facet ? 'n = normalize(cross(dFdx(vW), dFdy(vW)));' : 'if (!gl_FrontFacing) n = -n;'}
  vec3 V = normalize(cameraPosition - vW);
  float t = rtTime;
  vec3 vC = vCi${textured ? ' * rtAtlas(rtMap, vUv).rgb' : ''};
  vec3 col = vec3(1.0); float alpha = 1.0;
  ${P.frag}
  ${P.additive ? '' : 'col = rtApplyFog(col, vW);'}
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
  return { vertexShader, fragmentShader, additive: !!P.additive, double: !!P.double };
}
