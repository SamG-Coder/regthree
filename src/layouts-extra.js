// Extra layouts + layout modifiers. Pure JS (no three.js), deterministic (only the seeded rng passed in).
// Merged into LAYOUT_FNS in compile.js by `withExtraLayouts({...})`.
//
// Layout signature (same as compile.js): (n, spread, cell, rng, halfExtents) -> array of 4x4 column-major matrices.
// A layout may return fewer than n matrices (magic counts, documented in docs/GEOMETRY_AND_LAYOUTS.md).

import { EXTRA_SOLID_LAYOUTS } from './geometry-table.js';

const TAU = Math.PI * 2, GOLDEN = 2.399963229728653;

/* ------------------------------------------------------------ tiny math (duplicated on purpose: no import cycle) */
function quatEuler(x, y, z) {
  const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2);
  const s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
  return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3];
}
function quatUpTo(nx, ny, nz) { // rotation taking +Y onto (nx,ny,nz)
  const l0 = Math.hypot(nx, ny, nz) || 1; nx /= l0; ny /= l0; nz /= l0;
  const r = ny + 1;
  if (r < 1e-6) return [1, 0, 0, 0];
  const q = [nz, 0, -nx, r]; const l = Math.hypot(...q);
  return q.map(v => v / l);
}
const Q0 = [0, 0, 0, 1];
/** compose with a non-uniform scale (sx, sy, sz). */
export function composeNU(px, py, pz, q, sx, sy = sx, sz = sx) {
  const m = new Float64Array(16);
  const [x, y, z, w] = q;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  m[0] = (1 - (yy + zz)) * sx; m[1] = (xy + wz) * sx; m[2] = (xz - wy) * sx;
  m[4] = (xy - wz) * sy; m[5] = (1 - (xx + zz)) * sy; m[6] = (yz + wx) * sy;
  m[8] = (xz + wy) * sz; m[9] = (yz - wx) * sz; m[10] = (1 - (xx + yy)) * sz;
  m[12] = px; m[13] = py; m[14] = pz; m[15] = 1;
  return m;
}
const C = (x, y, z, q = Q0, s = 1) => composeNU(x, y, z, q, s);
function mul(a, b) {
  const r = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++)
    r[c * 4 + row] = a[row] * b[c * 4] + a[4 + row] * b[c * 4 + 1] + a[8 + row] * b[c * 4 + 2] + a[12 + row] * b[c * 4 + 3];
  return r;
}
/** Take n items spread evenly over arr (keeps the overall shape when a fractal level has too many pieces). */
function pickEven(arr, n) {
  if (arr.length <= n) return arr;
  return Array.from({ length: n }, (_, i) => arr[Math.floor(i * arr.length / n)]);
}
/** Resample a polyline to n points evenly by arc length. */
function resample(pts, n) {
  if (pts.length < 2 || n < 2) return pts.slice(0, n);
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
  const L = acc[acc.length - 1], out = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const d = i / (n - 1) * L;
    while (j < pts.length - 2 && acc[j + 1] < d) j++;
    const f = (d - acc[j]) / Math.max(1e-9, acc[j + 1] - acc[j]);
    out.push([0, 1, 2].map(a => pts[j][a] + (pts[j + 1][a] - pts[j][a]) * f));
  }
  return out;
}
/** Fit a point cloud so its larger dimension is `size`, centered on X/Z (and Y if centerY). */
function fit(pts, size, centerY = false) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const p of pts) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], p[a]); mx[a] = Math.max(mx[a], p[a]); }
  const ext = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1, k = size / ext;
  const c = [(mn[0] + mx[0]) / 2, centerY ? (mn[1] + mx[1]) / 2 : mn[1], (mn[2] + mx[2]) / 2];
  return pts.map(p => [(p[0] - c[0]) * k, (p[1] - c[1]) * k, (p[2] - c[2]) * k]);
}
const along = pts => pts.map((p, i) => { // orient each copy along the path (yaw only)
  const q = pts[Math.min(i + 1, pts.length - 1)], r = pts[Math.max(i - 1, 0)];
  return C(p[0], p[1], p[2], quatEuler(0, -Math.atan2(q[2] - r[2], q[0] - r[0]), 0));
});

