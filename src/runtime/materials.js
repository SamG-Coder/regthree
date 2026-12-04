// Materials/textures half of the runtime: every three.js material model, procedural textures + atlases,
// procedural matcaps and toon ramps, and the extra &shader presets. runtime.js calls three hooks:
//   materialFor(rt, d, shared)  -> a Material, or null to fall back to the core material()
//   geometryFor(base, d)        -> base, or a thin wrapper carrying the per-instance rtTex attribute
//   release(object)             -> frees what geometryFor allocated
// No network: every texture is painted on a canvas at runtime.
import * as THREE from 'three';
import { MATERIAL_SHADERS } from '../parse.js';
import { MATCAPS, PHYSICAL } from '../compile-materials.js';
import { injectVertex, injectFragment, materialPresetShaders } from '../glsl-materials.js';

export const TILE = 256;          // px per atlas tile
const PAD = 4 / TILE;             // gutter so bilinear/mip taps stay inside the tile

/* ------------------------------------------------------------ tileable noise (seeded, periodic) */
function mulberry(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash2 = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const smooth = f => f * f * (3 - 2 * f);
/** value noise with period P lattice cells, x,y in [0,1) */
function pnoise(x, y, P, s = 0) {
  const fx = x * P, fy = y * P, ix = Math.floor(fx), iy = Math.floor(fy), tx = smooth(fx - ix), ty = smooth(fy - iy);
  const m = v => ((v % P) + P) % P;
  const a = hash2(m(ix), m(iy), s), b = hash2(m(ix + 1), m(iy), s), c = hash2(m(ix), m(iy + 1), s), d = hash2(m(ix + 1), m(iy + 1), s);
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}
function fbm(x, y, P = 4, oct = 5, s = 0) { let v = 0, a = 0.5, n = 0; for (let i = 0; i < oct; i++) { v += a * pnoise(x, y, P << i, s + i); n += a; a *= 0.5; } return v / n; }
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/* ------------------------------------------------------------ painters
   Each painter fills a TILE×TILE tile: returns per pixel [r,g,b] (0..255), height h (0..1) and roughness r (0..1).
   Per-pixel painters get (u, v) in [0,1) with v going DOWN the canvas. Canvas painters draw with 2D context. */
const PIX = {
  checker: (u, v) => { const k = (Math.floor(u * 8) + Math.floor(v * 8)) & 1; return [k ? [245, 245, 245] : [40, 40, 48], k ? 1 : 0.2, k ? 0.6 : 0.25]; },
  stripes: (u, v) => { const s = (u + v) * 6 % 1; const k = s < 0.5; const e = Math.min(Math.abs(s - 0.25), Math.abs(s - 0.75)); return [k ? [250, 250, 250] : [230, 60, 70], k ? 1 : 0.35 + e, 0.4]; },
  dots: (u, v) => {
    const fx = (u * 6) % 1 - 0.5, fy = (v * 6) % 1 - 0.5, d = Math.hypot(fx, fy);
    const k = d < 0.3 ? 1 : 0; const h = k ? Math.sqrt(Math.max(0, 1 - (d / 0.3) ** 2)) : 0;
    return [k ? [255, 255, 255] : [255, 90, 140], 0.3 + 0.7 * h, k ? 0.2 : 0.6];
  },
  noise: (u, v) => { const n = fbm(u, v, 4, 6, 1); const c = 40 + n * 215; return [[c, c, c], n, 0.3 + n * 0.6]; },
  bricks: (u, v) => {
    const rows = 8, cols = 4, ry = v * rows, row = Math.floor(ry), bx = u * cols + (row & 1) * 0.5;
    const col = Math.floor(bx), fx = bx - col, fy = ry - row;
    const m = Math.min(fx, 1 - fx) * 2.2, my = Math.min(fy, 1 - fy);
    const mortar = Math.min(m / cols * 4, my) < 0.06;
    const tint = hash2(((col % cols) + cols) % cols, row, 7), grain = fbm(u, v, 16, 3, 3);
    if (mortar) return [[200, 196, 186].map(c => c * (0.85 + grain * 0.2)), 0.1, 0.95];
    const base = mix([150, 50, 35], [190, 85, 55], tint).map(c => c * (0.8 + grain * 0.4));
    return [base, 0.75 + grain * 0.25, 0.85];
  },
  wood: (u, v) => {
    const w = fbm(u, v, 4, 4, 5), ring = (v * 10 + w * 3) % 1, k = Math.pow(Math.abs(Math.sin(ring * Math.PI)), 6);
    const fiber = pnoise(u * 1, v, 64, 9) * 0.15;
    return [mix([196, 140, 82], [118, 70, 35], k * 0.85 + fiber), 0.6 - k * 0.4 + fiber, 0.55 + k * 0.3];
  },
  marble: (u, v) => {
    const w = fbm(u, v, 4, 6, 11), s = Math.abs(Math.sin((u + v + w * 2.2) * Math.PI * 3));
    const vein = Math.pow(1 - s, 10), fine = Math.pow(1 - Math.abs(Math.sin((u - v + w * 4) * Math.PI * 7)), 30) * 0.5;
    return [mix([242, 240, 235], [60, 64, 74], Math.min(1, vein + fine)), 1 - vein * 0.4, 0.12 + vein * 0.3];
  },
  camo: (u, v) => {
    const a = fbm(u, v, 3, 4, 21), b = fbm(u, v, 4, 4, 22), c = fbm(u, v, 5, 4, 23);
    const col = c > 0.56 ? [40, 36, 30] : b > 0.52 ? [120, 100, 60] : a > 0.5 ? [80, 100, 50] : [150, 150, 100];
    return [col, (a + b + c) / 3, 0.9];
  },
  tiles: (u, v) => {
    const fx = (u * 4) % 1, fy = (v * 4) % 1, e = Math.min(fx, 1 - fx, fy, 1 - fy);
    const grout = e < 0.04, bevel = Math.min(1, (e - 0.04) / 0.08);
    const t = hash2(Math.floor(u * 4), Math.floor(v * 4), 31);
    return [grout ? [90, 90, 95] : mix([225, 235, 240], [180, 210, 230], t), grout ? 0 : 0.4 + 0.6 * Math.max(0, bevel), grout ? 0.9 : 0.1];
  },
  uvgrid: null,     // canvas painters below
  emoji: null,
  circuit: null,
  scales: (u, v) => { // overlapping fish scales; the lower row is drawn on top
    const N = 6, X = u * N, Y = v * N; let top = -1e9, bh = 0;
    for (let r = Math.floor(Y) - 1; r <= Math.floor(Y) + 1; r++) for (let c = Math.floor(X) - 1; c <= Math.floor(X) + 1; c++) {
      const cx = c + 0.5 + (r & 1) * 0.5, cy = r + 0.5, d = Math.hypot(X - cx, Y - cy);
      if (d < 0.72 && cy > top) { top = cy; bh = 1 - d / 0.72; }
    }
    return [mix([30, 110, 90], [150, 230, 170], bh), bh, 0.3 + (1 - bh) * 0.4];
  },
};
const CANVAS = {
  uvgrid(g, S) {
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      g.fillStyle = `rgb(${Math.round(x / 7 * 255)},${Math.round((7 - y) / 7 * 255)},${(x + y) & 1 ? 200 : 120})`;
      g.fillRect(x * S / 8, y * S / 8, S / 8, S / 8);
      g.fillStyle = '#fff'; g.font = `bold ${S / 22}px monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('ABCDEFGH'[x] + (8 - y), (x + 0.5) * S / 8, (y + 0.5) * S / 8);
    }
    g.strokeStyle = '#000'; g.lineWidth = 2; g.strokeRect(1, 1, S - 2, S - 2);
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(S * 0.06, S * 0.94); g.lineTo(S * 0.2, S * 0.94); g.lineTo(S * 0.06, S * 0.8); g.fill(); // origin marker (uv 0,0)
  },
  emoji(g, S, rnd) {
    g.fillStyle = '#fff6e0'; g.fillRect(0, 0, S, S);
    const E = ['🐸', '🍕', '🦄', '🌈', '🔥', '💀', '👾', '🍩', '🌵', '🧀', '🐙', '✨'];
    g.font = `${S / 5.2}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const cx = (x + 0.5 + (y & 1) * 0.5) * S / 4, cy = (y + 0.5) * S / 4, e = E[Math.floor(rnd() * E.length)];
      for (const dx of [0, -S]) g.fillText(e, cx + dx, cy + S * 0.01); // the shifted row wraps around: tileable
    }
  },
  circuit(g, S, rnd) {
    g.fillStyle = '#0d3b22'; g.fillRect(0, 0, S, S);
    const N = 16, c = S / N; g.lineCap = 'round';
    for (let k = 0; k < 40; k++) {
      let x = Math.floor(rnd() * N), y = Math.floor(rnd() * N);
      g.strokeStyle = rnd() < 0.7 ? '#c9a24a' : '#7fe0a0'; g.lineWidth = c * 0.22; g.beginPath(); g.moveTo((x + 0.5) * c, (y + 0.5) * c);
      for (let s = 0; s < 3 + rnd() * 6; s++) {
        const d = Math.floor(rnd() * 4); x += [1, -1, 0, 0][d]; y += [0, 0, 1, -1][d];
        if (x < 0 || y < 0 || x >= N || y >= N) break;
        g.lineTo((x + 0.5) * c, (y + 0.5) * c);
      }
      g.stroke();
      g.fillStyle = '#e8c766'; g.beginPath(); g.arc((x + 0.5) * c, (y + 0.5) * c, c * 0.3, 0, Math.PI * 2); g.fill();
    }
    for (let k = 0; k < 6; k++) { g.fillStyle = '#111'; const x = Math.floor(rnd() * (N - 3)) * c, y = Math.floor(rnd() * (N - 2)) * c; g.fillRect(x, y, c * 3, c * 2); }
  },
};

