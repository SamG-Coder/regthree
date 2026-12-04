// RegThree compiler — AST -> render plan. Pure JS, no three.js needed.
// The plan is a flat list of instanced draws: one draw call per (geometry, material, motion) key.
// That is the whole performance story: no matter what you write, you get the minimum draw calls.

import { parse, RegThreeError, ANY_SHAPES } from './parse.js';
import { textVoxels } from './font.js';
// --- geometry additions (named geometries, extra layouts, curves through copies) — see docs/GEOMETRY_AND_LAYOUTS.md
import { NAMED_GEOMETRIES } from './geometry-table.js';
import { withExtraLayouts, isSolidExtraLayout } from './layouts-extra.js';
import { makeCurve, curveDraws, paintCurve } from './curves.js';
// --- end geometry additions
import * as MAT from './compile-materials.js'; // materials additions
import { stageTerm, applyMods, finalizeStage, explainStage } from './compile-lights.js'; // lights/cameras
import { planFx, explainFx } from './fx-plan.js'; // --- fx/compute additions ---

export const MAX_INSTANCES = 300_000;
export const MAX_RECURSION = 4;   // (?R) depth
export const RECURSION_SCALE = 0.45;
export const LOD_THRESHOLD = 3000; // instances per draw above which low-poly geometry is used

export const DEFAULT_COLORS = {
  box: '#ff5d73', sphere: '#4cc9f0', cylinder: '#ffd166', cone: '#06d6a0', pyramid: '#f8961e',
  torus: '#b388ff', knot: '#ff70a6', ico: '#70e000', dodeca: '#00bbf9', octa: '#f15bb5',
  plane: '#e0e1dd', water: '#ffffff', terrain: '#ffffff', heart: '#ff2e63', star: '#ffd60a',
  gear: '#adb5bd', capsule: '#80ffdb', ring: '#ffafcc', cross: '#ef233c', teapot: '#f1faee',
  dot: '#bde0fe', emoji: '#ffffff',
};
export const defaultColor = g => DEFAULT_COLORS[g.startsWith('emoji:') ? 'emoji' : g];

// Approximate triangle counts per geometry/detail, used by `explain` and the HUD estimate.
export const TRIANGLES = {
  box: [12, 12], sphere: [1280, 120], cylinder: [128, 32], cone: [96, 24], pyramid: [8, 8],
  torus: [1536, 192], knot: [4096, 576], ico: [20, 20], dodeca: [36, 36], octa: [8, 8],
  plane: [2, 2], water: [80000, 80000], terrain: [131072, 131072], heart: [420, 140], star: [120, 60],
  gear: [520, 260], capsule: [1024, 160], ring: [192, 48], cross: [36, 36], teapot: [6144, 1536],
  dot: [2, 2], emoji: [2, 2],
};
for (const [k, v] of Object.entries(NAMED_GEOMETRIES)) { TRIANGLES[k] = v.tris; DEFAULT_COLORS[k] = v.color; } // --- geometry additions
export const triangles = (g, detail) => TRIANGLES[g.startsWith('emoji:') ? 'emoji' : g][detail === 'lo' ? 1 : 0];

/* ---------------------------------------------------------------- math */
const ident = () => { const m = new Float64Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };
function compose(px, py, pz, q, s) {
  const m = new Float64Array(16);
  const [x, y, z, w] = q, sx = s, sy = s, sz = s;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  m[0] = (1 - (yy + zz)) * sx; m[1] = (xy + wz) * sx; m[2] = (xz - wy) * sx;
  m[4] = (xy - wz) * sy; m[5] = (1 - (xx + zz)) * sy; m[6] = (yz + wx) * sy;
  m[8] = (xz + wy) * sz; m[9] = (yz - wx) * sz; m[10] = (1 - (xx + yy)) * sz;
  m[12] = px; m[13] = py; m[14] = pz; m[15] = 1;
  return m;
}
function mul(a, b) {
  const r = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++)
    r[c * 4 + row] = a[row] * b[c * 4] + a[4 + row] * b[c * 4 + 1] + a[8 + row] * b[c * 4 + 2] + a[12 + row] * b[c * 4 + 3];
  return r;
}
function quatEuler(x, y, z) {
  const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2);
  const s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
  return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3];
}
function quatUpTo(nx, ny, nz) { // rotation taking +Y onto (nx,ny,nz)
  const r = ny + 1;
  if (r < 1e-6) return [1, 0, 0, 0];
  const q = [nz, 0, -nx, r]; const l = Math.hypot(...q);
  return q.map(v => v / l);
}
const Q0 = [0, 0, 0, 1];
const maxScale = m => Math.sqrt(Math.max(m[0] ** 2 + m[1] ** 2 + m[2] ** 2, m[4] ** 2 + m[5] ** 2 + m[6] ** 2, m[8] ** 2 + m[9] ** 2 + m[10] ** 2));