/* ------------------------------------------------------------ layouts */
export const EXTRA_LAYOUT_FNS = {
  hexgrid(n, s, c) { // axial coordinates, ring by ring outward from the center
    const d = c * s, out = [], dirs = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
    const put = (q, r) => out.push(C(d * (q + r / 2), 0, d * r * Math.sqrt(3) / 2));
    put(0, 0);
    for (let k = 1; out.length < n; k++) {
      let q = -k, r = k; // start corner
      for (let side = 0; side < 6; side++) for (let step = 0; step < k; step++) {
        if (out.length < n) put(q, r);
        q += dirs[side][0]; r += dirs[side][1];
      }
    }
    return out.slice(0, n);
  },
  poisson(n, s, c, rng) { // Bridson's algorithm, in an expanding disc
    const r = c * s, cs = r / Math.SQRT2, R = r * Math.sqrt(n) * 0.62 + r, G = Math.ceil(2 * R / cs) + 1;
    const grid = new Int32Array(G * G).fill(-1), pts = [], active = [];
    const gi = (x, z) => Math.floor((x + R) / cs) + Math.floor((z + R) / cs) * G;
    const add = (x, z) => { grid[gi(x, z)] = pts.length; active.push(pts.length); pts.push([x, z]); };
    add(0, 0);
    while (active.length && pts.length < n) {
      const ai = Math.floor(rng() * active.length), [px, pz] = pts[active[ai]];
      let found = false;
      for (let t = 0; t < 24; t++) {
        const a = rng() * TAU, rr = r * (1 + rng());
        const x = px + Math.cos(a) * rr, z = pz + Math.sin(a) * rr;
        if (x * x + z * z > R * R) continue;
        const cx = Math.floor((x + R) / cs), cz = Math.floor((z + R) / cs);
        let ok = true;
        for (let dz = -2; dz <= 2 && ok; dz++) for (let dx = -2; dx <= 2 && ok; dx++) {
          const X = cx + dx, Z = cz + dz;
          if (X < 0 || Z < 0 || X >= G || Z >= G) continue;
          const j = grid[X + Z * G];
          if (j >= 0 && (pts[j][0] - x) ** 2 + (pts[j][1] - z) ** 2 < r * r) ok = false;
        }
        if (ok) { add(x, z); found = true; break; }
      }
      if (!found) active.splice(ai, 1);
    }
    return pts.map(([x, z]) => C(x, 0, z, quatEuler(0, rng() * TAU, 0)));
  },
  voronoi(n, s, c, rng) { // keep the candidates closest to being equidistant from their two nearest seeds
    const L = c * Math.sqrt(n) * 0.9 * s, S = Math.min(48, Math.max(6, Math.round(n / 30)));
    const seeds = Array.from({ length: S }, () => [(rng() - 0.5) * L, (rng() - 0.5) * L]);
    const cand = [];
    for (let i = 0; i < n * 5; i++) {
      const x = (rng() - 0.5) * L, z = (rng() - 0.5) * L;
      let d1 = Infinity, d2 = Infinity;
      for (const [sx, sz] of seeds) { const d = Math.hypot(x - sx, z - sz); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
      cand.push([d2 - d1, x, z]);
    }
    cand.sort((a, b) => a[0] - b[0]);
    return cand.slice(0, n).map(([, x, z]) => C(x, 0, z, quatEuler(0, rng() * TAU, 0)));
  },
  torus(n, s, c) {
    const r = Math.max(c, c * Math.sqrt(n) * 0.16) * s, R = r * 2.4;
    return Array.from({ length: n }, (_, i) => {
      const u = i / n * TAU, v = i * GOLDEN * 7.0;
      const cx = Math.cos(u), sx = Math.sin(u), cv = Math.cos(v), sv = Math.sin(v);
      return C((R + r * cv) * cx, r * sv, (R + r * cv) * sx, quatUpTo(cv * cx, sv, cv * sx));
    });
  },
  mobius(n, s, c) {
    const lanes = n >= 30 ? 3 : 1, per = Math.ceil(n / lanes), R = Math.max(2 * c, c * per / TAU) * s, w = c * s;
    const out = [];
    for (let i = 0; i < per; i++) for (let l = 0; l < lanes && out.length < n; l++) {
      const u = i / per * TAU, v = (l - (lanes - 1) / 2) * w;
      const ch = Math.cos(u / 2), sh = Math.sin(u / 2);
      const x = (R + v * ch) * Math.cos(u), z = (R + v * ch) * Math.sin(u), y = v * sh;
      // surface normal of the strip: d/du x d/dv, approximated by the analytic one at v=0
      const nx = -Math.cos(u) * sh * R, ny = ch * R, nz = -Math.sin(u) * sh * R;
      out.push(C(x, y, z, quatUpTo(nx, ny, nz)));
    }
    return out;
  },
  mandelbrot(n, s, c, rng) {
    const out = [], k = c * Math.sqrt(n) * 0.42 * s;
    for (let tries = 0; out.length < n && tries < n * 60; tries++) {
      const cx = -2.1 + rng() * 2.7, cy = (rng() - 0.5) * 2.4;
      let x = 0, y = 0, i = 0;
      for (; i < 80 && x * x + y * y < 4; i++) { const t = x * x - y * y + cx; y = 2 * x * y + cy; x = t; }
      if (i === 80) out.push(C((cx + 0.6) * k, 0, cy * k));
    }
    return out;
  },
  julia(n, s, c, rng) { // inverse iteration: z -> ±sqrt(z - c) lands on the Julia set
    const cr = -0.8, ci = 0.156, k = c * Math.sqrt(n) * 0.5 * s, out = [];
    let x = 1, y = 0;
    for (let i = 0; out.length < n; i++) {
      const a = x - cr, b = y - ci, m = Math.sqrt(Math.hypot(a, b)), th = Math.atan2(b, a) / 2;
      const sg = rng() < 0.5 ? 1 : -1;
      x = sg * m * Math.cos(th); y = sg * m * Math.sin(th);
      if (i > 30) out.push(C(x * k, 0, y * k));
    }
    return out;
  },
  plant(n, s, c, rng) { // bracketed 3D L-system: F -> F[+F][-F][&F]F (roughly)
    let str = 'F';
    const count = t => (t.match(/F/g) || []).length;
    while (count(str) < n && str.length < 2e5) str = str.replace(/F/g, () => (rng() < 0.5 ? 'F[+F][-F]F' : 'F[&F][^F]F'));
    const segs = [];
    const st = [];
    let p = [0, 0, 0], d = [0, 1, 0], depth = 0, len = c * 0.9 * s;
    const rot = (v, axis, a) => { // Rodrigues
      const [kx, ky, kz] = axis, co = Math.cos(a), si = Math.sin(a), dot = kx * v[0] + ky * v[1] + kz * v[2];
      return [v[0] * co + (ky * v[2] - kz * v[1]) * si + kx * dot * (1 - co), v[1] * co + (kz * v[0] - kx * v[2]) * si + ky * dot * (1 - co), v[2] * co + (kx * v[1] - ky * v[0]) * si + kz * dot * (1 - co)];
    };
    for (const ch of str) {
      if (ch === 'F') { const l = len * 0.92 ** depth; const q = p.map((v, a) => v + d[a] * l); segs.push({ p: p.map((v, a) => (v + q[a]) / 2), d, depth }); p = q; }
      else if (ch === '[') { st.push([p, d, depth]); depth++; }
      else if (ch === ']') [p, d, depth] = st.pop();
      else {
        const yaw = rng() * TAU, ax = [Math.cos(yaw), 0, Math.sin(yaw)], a = 0.45 + rng() * 0.25;
        d = rot(d, ax, ch === '+' || ch === '&' ? a : -a);
      }
    }
    return pickEven(segs, n).map(g => C(g.p[0], g.p[1], g.p[2], quatUpTo(...g.d), Math.max(0.35, 0.9 ** g.depth)));
  },
  fern(n, s, c, rng) { // Barnsley
    let x = 0, y = 0; const k = c * Math.sqrt(n) * 0.09 * s, out = [];
    for (let i = 0; out.length < n; i++) {
      const r = rng(); let nx, ny;
      if (r < 0.01) { nx = 0; ny = 0.16 * y; }
      else if (r < 0.86) { nx = 0.85 * x + 0.04 * y; ny = -0.04 * x + 0.85 * y + 1.6; }
      else if (r < 0.93) { nx = 0.2 * x - 0.26 * y; ny = 0.23 * x + 0.22 * y + 1.6; }
      else { nx = -0.15 * x + 0.28 * y; ny = 0.26 * x + 0.24 * y + 0.44; }
      x = nx; y = ny;
      if (i > 20) out.push(C(x * k, y * k, Math.sin(y * 0.7) * k * 0.6, quatEuler(0, 0, -x * 0.3)));
    }
    return out;
  },
  menger(n, s, c) {
    let level = 1; while (20 ** level < n && level < 4) level++;
    let cubes = [[0, 0, 0]];
    for (let l = 0; l < level; l++) {
      const next = [];
      for (const [x, y, z] of cubes) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++)
        if ((i === 0) + (j === 0) + (k === 0) < 2) next.push([x * 3 + i, y * 3 + j, z * 3 + k]);
      cubes = next;
    }
    const d = c * 0.62 * s;
    return pickEven(cubes, n).map(([x, y, z]) => C(x * d, y * d, z * d));
  },
  maze(n, s, c, rng) { // recursive backtracker; instances are the walls of a (2m+1)^2 lattice
    let m = 2; while (2 * (m + 1) ** 2 + 4 * (m + 1) + 2 <= n) m++;
    const W = 2 * m + 1, open = new Uint8Array(W * W), seen = new Uint8Array(m * m), stack = [[0, 0]];
    seen[0] = 1; open[W + 1] = 1;
    while (stack.length) {
      const [x, y] = stack[stack.length - 1];
      const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [x + dx, y + dy]).filter(([a, b]) => a >= 0 && b >= 0 && a < m && b < m && !seen[a + b * m]);
      if (!nb.length) { stack.pop(); continue; }
      const [a, b] = nb[Math.floor(rng() * nb.length)];
      seen[a + b * m] = 1; open[(2 * a + 1) + (2 * b + 1) * W] = 1; open[(x + a + 1) + (y + b + 1) * W] = 1;
      stack.push([a, b]);
    }
    open[1] = 1; open[(W - 2) + (W - 1) * W] = 1; // entrance and exit
    const d = c * 0.62 * s, out = [];
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if (!open[x + y * W]) out.push(C((x - m) * d, 0, (y - m) * d));
    return pickEven(out, n);
  },
  city(n, s, c, rng, ex) { // blocks of 3x3 lots separated by streets; heights are a power law
    const per = 3, d = c * s, side = Math.ceil(Math.sqrt(n)), out = [];
    const pos = i => i + Math.floor(i / per) * 0.9; // a street every `per` lots
    const half = pos(side - 1) / 2;
    for (let i = 0; i < n; i++) {
      const gx = i % side, gz = Math.floor(i / side);
      const cx = pos(gx) - half, cz = pos(gz) - half, dist = Math.hypot(cx, cz) / (half + 1);
      const h = 1 + (rng() ** 2) * 12 * Math.max(0.15, 1.2 - dist) + Math.max(0, 1 - dist) * 4;
      out.push(composeNU(cx * d, (h - 1) * ex.y, cz * d, Q0, 1, Math.max(0.5, h), 1));
    }
    return out;
  },
  gears(n, s, c) { // a zig-zag train of touching gears, alternating big/small, upright facing +Z
    const out = []; let x = 0, y = 0, prevR = 0;
    for (let i = 0; i < n; i++) {
      const big = i % 2 === 0, sc = big ? 1.6 : 1, R = c * 0.42 * sc * s;
      if (i) { const a = (i % 4 === 1 ? 0.5 : i % 4 === 3 ? -0.5 : 0); const dist = (R + prevR) * 0.93; x += Math.cos(a) * dist; y += Math.sin(a) * dist; }
      out.push(C(x, y, 0, quatEuler(0, 0, (i % 2) * Math.PI / 12), sc));
      prevR = R;
    }
    const cx = x / 2; for (const m of out) m[12] -= cx;
    return out;
  },
  solar(n, s, c, rng) {
    const out = [C(0, 0, 0, Q0, Math.min(6, 2 + Math.sqrt(n) * 0.3))];
    let r = c * 3 * s;
    for (let i = 1; i < n; i++) {
      const a = rng() * TAU, sc = 0.4 + rng() * 1.1;
      out.push(C(Math.cos(a) * r, (rng() - 0.5) * c * 0.3, Math.sin(a) * r, quatEuler(0, -a, 0.4 * (rng() - 0.5)), sc));
      r += c * (0.8 + sc * 0.9) * s;
    }
    return out;
  },
  atom(n, s, c, rng) {
    const nucleus = Math.max(1, Math.round(n * 0.3)), out = [], R = c * (2 + Math.sqrt(n) * 0.5) * s;
    for (let i = 0; i < nucleus; i++) { const y = 1 - 2 * (i + 0.5) / nucleus, rr = Math.sqrt(1 - y * y), a = i * GOLDEN, k = c * 0.35 * Math.cbrt(nucleus) * s; out.push(C(Math.cos(a) * rr * k, y * k, Math.sin(a) * rr * k)); }
    const tilts = [[0, 0], [1.1, 0.4], [-1.1, -0.4]];
    for (let i = nucleus; i < n; i++) {
      const o = (i - nucleus) % 3, t = Math.floor((i - nucleus) / 3) / Math.ceil((n - nucleus) / 3) * TAU + o;
      let x = Math.cos(t) * R, y = 0, z = Math.sin(t) * R;
      const [ax, az] = tilts[o];
      [y, z] = [y * Math.cos(ax) - z * Math.sin(ax), y * Math.sin(ax) + z * Math.cos(ax)];
      [x, y] = [x * Math.cos(az) - y * Math.sin(az), x * Math.sin(az) + y * Math.cos(az)];
      out.push(C(x, y, z, Q0, 0.6));
    }
    return out;
  },
  dna(n, s, c) {
    const R = c * 1.3 * s, rise = c * 0.45 * s;
    return Array.from({ length: n }, (_, i) => {
      const k = Math.floor(i / 2), a = k * 0.5 + (i % 2) * Math.PI;
      return C(Math.cos(a) * R, k * rise, Math.sin(a) * R, quatEuler(0, -a, 0));
    });
  },
  dragon(n, s, c) {
    let turns = [];
    while (turns.length + 1 < n) turns = [...turns, 1, ...turns.slice().reverse().map(t => -t)];
    let x = 0, z = 0, dir = 0; const d = c * s, pts = [[0, 0, 0]];
    for (const t of turns) { x += [1, 0, -1, 0][dir] * d; z += [0, 1, 0, -1][dir] * d; pts.push([x, 0, z]); dir = (dir + t + 4) % 4; if (pts.length >= n) break; }
    while (pts.length < n) { x += [1, 0, -1, 0][dir] * d; z += [0, 1, 0, -1][dir] * d; pts.push([x, 0, z]); }
    return along(fit(pts, d * Math.sqrt(n) * 1.1));
  },
  hilbert(n, s, c) { // 3D Hilbert curve via the Skilling transpose algorithm
    let order = 1; while (8 ** order < n && order < 6) order++;
    const N = 8 ** order, d = c * s, half = (2 ** order - 1) / 2, pts = [];
    for (let i = 0; i < N; i++) {
      // index -> transposed form
      const X = [0, 0, 0];
      for (let b = 0; b < order; b++) for (let a = 0; a < 3; a++) X[a] |= ((i >> (3 * b + 2 - a)) & 1) << b;
      // Gray decode + undo excess work (Skilling, "Programming the Hilbert curve", 2004)
      const Nb = 2 << (order - 1);
      let t = X[2] >> 1;
      for (let a = 2; a > 0; a--) X[a] ^= X[a - 1];
      X[0] ^= t;
      for (let Q = 2; Q !== Nb; Q <<= 1) {
        const P = Q - 1;
        for (let a = 2; a >= 0; a--) {
          if (X[a] & Q) X[0] ^= P;
          else { t = (X[0] ^ X[a]) & P; X[0] ^= t; X[a] ^= t; }
        }
      }
      pts.push([(X[0] - half) * d, (X[1] - half) * d, (X[2] - half) * d]);
    }
    return pts.slice(0, n).map(p => C(p[0], p[1], p[2]));
  },
  lorenz(n, s, c) {
    let x = 0.1, y = 0, z = 0; const dt = 0.005, pts = [];
    const steps = Math.max(n, 6000);
    for (let i = 0; i < steps + 500; i++) {
      const dx = 10 * (y - x), dy = x * (28 - z) - y, dz = x * y - 8 / 3 * z;
      x += dx * dt; y += dy * dt; z += dz * dt;
      if (i >= 500) pts.push([x, z - 25, y]);
    }
    return along(fit(resample(pts, n), c * Math.sqrt(n) * 0.35 * s + c * 4, true));
  },
  koch(n, s, c) {
    let pts = [0, 1, 2].map(i => [Math.cos(i / 3 * TAU + Math.PI / 2), 0, Math.sin(i / 3 * TAU + Math.PI / 2)]);
    pts.push(pts[0]);
    while (pts.length < n * 2 && pts.length < 2e5) {
      const next = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, , az] = pts[i], [bx, , bz] = pts[i + 1];
        const dx = (bx - ax) / 3, dz = (bz - az) / 3;
        const p1 = [ax + dx, 0, az + dz], p2 = [ax + 2 * dx, 0, az + 2 * dz];
        const peak = [p1[0] + dx * 0.5 + dz * Math.sqrt(3) / 2, 0, p1[2] + dz * 0.5 - dx * Math.sqrt(3) / 2];
        next.push(pts[i], p1, peak, p2);
      }
      next.push(pts[pts.length - 1]); pts = next;
    }
    return along(fit(resample(pts, n + 1).slice(0, n), c * Math.max(4, n / 8) * s));
  },
  stairs(n, s, c) {
    const R = c * 1.6 * s;
    return Array.from({ length: n }, (_, i) => { const a = i * 0.42; return C(Math.cos(a) * R, i * c * 0.32 * s, Math.sin(a) * R, quatEuler(0, -a, 0)); });
  },
  cylinder(n, s, c) {
    const around = Math.max(6, Math.round(Math.sqrt(n * 2.5))), rows = Math.ceil(n / around);
    const R = Math.max(c, c * around / TAU) * s;
    return Array.from({ length: n }, (_, i) => {
      const a = (i % around + (Math.floor(i / around) % 2) * 0.5) / around * TAU, y = (Math.floor(i / around) - (rows - 1) / 2) * c * s * 0.9;
      return C(Math.cos(a) * R, y, Math.sin(a) * R, quatUpTo(Math.cos(a), 0, Math.sin(a)));
    });
  },
  ripple(n, s, c) {
    const out = [C(0, c * 0.6, 0)];
    for (let ring = 1; out.length < n; ring++) {
      const r = ring * c * s, k = Math.max(6, Math.round(ring * 6.28));
      for (let j = 0; j < k && out.length < n; j++) { const a = j / k * TAU; out.push(C(Math.cos(a) * r, Math.cos(ring * 0.9) * c * 0.6 * Math.exp(-ring * 0.08), Math.sin(a) * r, quatEuler(0, -a, 0))); }
    }
    return out;
  },
  arch(n, s, c) {
    const W = Math.max(c * n / 3, c * 3) * s, a = W / 4;
    const pts = Array.from({ length: 200 }, (_, i) => { const x = (i / 199 - 0.5) * W; return [x, a * Math.cosh(W / 2 / a) - a * Math.cosh(x / a), 0]; });
    const r = resample(pts, n);
    return r.map((p, i) => { const q = r[Math.min(i + 1, n - 1)], o = r[Math.max(i - 1, 0)]; return C(p[0], p[1], p[2], quatEuler(0, 0, Math.atan2(q[1] - o[1], q[0] - o[0]))); });
  },
  fountain(n, s, c) {
    const jets = 12, per = Math.ceil(n / jets), H = c * Math.max(3, Math.sqrt(n) * 0.5) * s;
    return Array.from({ length: n }, (_, i) => {
      const j = i % jets, t = Math.floor(i / jets) / per, a = j / jets * TAU;
      const r = t * H * 0.9, y = 4 * H * t * (1 - t);
      return C(Math.cos(a) * r, y, Math.sin(a) * r, quatEuler(0, -a, 0), 1 - t * 0.5);
    });
  },
  burst(n, s, c) {
    const rays = Math.max(8, Math.round(Math.sqrt(n) * 1.3)), per = Math.ceil(n / rays), R = c * Math.max(3, per * 0.9) * s;
    return Array.from({ length: n }, (_, i) => {
      const k = i % rays, t = (Math.floor(i / rays) + 1) / per;
      const y = 1 - 2 * (k + 0.5) / rays, rr = Math.sqrt(1 - y * y), a = k * GOLDEN;
      const nx = Math.cos(a) * rr, nz = Math.sin(a) * rr;
      return C(nx * R * t, y * R * t, nz * R * t, quatUpTo(nx, y, nz), 1.1 - t * 0.7);
    });
  },
};