/** Paint one texture tile: returns { color: ImageData, height: Float32Array, rough: Float32Array }. */
function paintTile(name, inv) {
  const S = TILE, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const height = new Float32Array(S * S), rough = new Float32Array(S * S);
  let img;
  if (PIX[name]) {
    img = g.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const [c, h, r] = PIX[name](x / S, y / S), i = y * S + x;
      img.data[i * 4] = c[0]; img.data[i * 4 + 1] = c[1]; img.data[i * 4 + 2] = c[2]; img.data[i * 4 + 3] = 255;
      height[i] = h; rough[i] = r;
    }
  } else {
    CANVAS[name](g, S, mulberry([...name].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7)));
    img = g.getImageData(0, 0, S, S);
    for (let i = 0; i < S * S; i++) { const l = (img.data[i * 4] * 0.3 + img.data[i * 4 + 1] * 0.59 + img.data[i * 4 + 2] * 0.11) / 255; height[i] = l; rough[i] = 0.35 + (1 - l) * 0.4; }
  }
  if (inv) for (let i = 0; i < S * S * 4; i += 4) for (let k = 0; k < 3; k++) img.data[i + k] = 255 - img.data[i + k];
  return { color: img, height, rough };
}

/* ------------------------------------------------------------ atlases: color (sRGB) + normal + roughness (linear) */
function buildAtlas(keys) {
  const G = Math.max(1, Math.ceil(Math.sqrt(keys.length))), S = TILE, W = G * S;
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = W; return c; };
  const cC = mk(), cN = mk(), cR = mk();
  const gC = cC.getContext('2d'), gN = cN.getContext('2d'), gR = cR.getContext('2d');
  keys.forEach((key, i) => {
    const inv = key.endsWith('^'), name = inv ? key.slice(0, -1) : key;
    const { color, height, rough } = paintTile(name, inv);
    // flipY: tile i sits at uv cell (i % G, floor(i / G)) counted from the BOTTOM-left, so draw it upside-down-indexed
    const ox = (i % G) * S, oy = (G - 1 - Math.floor(i / G)) * S;
    gC.putImageData(color, ox, oy);
    const nImg = gN.createImageData(S, S), rImg = gR.createImageData(S, S);
    const H = (x, y) => height[((y + S) % S) * S + ((x + S) % S)];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      // Sobel-ish central differences. Canvas y grows DOWN, uv v grows UP: flip dv so the normal map is OpenGL (+Y) style.
      const du = (H(x + 1, y) - H(x - 1, y)) * 4, dv = -(H(x, y + 1) - H(x, y - 1)) * 4;
      const l = Math.hypot(du, dv, 1), j = (y * S + x) * 4;
      nImg.data[j] = (-du / l * 0.5 + 0.5) * 255; nImg.data[j + 1] = (-dv / l * 0.5 + 0.5) * 255; nImg.data[j + 2] = (1 / l * 0.5 + 0.5) * 255; nImg.data[j + 3] = 255;
      const r = rough[y * S + x] * 255; rImg.data[j] = r; rImg.data[j + 1] = r; rImg.data[j + 2] = r; rImg.data[j + 3] = 255;
    }
    gN.putImageData(nImg, ox, oy); gR.putImageData(rImg, ox, oy);
  });
  const tex = (c, srgb) => {
    const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; return t;
  };
  return { G, color: tex(cC, true), normal: tex(cN, false), rough: tex(cR, false), dispose() { this.color.dispose(); this.normal.dispose(); this.rough.dispose(); } };
}