/* ---------------------------------------------------------------- rng + color */
function hashString(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }

// Gradients interpolate in OKLab, because we are not animals.
const toLin = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = c => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
function rgbToOklab([r, g, b]) {
  r = toLin(r); g = toLin(g); b = toLin(b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function oklabToRgb([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const c = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return c.map(v => Math.min(1, Math.max(0, toSrgb(Math.max(0, v)))));
}
function gradientAt(stops, t) {
  if (stops.length === 1) return stops[0];
  const x = Math.min(0.999999, Math.max(0, t)) * (stops.length - 1);
  const i = Math.floor(x), f = x - i;
  const a = rgbToOklab(stops[i]), b = rgbToOklab(stops[i + 1]);
  return oklabToRgb([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
}

/* ---------------------------------------------------------------- layouts */
// Each layout: (n, spread, cell, rng, halfExtents) -> array of matrices. `cell` = natural spacing for the content.
const TAU = Math.PI * 2, GOLDEN = 2.399963229728653;
export const LAYOUT_FNS = withExtraLayouts({ // --- geometry additions: extra layouts + base_mod names
  grid(n, s, c) {
    const side = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / side), d = c * s;
    return Array.from({ length: n }, (_, i) => compose(((i % side) - (side - 1) / 2) * d, 0, (Math.floor(i / side) - (rows - 1) / 2) * d, Q0, 1));
  },
  line(n, s, c) { return Array.from({ length: n }, (_, i) => compose((i - (n - 1) / 2) * c * s, 0, 0, Q0, 1)); },
  tower(n, s, c, rng, ex) { return Array.from({ length: n }, (_, i) => compose(0, i * (2 * ex.y + 0.15) * s, 0, Q0, 1)); },
  cube(n, s, c) {
    const side = Math.ceil(Math.cbrt(n)), d = c * s, h = (side - 1) / 2;
    return Array.from({ length: n }, (_, i) => compose((i % side - h) * d, (Math.floor(i / side) % side - h) * d, (Math.floor(i / side / side) - h) * d, Q0, 1));
  },
  ring(n, s, c) {
    const R = Math.max(c * n / TAU, c) * s;
    return Array.from({ length: n }, (_, i) => { const a = i / n * TAU; return compose(Math.cos(a) * R, 0, Math.sin(a) * R, quatEuler(0, -a, 0), 1); });
  },
  spiral(n, s, c) {
    const b = c * 0.35 * s;
    return Array.from({ length: n }, (_, i) => { const th = Math.sqrt(2 * (i + 2) * c * s / b); const r = b * th; return compose(Math.cos(th) * r, 0, Math.sin(th) * r, quatEuler(0, -th, 0), 1); });
  },
  helix(n, s, c) {
    const R = Math.max(2, c * 1.4) * s;
    return Array.from({ length: n }, (_, i) => { const a = i * 0.45; return compose(Math.cos(a) * R, i * c * 0.22 * s, Math.sin(a) * R, quatEuler(0, -a, 0), 1); });
  },
  disc(n, s, c) {
    return Array.from({ length: n }, (_, i) => { const r = c * 0.55 * s * Math.sqrt(i + 0.5), a = i * GOLDEN; return compose(Math.cos(a) * r, 0, Math.sin(a) * r, quatEuler(0, -a, 0), 1); });
  },
  sphere(n, s, c) {
    const R = Math.max(c, c * Math.sqrt(n) * 0.32) * s;
    return Array.from({ length: n }, (_, i) => {
      const y = 1 - 2 * (i + 0.5) / n, rad = Math.sqrt(1 - y * y), a = i * GOLDEN;
      const nx = Math.cos(a) * rad, nz = Math.sin(a) * rad;
      return compose(nx * R, y * R, nz * R, quatUpTo(nx, y, nz), 1);
    });
  },
  scatter(n, s, c, rng) {
    const L = c * Math.cbrt(n) * 1.3 * s;
    return Array.from({ length: n }, () => compose((rng() - 0.5) * L, (rng() - 0.5) * L, (rng() - 0.5) * L, quatEuler(rng() * TAU, rng() * TAU, rng() * TAU), 0.6 + rng() * 0.6));
  },
  wall(n, s, c) {
    const side = Math.ceil(Math.sqrt(n)), d = c * s;
    return Array.from({ length: n }, (_, i) => compose(((i % side) - (side - 1) / 2) * d, Math.floor(i / side) * d, 0, Q0, 1));
  },
  dome(n, s, c) {
    const R = Math.max(c, c * Math.sqrt(2 * n) * 0.32) * s;
    return Array.from({ length: n }, (_, i) => {
      const y = 1 - (i + 0.5) / n, rad = Math.sqrt(1 - y * y), a = i * GOLDEN;
      const nx = Math.cos(a) * rad, nz = Math.sin(a) * rad;
      return compose(nx * R, y * R, nz * R, quatUpTo(nx, y, nz), 1);
    });
  },
  heart(n, s, c) { // the classic parametric heart, standing up
    const k = Math.max(c * n / 100, c * 0.2) * s;
    return Array.from({ length: n }, (_, i) => {
      const t = i / n * TAU;
      return compose(16 * Math.sin(t) ** 3 * k, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * k, 0, Q0, 1);
    });
  },
  pyramid(n, s, c) {
    let b = 1; while ((b * (b + 1) * (2 * b + 1)) / 6 < n) b++;
    const out = [], d = c * s;
    for (let j = 0; out.length < n; j++) {
      const side = b - j;
      for (let k = 0; k < side * side && out.length < n; k++)
        out.push(compose((k % side - (side - 1) / 2) * d, j * d * 0.8, (Math.floor(k / side) - (side - 1) / 2) * d, Q0, 1));
    }
    return out;
  },
  knot(n, s, c) { // (2,3) torus knot, i.e. a trefoil
    const k = Math.max(c * n / 30, 1) * s;
    return Array.from({ length: n }, (_, i) => {
      const t = i / n * TAU, r = Math.cos(3 * t) + 2;
      return compose(r * Math.cos(2 * t) * k, -Math.sin(3 * t) * k, r * Math.sin(2 * t) * k, quatEuler(0, -2 * t, 0), 1);
    });
  },
  snake(n, s, c, rng) { // seeded random walk on a lattice
    const d = c * s, p = [0, 0, 0], out = [];
    const dirs = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]];
    let dir = 0;
    for (let i = 0; i < n; i++) {
      out.push(compose(p[0], p[1], p[2], Q0, 1));
      if (rng() < 0.3) dir = Math.floor(rng() * (rng() < 0.85 ? 4 : 6));
      for (let a = 0; a < 3; a++) p[a] += dirs[dir][a] * d;
    }
    return out;
  },
  lissajous(n, s, c) {
    const R = Math.max(c * n / 20, 2) * s;
    return Array.from({ length: n }, (_, i) => { const t = i / n * TAU; return compose(Math.sin(3 * t) * R, Math.sin(4 * t) * R * 0.6, Math.sin(5 * t + 0.5) * R, Q0, 1); });
  },
  sierpinski(n, s, c, rng) { // chaos game: it is a fractal and it is free
    const R = c * Math.cbrt(n) * 1.2 * s;
    const V = [[0, 1, 0], [0.943, -0.333, 0], [-0.471, -0.333, 0.816], [-0.471, -0.333, -0.816]];
    let p = [0, 0, 0];
    for (let i = 0; i < 12; i++) { const v = V[Math.floor(rng() * 4)]; p = p.map((x, a) => (x + v[a]) / 2); }
    return Array.from({ length: n }, () => {
      const v = V[Math.floor(rng() * 4)]; p = p.map((x, a) => (x + v[a]) / 2);
      return compose(p[0] * R, p[1] * R, p[2] * R, Q0, 1);
    });
  },
  tree(n, s, c, rng) { // fractal tree, three branches per node, shrinking with depth
    const out = [];
    let level = [{ p: [0, 0, 0], d: [0, 1, 0], len: c * 2 * s, depth: 0 }];
    while (out.length < n && level.length) {
      const next = [];
      for (const b of level) {
        if (out.length >= n) break;
        out.push(compose(b.p[0], b.p[1], b.p[2], quatUpTo(...b.d), 0.85 ** b.depth));
        for (let k = 0; k < 3; k++) {
          const yaw = k / 3 * TAU + rng() * 0.8, pitch = 0.5 + rng() * 0.3;
          const nd = [b.d[0] * Math.cos(pitch) + Math.sin(pitch) * Math.cos(yaw), b.d[1] * Math.cos(pitch) + 0.15, b.d[2] * Math.cos(pitch) + Math.sin(pitch) * Math.sin(yaw)];
          const l = Math.hypot(...nd); const dn = nd.map(v => v / l);
          next.push({ p: b.p.map((v, a) => v + dn[a] * b.len), d: dn, len: b.len * 0.72, depth: b.depth + 1 });
        }
      }
      level = next;
    }
    return out;
  },
  rose(n, s, c) { // rhodonea curve, 8 petals
    const R = Math.max(c * n / 25, 2) * s;
    return Array.from({ length: n }, (_, i) => { const t = i / n * TAU, r = Math.cos(4 * t) * R; return compose(Math.cos(t) * r, 0, Math.sin(t) * r, quatEuler(0, -t, 0), 1); });
  },
  tornado(n, s, c) {
    const H = c * Math.sqrt(n) * 0.8 * s, R = H * 0.45;
    return Array.from({ length: n }, (_, i) => {
      const y = i / n * H, r = c * 0.3 + Math.pow(y / H, 1.5) * R, a = i * 0.5;
      return compose(Math.cos(a) * r, y, Math.sin(a) * r, quatEuler(0, -a, 0), 1);
    });
  },
  galaxy(n, s, c, rng) {
    const R = c * Math.sqrt(n) * 0.5 * s, arms = 3;
    return Array.from({ length: n }, (_, i) => {
      const r = R * Math.pow(rng(), 1.6), k = r / R;
      const a = (i % arms) * TAU / arms + k * 5 + (rng() - 0.5) * 0.7 * (1.2 - k);
      const y = (rng() - 0.5) * R * 0.1 * (1 - k);
      return compose(Math.cos(a) * r, y, Math.sin(a) * r, quatEuler(rng() * TAU, rng() * TAU, 0), 0.35 + rng() * 0.6 * (1 - k * 0.5));
    });
  },
});

/* ---------------------------------------------------------------- compiler */
const inst = (g, wire, bg = false) => ({ g, wire, bg, m: null, c: null, mo: [], neg: null, M: ident(), tx: null });
const transformed = (it, T) => ({ ...it, M: mul(T, it.M) });
const solidItem = it => !it.bg && !it.curve; // --- geometry additions: curve items have no extent of their own
const pushAll = (dst, src) => { for (const x of src) dst.push(x); return dst; }; // spread-push overflows the stack at 100k+

// half-extents of an alternative's content around its local origin
function altExtent(items) {
  const e = { x: 0.5, y: 0.5, z: 0.5 };
  for (const it of items) if (solidItem(it)) {
    const h = 0.5 * maxScale(it.M);
    e.x = Math.max(e.x, Math.abs(it.M[12]) + h); e.y = Math.max(e.y, Math.abs(it.M[13]) + h); e.z = Math.max(e.z, Math.abs(it.M[14]) + h);
  }
  return e;
}

export function compile(srcOrAst, opts = {}) {
  const src = typeof srcOrAst === 'string' ? srcOrAst : (opts.source ?? '');
  const ast = typeof srcOrAst === 'string' ? parse(srcOrAst) : srcOrAst;
  const rng = mulberry32(opts.seed ?? hashString(src));
  const ctx = { src, rng, groups: [], anchors: { start: false, end: false }, warnings: [], depth: 0, literal: null, matched: [], groupTotal: ast.groupCount, verbs: [] };
  const fail = (msg, pos, kind = 'RegThreeError') => { throw new RegThreeError(msg, src, pos, kind); };

  function compileAlts(node, scope) {
    if (node.type === 'alt') return node.options.flatMap(o => compileAlts(o, scope));
    return [compileSeq(node, scope)];
  }

  function compileSeq(seq, scope) {
    // --- geometry additions: an empty match () is an invisible point — an anchor for curves
    if (!seq.terms.length) return [{ ...inst('__pt', false), pt: true }];
    const parts = [];
    for (const term of seq.terms) {
      if (term.atom.type === 'space') { parts.push({ space: true }); continue; }
      parts.push({ items: compileTerm(term, scope) });
    }
    const placeable = parts.filter(p => p.space || p.items.some(solidItem));
    if (placeable.length <= 1) return parts.reduce((acc, p) => pushAll(acc, p.items ?? []), []);
    // lay terms out left-to-right like characters in a string
    let cursor = 0, first = true, lo = Infinity, hi = -Infinity;
    const out = [];
    for (const p of parts) {
      if (p.space) { cursor += 1; continue; }
      const solid = p.items.filter(solidItem);
      if (!solid.length) { pushAll(out, p.items); continue; }
      let mn = Infinity, mx = -Infinity;
      for (const it of solid) { const e = 0.5 * maxScale(it.M); mn = Math.min(mn, it.M[12] - e); mx = Math.max(mx, it.M[12] + e); }
      const dx = cursor + (first ? 0 : 0.4) - mn;
      for (const it of p.items) if (!it.bg) { it.M = it.M.slice(); it.M[12] += dx; }
      pushAll(out, p.items);
      lo = Math.min(lo, mn + dx); hi = Math.max(hi, mx + dx);
      cursor = mx + dx; first = false;
    }
    const shift = -(lo + hi) / 2;
    if (Number.isFinite(shift)) for (const it of out) if (!it.bg) it.M[12] += shift;
    return out;
  }

  function compileAtomAlts(atom, scope) {
    switch (atom.type) {
      case 'shape': return [[inst(atom.shape, atom.wire)]];
      case 'any': return ANY_SHAPES.map(s => [inst(s, false)]);
      case 'backdrop': return [[inst(atom.shape, atom.wire, true)]];
      case 'anchor': ctx.anchors[atom.which] = true; return [[]];
      case 'light': return [[{ ...inst('light', false, true), light: { kind: atom.kind, neg: atom.neg } }]]; // \p{Spot}: zero-width like \w, placed by layouts or @x,y,z
      case 'verb': if (!ctx.depth) ctx.verbs.push(atom); return [[]]; // --- fx/compute additions: zero-width, program-wide ---
      case 'text': {
        // \Q...\E — literal text, quoted the regex way, built from voxels
        const vox = textVoxels(atom.text);
        return [vox.map(([x, y, z]) => ({ ...inst('box', false), M: compose(x, y + 3.5, z, Q0, 0.92) }))];
      }
      case 'recurse': {
        // (?R) — the whole pattern again, smaller. Fractals for free.
        if (ctx.depth >= MAX_RECURSION) return [[]];
        ctx.depth++;
        const alts = compileAlts(ctx.literal.pattern, { layout: null });
        ctx.depth--;
        const S = compose(0, 0, 0, Q0, RECURSION_SCALE);
        return alts.map(a => a.map(it => transformed(it, S)));
      }
      case 'group': {
        const alts = compileAlts(atom.body, atom.layout ? { layout: atom.layout } : scope);
        if (atom.capture) ctx.groups[atom.index] = alts;
        return alts;
      }
      case 'cond': { // --- geometry additions: (?(1)yes|no) (?(R)yes|no) (?(DEFINE)…)
        const c = atom.cond;
        if (c.kind === 'define') { compileAlts(atom.yes, scope); return [[]]; }
        let yes;
        if (c.kind === 'recursion') yes = c.depth === null ? ctx.depth > 0 : ctx.depth === c.depth;
        else {
          if (c.index > ctx.groupTotal) fail(`Conditional refers to group ${c.index}, but the program only has ${ctx.groupTotal} capture group(s)`, atom.pos);
          yes = !!ctx.matched[c.index];
        }
        const branch = yes ? atom.yes : atom.no;
        return branch ? compileAlts(branch, scope) : [[]];
      }
      case 'backref': {
        const g = ctx.groups[atom.index];
        if (!g) fail(`Backreference \\${atom.index} refers to a group that does not exist or has not closed yet (infinite recursion is not a scene)`, atom.pos);
        return g;
      }
    }
    fail(`Internal: unknown atom ${atom.type}`, atom.pos);
  }

  function compileTerm(term, scope) {
    if (term.atom.type === 'stage') return stageTerm(ctx, term); // \p{Shadow=VSM} etc.
    const { atom, cls, quant: q } = term;
    const layout = (atom.type === 'group' && atom.layout) || scope.layout || 'grid';
    let alts = compileAtomAlts(atom, scope);
    if (cls && (cls.scale !== 1 || cls.offset)) {
      const o = cls.offset ?? [0, 0, 0];
      const S = compose(o[0], o[1], o[2], Q0, cls.scale);
      alts = alts.map(a => a.map(it => transformed(it, S)));
    }

    let n = 1;
    if (q) n = q.kind === '?' ? (rng() < 0.5 ? 1 : 0) : q.n;
    if (atom.type === 'group' && atom.capture) ctx.matched[atom.index] = n > 0; // --- geometry additions: for (?(1)…)
    const maxAlt = Math.max(0, ...alts.map(a => a.length));
    if (n * maxAlt > MAX_INSTANCES)
      fail(`Catastrophic backtracking: this term would create ${(n * maxAlt).toLocaleString()} instances (limit ${MAX_INSTANCES.toLocaleString()}). Lower a quantifier.`, term.pos, 'CatastrophicBacktrackingError');

    let out = [];
    if (n > 0) {
      const transforms = (q && q.kind !== '?')
        ? (() => {
          const ex = alts.map(altExtent).reduce((a, b) => ({ x: Math.max(a.x, b.x), y: Math.max(a.y, b.y), z: Math.max(a.z, b.z) }));
          const planar = Math.max(1.6, 2 * Math.max(ex.x, ex.z) + 0.6);
          const solid = Math.max(1.6, 2 * Math.max(ex.x, ex.y, ex.z) + 0.6);
          const cell = ['cube', 'sphere', 'dome', 'scatter', 'galaxy', 'sierpinski', 'snake', 'lissajous', 'knot', 'tree'].includes(layout.split('_')[0]) || isSolidExtraLayout(layout) ? solid : planar;
          return LAYOUT_FNS[layout](n, q.spread, cell, rng, ex);
        })()
        : [ident()];
      for (const T of transforms) {
        const alt = alts.length === 1 ? alts[0] : alts[Math.floor(rng() * alts.length)];
        for (const it of alt) out.push(transformed(it, T));
      }
    }

    if (cls) {
      const mat = { glow: cls.glow, metal: cls.metal, glass: cls.glass, wire: cls.wire, flat: cls.flat, shader: cls.shader, ...MAT.classMaterialFields(cls) };
      const unlocked = out.filter(it => it.c === null);
      unlocked.forEach((it, k) => {
        if (cls.mode === 'solid') it.c = cls.colors[0];
        else if (cls.mode === 'palette') it.c = cls.colors[Math.floor(rng() * cls.colors.length)];
        else if (cls.mode === 'gradient') it.c = gradientAt(cls.colors, unlocked.length > 1 ? k / (unlocked.length - 1) : 0);
      });
      for (const it of out) {
        if (it.m === null && (mat.glow || mat.metal || mat.glass || mat.wire || mat.flat || mat.shader || MAT.classHasMaterial(cls))) { it.m = mat; it.tx = MAT.pickTexture(cls, rng); }
        if (cls.negate) { const base = it.c ?? hexToRgb(defaultColor(it.g)); it.c = base.map(v => 1 - v); }
      }
    }

    // --- geometry additions: (?>…) / (?|…) connect everything this term produced with a tube / fat line
    if (atom.type === 'group' && atom.connect) {
      const curve = makeCurve(out, atom.connect);
      if (curve) { const it = { ...inst('__curve', false), curve }; paintCurve(it, cls); out.push(it); }
    }
    const speedMul = q?.lazy ? 0.25 : q?.possessive ? 4 : 1;
    for (const look of term.looks) {
      const names = new Set(look.motions.map(m => m.name));
      for (const it of out) {
        if (look.neg) { it.neg = new Set([...(it.neg ?? []), ...names]); it.mo = it.mo.filter(m => !names.has(m.name)); }
        else it.mo = [...it.mo, ...look.motions.filter(m => !it.neg?.has(m.name)).map(m => ({ name: m.name, speed: m.speed * speedMul }))];
      }
    }
    applyMods(out, term.mods); // (?c-r-t:…)
    return out;
  }

  // ---- compile every literal (layers overlay at the origin)
  const flags = {};
  let all = [];
  for (const lit of ast.literals) {
    Object.assign(flags, lit.flags);
    ctx.literal = lit;
    // a top-level alternation /a|b/ picks one branch, just like a group would
    const alts = compileAlts(lit.pattern, { layout: null });
    pushAll(all, alts[Math.floor(rng() * alts.length)]);
    if (all.length > MAX_INSTANCES) fail(`Catastrophic backtracking: ${all.length.toLocaleString()} instances (limit ${MAX_INSTANCES.toLocaleString()})`, lit.pos, 'CatastrophicBacktrackingError');
  }
  return finalize(all, flags, ctx, ast);
}

function finalize(all, flags, ctx, ast) {
  const lightItems = all.filter(it => it.light); // lights are not instances: they go to plan.stage
  if (lightItems.length) all = all.filter(it => !it.light);
  // bounds of the solid scene
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const it of all) if (solidItem(it)) {
    const e = 0.5 * maxScale(it.M);
    for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], it.M[12 + a] - e); mx[a] = Math.max(mx[a], it.M[12 + a] + e); }
  }
  const empty = !Number.isFinite(mn[0]);
  if (empty) { mn = [-1, -1, -1]; mx = [1, 1, 1]; }
  const center = mn.map((v, a) => (v + mx[a]) / 2);
  const radius = Math.max(2, Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2);

  // backdrops: sink below the scene and grow with it
  for (const it of all) if (it.bg) {
    const s = Math.max(1, radius / 18);
    const y = mn[1] - (it.g === 'terrain' ? 7 : 1.2);
    it.M = mul(compose(center[0], y, center[2], Q0, s), it.M);
    if (it.c === null) it.c = [1, 1, 1];
  }

  // --- geometry additions: pull out curves and invisible points before merging
  const curveItems = all.filter(it => it.curve);
  all = all.filter(it => !it.curve && !it.pt);
  const stage = finalizeStage(lightItems, all, ctx, flags, { center, radius }); // may add fake-light particles

  // merge into draws
  const map = new Map();
  for (const it of all) {
    let m = it.m ?? {};
    if (it.g === 'water' && !m.shader) m = { ...m, shader: 'ocean' };
    if (it.g === 'terrain' && !m.shader) m = { ...m, shader: 'terrain' };
    const mat = { glow: !!m.glow, metal: !!m.metal, glass: !!m.glass, wire: !!(m.wire || it.wire), flat: !!m.flat, shader: m.shader ?? null, model: m.model ?? null };
    const motions = it.mo;
    const shadow = { cast: it.cast !== false, receive: it.recv !== false }; // (?-c) / (?-r)
    const key = [it.g, mat.glow, mat.metal, mat.glass, mat.wire, mat.flat, mat.shader, motions.map(x => x.name + x.speed).join(','), MAT.drawKeyPart(it, mat)].join('|')
      + (shadow.cast ? '' : '|nocast') + (shadow.receive ? '' : '|norecv');
    let d = map.get(key);
    if (!d) map.set(key, d = { key, geom: it.g, mat, motions, bg: it.bg, shadow, list: [] });
    d.list.push(it);
  }

  const draws = [];
  let instances = 0, triTotal = 0;
  for (const d of map.values()) {
    const count = d.list.length;
    const matrices = new Float32Array(count * 16), colors = new Float32Array(count * 3);
    d.list.forEach((it, i) => {
      matrices.set(it.M, i * 16);
      colors.set(it.c ?? (it.tx ? [1, 1, 1] : hexToRgb(defaultColor(it.g))), i * 3); // textured: white so the texture shows
    });
    const detail = count > LOD_THRESHOLD ? 'lo' : 'hi';
    const tris = triangles(d.geom, detail) * count;
    instances += count; triTotal += tris;
    draws.push({ key: d.key, geom: d.geom, detail, mat: d.mat, motions: d.motions, bg: d.bg, shadow: d.shadow, count, triangles: tris, matrices, colors, ...MAT.finalizeDraw(d) });
  }

  for (const d of curveDraws(curveItems, hexToRgb('#e0e1dd'))) { draws.push(d); instances += d.count; triTotal += d.triangles; } // --- geometry additions
  // lint — feedback an AI can act on
  const W = ctx.warnings;
  for (const d of draws) {
    if (d.mat.shader === 'holo' && d.count > 20000) W.push(`&holo is additive with depthWrite off: ${d.count} overlapping instances = heavy overdraw. Consider < 20k.`);
    if (d.mat.glass && d.count > 2000) W.push(`% (glass) instances are not depth-sorted inside one draw; ${d.count} of them will show sorting artifacts.`);
    if (d.geom === 'knot' && d.count > 20000) W.push(`${d.count} torus knots ≈ ${(d.triangles / 1e6).toFixed(1)}M triangles. Knots are expensive; try \\t or \\i.`);
  }
  MAT.materialWarnings(draws, W);
  if (draws.length > 64) W.push(`${draws.length} draw calls. Each unique (shape, material, motion) is one draw; reuse classes and motions to merge them.`);
  if (triTotal > 8e6) W.push(`~${(triTotal / 1e6).toFixed(1)}M triangles. Mobile GPUs will cry.`);
  const emojiDraws = draws.filter(d => d.geom.startsWith('emoji:')).length;
  if (emojiDraws > 12) W.push(`${emojiDraws} different emoji = ${emojiDraws} textures + draws. Pick fewer emoji, use more of each.`);
  if (draws.some(d => d.geom === 'teapot' && d.count > 5000)) W.push('5k+ teapots. This is a teapot-based denial of service.');
  if (Object.keys(flags).filter(f => 'vkptco'.includes(f)).length > 3) W.push('More than 3 post-FX flags: every one is a full-screen pass. Your GPU is filing a complaint.');
  if (flags.u && instances > 100000) W.push('Flag u (bloom + DPR 2) on a 100k+ instance scene doubles fill cost. Drop u for mobile.');

  const { start, end } = ctx.anchors;
  const rig = start && end ? 'night' : start ? 'day' : end ? 'dusk' : 'studio';
  const fx = planFx(ctx.verbs, flags, draws, W, { instances, src: ctx.src }); // --- fx/compute additions ---
  return {
    version: 1, rig, flags, draws, warnings: W, stage, fx,
    bounds: { min: mn, max: mx, center, radius, empty },
    stats: { draws: draws.length, instances, triangles: triTotal, groups: ast.groupCount },
  };
}