/* ------------------------------------------------------------ modifiers: (?<base_mod_mod>…) */
const MODS = {
  jitter: (ms, rng) => ms.map(M => mul(M, C(0, 0, 0, quatEuler((rng() - 0.5) * 0.7, rng() * TAU, (rng() - 0.5) * 0.7), 0.75 + rng() * 0.5))),
  wild: (ms, rng) => ms.map(M => mul(M, C(0, 0, 0, quatEuler(rng() * TAU, rng() * TAU, rng() * TAU), 0.5 + rng())))  ,
  grow: ms => ms.map((M, i) => mul(M, C(0, 0, 0, Q0, 0.3 + 1.2 * i / Math.max(1, ms.length - 1)))),
  shrink: ms => ms.map((M, i) => mul(M, C(0, 0, 0, Q0, 1.5 - 1.2 * i / Math.max(1, ms.length - 1)))),
  flat: ms => ms.map(M => { const m = M.slice(); m[13] = 0; return m; }),
  upright: ms => ms.map(M => {
    const m = new Float64Array(16), sx = Math.hypot(M[0], M[1], M[2]), sy = Math.hypot(M[4], M[5], M[6]), sz = Math.hypot(M[8], M[9], M[10]);
    m[0] = sx; m[5] = sy; m[10] = sz; m[12] = M[12]; m[13] = M[13]; m[14] = M[14]; m[15] = 1; return m;
  }),
};
// mirror: P·M·P with P = diag(-1,1,1). The *pose* is reflected, the shape is not (a true reflection would flip
// triangle winding, and an InstancedMesh has one winding for all its instances).
const mirrorOf = M => { const m = M.slice(); for (const i of [1, 2, 3, 4, 8, 12]) m[i] = -m[i]; return m; };