function cached(rt, key, make) { if (!rt.texCache.has(key)) rt.texCache.set(key, make()); return rt.texCache.get(key); }

/* ------------------------------------------------------------ matcaps + toon ramp */
const MATCAP_LOOK = {
  //        base           shadow          rim            spec   specPow  rimPow
  matcap: [[225, 225, 230], [60, 62, 75], [255, 255, 255], 0.9, 40, 3],
  clay: [[220, 160, 130], [90, 45, 35], [255, 210, 190], 0.15, 8, 2.5],
  jade: [[90, 190, 130], [10, 60, 40], [200, 255, 220], 0.7, 60, 1.6],
  pearl: [[240, 225, 235], [140, 150, 190], [180, 230, 255], 1.0, 30, 1.8],
  obsidian: [[30, 30, 40], [3, 3, 6], [120, 110, 160], 1.6, 200, 4],
};
function matcapTexture(name) {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), img = g.createImageData(S, S);
  const [base, shadow, rim, sp, spPow, rimPow] = MATCAP_LOOK[name], L = [-0.45, 0.6, 0.66], Ll = Math.hypot(...L);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const nx = (x + 0.5) / S * 2 - 1, ny = 1 - (y + 0.5) / S * 2, r2 = nx * nx + ny * ny, j = (y * S + x) * 4;
    if (r2 > 1) { img.data.set([...shadow, 255], j); continue; }
    const nz = Math.sqrt(1 - r2), d = Math.max(0, (nx * L[0] + ny * L[1] + nz * L[2]) / Ll);
    const h = Math.max(0, (nx * L[0] + ny * L[1] + (nz + 1) * L[2]) / Math.hypot(L[0], L[1], L[2] + Ll)); // half vector to a +Z viewer
    let col = mix(shadow, base, Math.pow(d, 0.8));
    col = mix(col, rim, Math.pow(1 - nz, rimPow) * 0.8);
    if (name === 'pearl') col = col.map((v, k) => v + 30 * Math.sin(nz * 9 + k * 2.1));
    col = col.map(v => Math.min(255, v + 255 * sp * Math.pow(h, spPow)));
    img.data.set([...col, 255], j);
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function toonRamp() {
  const t = new THREE.DataTexture(new Uint8Array([70, 70, 70, 255, 160, 160, 160, 255, 255, 255, 255, 255]), 3, 1);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t;
}

