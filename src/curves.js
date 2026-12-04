// Curves through copies. Pure JS (no three.js).
//
//   (?>…)  atomic group       -> a smooth tube (CatmullRom) through everything the group produced, in order
//   (?|…)  branch-reset group -> a fat screen-space line through the same points (a pipe is a line)
//
// The compiler turns the points into a "curve item" that travels through layouts, classes and motions like any
// other instance; finalize() collects them into ONE draw per (kind, material, motions) key: all tubes that share a
// material are merged into a single geometry in the runtime. One draw call, however many strings of pearls.

const len3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const colScale = M => Math.cbrt(Math.abs(
  M[0] * (M[5] * M[10] - M[6] * M[9]) - M[4] * (M[1] * M[10] - M[2] * M[9]) + M[8] * (M[1] * M[6] - M[2] * M[5])))
  || 1;

/** Build the curve payload for the items a connecting group produced. Returns null if fewer than 2 points. */
export function makeCurve(items, kind) {
  const anchors = items.filter(it => !it.bg && !it.curve);
  if (anchors.length < 2) return null;
  const pts = anchors.map(it => [it.M[12], it.M[13], it.M[14]]);
  const segs = []; for (let i = 1; i < pts.length; i++) segs.push(len3(pts[i], pts[i - 1]));
  const sorted = segs.slice().sort((a, b) => a - b), med = sorted[sorted.length >> 1] || 1;
  // closed if the last copy sits about one step away from the first (rings, hearts, knots, roses…)
  const closed = pts.length > 3 && len3(pts[0], pts[pts.length - 1]) < med * 1.6;
  const scales = anchors.map(it => colScale(it.M)).sort((a, b) => a - b);
  const radius = Math.min(med * 0.25, 0.12 * scales[scales.length >> 1]);
  return { kind, pts, closed, radius, anchors, perPoint: false };
}

/** Collect curve items (already transformed by finalize's M) into draws. Mutates nothing it does not own. */
export function curveDraws(curveItems, defaultColor) {
  const map = new Map();
  for (const it of curveItems) {
    const m = it.m ?? {};
    const mat = { glow: !!m.glow, metal: !!m.metal, glass: !!m.glass, wire: !!(m.wire || it.wire), flat: !!m.flat, shader: m.shader ?? null };
    const key = ['curve:' + it.curve.kind, mat.glow, mat.metal, mat.glass, mat.wire, mat.flat, mat.shader, it.mo.map(x => x.name + x.speed).join(',')].join('|');
    let d = map.get(key);
    if (!d) map.set(key, d = { key, geom: 'curve:' + it.curve.kind, mat, motions: it.mo, list: [] });
    const M = it.M, s = colScale(M);
    const pts = new Float32Array(it.curve.pts.length * 3);
    it.curve.pts.forEach(([x, y, z], i) => pts.set([
      M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]], i * 3));
    const base = it.c ?? defaultColor;
    const colors = new Float32Array(pts.length);
    it.curve.anchors.forEach((a, i) => colors.set(it.curve.perPoint && a.c ? a.c : base, i * 3));
    d.list.push({ pts, colors, closed: it.curve.closed, radius: it.curve.radius * s });
  }
  const draws = [];
  for (const d of map.values()) {
    const tube = d.geom === 'curve:tube';
    let tris = 0;
    for (const c of d.list) tris += tube ? 2 * 8 * tubularSegments(c.pts.length / 3) : 2 * lineSamples(c.pts.length / 3);
    const ident = new Float32Array(16); ident[0] = ident[5] = ident[10] = ident[15] = 1;
    draws.push({ key: d.key, geom: d.geom, detail: 'hi', mat: d.mat, motions: d.motions, bg: false, count: 1, triangles: tris,
      matrices: ident, colors: new Float32Array([1, 1, 1]), curves: d.list });
  }
  return draws;
}

/** Tube resolution for a curve through `n` points (shared by the compiler's triangle estimate and the runtime). */
export const tubularSegments = n => Math.min(4000, Math.max(48, Math.round(n * 6)));
// Fat lines are drawn through extra samples of the same CatmullRom curve so they bend as smoothly as the tubes.
export const lineSamples = n => Math.min(8000, Math.max(32, n * 6));

/** Paint a fresh curve item with the class of the term that created it (called right after the class is applied). */
export function paintCurve(item, cls) {
  if (!cls) return;
  const mat = { glow: cls.glow, metal: cls.metal, glass: cls.glass, wire: cls.wire, flat: cls.flat, shader: cls.shader };
  if (mat.glow || mat.metal || mat.glass || mat.wire || mat.flat || mat.shader) item.m = mat;
  if (cls.mode === 'gradient') item.curve = { ...item.curve, perPoint: true };
  else if (cls.mode) item.c = cls.colors[0];
}