/** Wrap the base LAYOUT_FNS: adds the extra layouts and resolves `base_mod_mod` names on the fly. */
export function withExtraLayouts(base) {
  Object.assign(base, EXTRA_LAYOUT_FNS);
  return new Proxy(base, {
    get(target, name) {
      if (typeof name !== 'string' || name in target || !name.includes('_')) return target[name];
      const [b, ...mods] = name.split('_');
      const fn = target[b];
      if (!fn) return undefined;
      return (n, s, c, rng, ex) => {
        let count = n;
        for (const m of mods) {
          if (m === 'mirror') count = Math.ceil(count / 2);
          else if (/^sym\d+$/.test(m)) count = Math.ceil(count / +m.slice(3));
        }
        let ms = fn(count, s, c, rng, ex);
        // when mirroring / rotating, first move the original to the +X side so the copies do not overlap
        const toPlusX = () => {
          let minX = Infinity; for (const M of ms) minX = Math.min(minX, M[12]);
          const dx = c * 0.6 - minX; ms = ms.map(M => { const k = M.slice(); k[12] += dx; return k; });
        };
        for (const m of mods) {
          if (m === 'mirror') {
            toPlusX();
            ms = [...ms, ...ms.map(mirrorOf).reverse()]; // out and back: a curve through them stays continuous
          } else if (/^sym\d+$/.test(m)) {
            toPlusX();
            const k = +m.slice(3), out = [];
            for (let j = 0; j < k; j++) for (const M of ms) out.push(mul(C(0, 0, 0, quatEuler(0, j / k * TAU, 0)), M));
            ms = out;
          } else ms = MODS[m](ms, rng);
        }
        return ms.slice(0, n);
      };
    },
  });
}

/** True if the layout (ignoring _mods) should be spaced by the item's largest 3D extent. */
export const isSolidExtraLayout = name => EXTRA_SOLID_LAYOUTS.includes(name.split('_')[0]);