/* ------------------------------------------------------------ material models */
const PHYS = {
  physical: { roughness: 0.4, metalness: 0.05, clearcoat: 0.3 },
  clearcoat: { roughness: 0.5, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.04 },
  carpaint: { roughness: 0.35, metalness: 0.65, clearcoat: 1, clearcoatRoughness: 0.03 },
  sheen: { roughness: 0.8, metalness: 0, sheen: 1, sheenRoughness: 0.3, sheenColor: new THREE.Color(1, 1, 1) },
  velvet: { roughness: 1, metalness: 0, sheen: 1, sheenRoughness: 0.85, sheenColor: new THREE.Color(1, 0.8, 0.9) },
  iridescent: { roughness: 0.18, metalness: 0.3, iridescence: 1, iridescenceIOR: 1.3, iridescenceThicknessRange: [100, 800] },
  soap: { roughness: 0, metalness: 0, transmission: 1, thickness: 0.02, ior: 1.1, iridescence: 1, iridescenceIOR: 1.33, iridescenceThicknessRange: [150, 600] },
  anisotropic: { roughness: 0.35, metalness: 0.9, anisotropy: 1 },
  brushed: { roughness: 0.45, metalness: 1, anisotropy: 0.8, anisotropyRotation: Math.PI / 2 },
  crystal: { roughness: 0.03, metalness: 0, transmission: 1, thickness: 0.6, ior: 1.5 },
  diamond: { roughness: 0, metalness: 0, transmission: 1, thickness: 1.2, ior: 2.42, dispersion: 5, specularIntensity: 1 },
  gummy: { roughness: 0.25, metalness: 0, transmission: 0.85, thickness: 1.5, ior: 1.35 },
};