/** Human/AI-readable summary of a plan. */
export function explain(plan) {
  const L = [];
  const fmt = n => n.toLocaleString('en-US');
  L.push(`rig: ${plan.rig}   flags: ${Object.keys(plan.flags).join('') || '(none)'}`);
  L.push(`draw calls: ${plan.stats.draws}   instances: ${fmt(plan.stats.instances)}   ~triangles: ${fmt(plan.stats.triangles)}`);
  L.push(`bounds: radius ${plan.bounds.radius.toFixed(1)} around (${plan.bounds.center.map(v => v.toFixed(1)).join(', ')})`);
  L.push('');
  L.push('  #  geometry   detail  count     material             motions');
  plan.draws.forEach((d, i) => {
    const m = [d.mat.shader && '&' + d.mat.shader, d.mat.glow && 'glow', d.mat.metal && 'metal', d.mat.glass && 'glass', d.mat.wire && 'wire', d.mat.flat && 'flat', ...MAT.explainMaterial(d)].filter(Boolean).join(' ') || 'standard';
    const mo = d.motions.map(x => `${x.name}${x.speed !== 1 ? ':' + +x.speed.toFixed(3) : ''}`).join(',') || '-';
    L.push(`  ${String(i + 1).padStart(2)} ${d.geom.padEnd(10)} ${d.detail.padEnd(7)} ${fmt(d.count).padEnd(9)} ${m.padEnd(20)} ${mo}`);
  });
  L.push(...explainStage(plan.stage));
  if (plan.fx) for (const line of explainFx(plan.fx)) L.push(line); // --- fx/compute additions ---
  if (plan.warnings.length) { L.push(''); for (const w of plan.warnings) L.push(`warning: ${w}`); }
  return L.join('\n');
}