function makeModel(rt, model, mat, atlas) {
  const common = { color: 0xffffff, wireframe: mat.wire, transparent: mat.glass, opacity: mat.glass ? 0.35 : 1, depthWrite: !mat.glass };
  const lit = { ...common, flatShading: mat.flat };
  const tex = atlas ? { map: atlas.color } : {};
  const nrm = atlas ? { normalMap: atlas.normal, normalScale: new THREE.Vector2(0.8, 0.8) } : {};
  switch (model) {
    case 'basic': return new THREE.MeshBasicMaterial({ ...common, ...tex });
    case 'lambert': return new THREE.MeshLambertMaterial({ ...lit, ...tex, ...nrm });
    case 'phong': return new THREE.MeshPhongMaterial({ ...lit, ...tex, ...nrm, shininess: mat.metal ? 250 : 80, specular: mat.metal ? 0xffffff : 0x444444 });
    case 'toon': return new THREE.MeshToonMaterial({ ...common, ...tex, ...nrm, gradientMap: cached(rt, 'toon-ramp', toonRamp) });
    case 'normal': return new THREE.MeshNormalMaterial({ wireframe: mat.wire, flatShading: mat.flat, ...nrm });
  }
  if (MATCAPS.has(model)) { // MeshMatcapMaterial has no `wireframe` option, but the renderer honours the property anyway
    const { wireframe, ...rest } = lit;
    const m = new THREE.MeshMatcapMaterial({ ...rest, ...tex, ...nrm, matcap: cached(rt, 'matcap:' + model, () => matcapTexture(model)) });
    m.wireframe = wireframe; return m;
  }
  const rough = atlas ? { roughnessMap: atlas.rough } : {};
  const metal = mat.metal ? { metalness: 1, roughness: 0.18 } : {};
  if (PHYSICAL.has(model)) return new THREE.MeshPhysicalMaterial({ ...lit, ...tex, ...nrm, ...rough, envMapIntensity: 1, ...PHYS[model], ...metal });
  // 'standard', or no model but textured
  return new THREE.MeshStandardMaterial({ ...lit, ...tex, ...nrm, ...rough, roughness: 0.55, metalness: 0.05, envMapIntensity: mat.metal ? 1.2 : 0.6, ...metal });
}

/** Hook: build the material for a draw, or return null to let runtime.js handle it. */
export function materialFor(rt, d, shared) {
  if (d.geom === 'dot' || d.geom.startsWith('emoji:')) return null;
  const textured = !!d.atlas;
  const ownShader = MATERIAL_SHADERS.includes(d.mat.shader) || (!d.mat.shader && d.mat.model === 'depth');
  if (!d.mat.model && !textured && !ownShader) return null;
  const atlas = textured ? cached(rt, 'atlas:' + d.atlas.join(','), () => buildAtlas(d.atlas)) : null;
  const atlasU = atlas ? { rtAtlasGrid: { value: new THREE.Vector2(atlas.G, PAD) } } : {};

  const shaderName = d.mat.shader ?? (d.mat.model === 'depth' ? 'depth' : null);
  if (shaderName) {
    const sh = materialPresetShaders(shaderName, d.motions, textured);
    return new THREE.ShaderMaterial({ vertexShader: sh.vertexShader, fragmentShader: sh.fragmentShader,
      uniforms: { ...shared, ...atlasU, ...(atlas ? { rtMap: { value: atlas.color } } : {}) },
      wireframe: d.mat.wire, transparent: sh.additive || d.mat.glass, blending: sh.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: !sh.additive && !d.mat.glass, side: sh.additive || sh.double ? THREE.DoubleSide : THREE.FrontSide });
  }

  const m = makeModel(rt, d.mat.model, d.mat, atlas);
  if (d.mat.model === 'soap' || d.mat.model === 'crystal' || d.mat.model === 'diamond') m.side = THREE.DoubleSide;
  const glow = d.mat.glow && 'emissive' in m;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared, atlasU);
    s.vertexShader = injectVertex(s.vertexShader, d.motions, textured);
    s.fragmentShader = injectFragment(s.fragmentShader, THREE.ShaderChunk, { textured, glow });
  };
  const motionKey = d.motions.map(x => x.name + x.speed).join(',');
  m.customProgramCacheKey = () => `r3mat|${d.mat.model}|${motionKey}|${textured}|${glow}`;
  return m;
}

/** Hook: textured draws need a per-instance rtTex attribute. Geometries are cached and shared, so wrap instead. */
export function geometryFor(base, d) {
  if (!d.tex) return base;
  const g = new THREE.BufferGeometry();
  g.index = base.index;
  for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
  if (!base.boundingSphere) base.computeBoundingSphere();
  g.boundingSphere = base.boundingSphere.clone();
  g.setAttribute('rtTex', new THREE.InstancedBufferAttribute(d.tex, 4));
  g.userData.r3Wrapper = true;
  return g;
}

/** Hook: free a wrapper's own GPU buffers without touching the shared base attributes. */
export function release(o) {
  const g = o.geometry;
  if (!g?.userData?.r3Wrapper) return;
  const own = g.attributes.rtTex;
  g.index = null; g.attributes = { rtTex: own };
  g.dispose();
}
