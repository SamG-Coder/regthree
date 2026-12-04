// RegThree runtime: named geometries (\N{…}) and curves through copies ((?>…) tubes, (?|…) fat lines).
// Every factory returns a unit-sized (fits a 1×1×1 box), centered BufferGeometry, cached by runtime.js per
// shape+detail exactly like the built-in shapes. Nothing here is per-instance.
import * as THREE from 'three';
import { ParametricGeometry } from 'three/addons/geometries/ParametricGeometry.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import * as CurveExtras from 'three/addons/curves/CurveExtras.js';
import { tubularSegments, lineSamples } from '../curves.js';

const { PI, cos, sin, cosh, log, tan, exp } = Math;
const TAU = PI * 2;

/* ------------------------------------------------------------ helpers */
function unit(g) { // center, fit in a unit box, smooth normals
  g.center(); g.computeBoundingBox();
  const b = g.boundingBox, m = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) || 1;
  g.scale(1 / m, 1 / m, 1 / m); g.computeVertexNormals();
  return g;
}
const faceted = g => { const n = g.index ? g.toNonIndexed() : g; n.computeVertexNormals(); return n; };
/** Open surfaces (Möbius, bowls…) would be invisible from behind with FrontSide materials, and the material is
 * shared by every instance of every shape. So instead of DoubleSide, glue a reversed copy onto the back. */
function twoSided(g) {
  const a = g.index ? g.toNonIndexed() : g.clone();
  a.deleteAttribute('uv');
  const b = a.clone();
  const p = b.attributes.position, n = b.attributes.normal;
  for (let i = 0; i < p.count; i += 3) { // swap vertices 1 and 2 of each triangle, flip normals
    for (const attr of [p, n]) {
      const x = attr.getX(i + 1), y = attr.getY(i + 1), z = attr.getZ(i + 1);
      attr.setXYZ(i + 1, attr.getX(i + 2), attr.getY(i + 2), attr.getZ(i + 2)); attr.setXYZ(i + 2, x, y, z);
    }
  }
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  return mergeGeometries([a, b]);
}
function seeded(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function poly(pts) { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s; }
const extrude = (shape, hi, depth = 0.35) => unit(new THREE.ExtrudeGeometry(shape, {
  depth, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: hi ? 3 : 1, curveSegments: hi ? 16 : 5 }));
const lathe = (profile, hi, open = true) => {
  const g = unit(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), hi ? 32 : 10));
  return open ? twoSided(g) : g;
};
const param = (fn, slices, stacks, open = true) => {
  const g = unit(new ParametricGeometry(fn, slices, stacks));
  return open ? twoSided(g) : g;
};
const hs = (hi, a, b) => (hi ? a : b);

/** Rebuild every edge of a polyhedron as a thin box strut; merged, so a whole cage is still one geometry. */
function struts(base, thick = 0.045) {
  const e = new THREE.EdgesGeometry(base), p = e.attributes.position, parts = [];
  const A = new THREE.Vector3(), B = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
  for (let i = 0; i < p.count; i += 2) {
    A.fromBufferAttribute(p, i); B.fromBufferAttribute(p, i + 1);
    const len = A.distanceTo(B);
    const box = new THREE.BoxGeometry(thick, len + thick, thick);
    q.setFromUnitVectors(up, B.clone().sub(A).normalize());
    box.applyQuaternion(q); box.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
    parts.push(box);
  }
  e.dispose(); base.dispose();
  return unit(mergeGeometries(parts));
}

/** A pentagonal trapezohedron: the real d10, through the real PolyhedronGeometry. */
function d10() {
  const v = [0, 1, 0, 0, -1, 0];
  for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; v.push(cos(a), 0.11, sin(a)); }
  for (let k = 0; k < 5; k++) { const a = (k + 0.5) / 5 * TAU; v.push(cos(a), -0.11, sin(a)); }
  const U = k => 2 + (k % 5), L = k => 7 + (k % 5), idx = [];
  for (let k = 0; k < 5; k++) idx.push(0, U(k), L(k), 0, L(k), U(k + 1), 1, L(k), U(k + 1), 1, U(k + 1), L(k + 1));
  // orient every triangle outward (the sphere's center is inside, so dot(normal, centroid) must be > 0)
  const P = i => new THREE.Vector3(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]);
  for (let t = 0; t < idx.length; t += 3) {
    const a = P(idx[t]), b = P(idx[t + 1]), c = P(idx[t + 2]);
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    if (n.dot(a.add(b).add(c)) < 0) [idx[t + 1], idx[t + 2]] = [idx[t + 2], idx[t + 1]];
  }
  return faceted(unit(new THREE.PolyhedronGeometry(v, idx, 0.6, 0)));
}

function tubeAlong(curve, hi, closed = true) {
  const pts = curve.getPoints(64), box = new THREE.Box3().setFromPoints(pts), size = box.getSize(new THREE.Vector3());
  const r = Math.max(size.x, size.y, size.z) * 0.045;
  return unit(new THREE.TubeGeometry(curve, hs(hi, 256, 64), r, hs(hi, 8, 4), closed));
}

/* ------------------------------------------------------------ the factories (key = geometry name in the plan) */
export const EXTRA_GEOMS = {
  tetra: () => faceted(unit(new THREE.TetrahedronGeometry(0.6, 0))),
  d4: () => faceted(unit(new THREE.TetrahedronGeometry(0.6, 0))),
  d6: hi => unit(new RoundedBoxGeometry(1, 1, 1, hs(hi, 3, 1), 0.12)),
  d8: () => faceted(unit(new THREE.OctahedronGeometry(0.6, 0))),
  d10,
  d12: () => faceted(unit(new THREE.DodecahedronGeometry(0.6, 0))),
  d20: () => faceted(unit(new THREE.IcosahedronGeometry(0.6, 0))),
  geodesic: hi => faceted(unit(new THREE.IcosahedronGeometry(0.6, hs(hi, 2, 1)))),
  circle: hi => unit(new THREE.CircleGeometry(0.5, hs(hi, 48, 16)).rotateX(-PI / 2)),
  annulus: hi => unit(new THREE.RingGeometry(0.3, 0.5, hs(hi, 48, 16)).rotateX(-PI / 2)),
  roundbox: hi => unit(new RoundedBoxGeometry(1, 1, 1, hs(hi, 3, 1), 0.2)),
  rock: () => {
    const r = seeded(0x5ec0c), pts = [];
    for (let i = 0; i < 40; i++) {
      const y = 1 - 2 * (i + 0.5) / 40, rr = Math.sqrt(1 - y * y), a = i * 2.39996;
      const k = 0.75 + r() * 0.45;
      pts.push(new THREE.Vector3(cos(a) * rr * k * 1.2, y * k * 0.8, sin(a) * rr * k));
    }
    return faceted(unit(new ConvexGeometry(pts)));
  },
  crystal: () => {
    const pts = [new THREE.Vector3(0, 1.6, 0), new THREE.Vector3(0, -0.9, 0)];
    for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; pts.push(new THREE.Vector3(cos(a) * 0.4, 0.9, sin(a) * 0.4), new THREE.Vector3(cos(a) * 0.42, -0.4, sin(a) * 0.42)); }
    return faceted(unit(new ConvexGeometry(pts)));
  },
  gem: () => faceted(unit(new THREE.LatheGeometry([[0, -0.6], [0.7, 0.1], [0.55, 0.3], [0, 0.32]].map(([x, y]) => new THREE.Vector2(x, y)), 8))),
  klein: hi => param((u, v, t) => {
    u *= TAU; v *= TAU; let x, z;
    if (u < PI) { x = 3 * cos(u) * (1 + sin(u)) + 2 * (1 - cos(u) / 2) * cos(u) * cos(v); z = -8 * sin(u) - 2 * (1 - cos(u) / 2) * sin(u) * cos(v); }
    else { x = 3 * cos(u) * (1 + sin(u)) + 2 * (1 - cos(u) / 2) * cos(v + PI); z = -8 * sin(u); }
    t.set(x, -z, -2 * (1 - cos(u) / 2) * sin(v));
  }, hs(hi, 64, 24), hs(hi, 24, 12)),
  mobius: hi => param((u, v, t) => {
    u *= TAU; v = v * 2 - 1;
    t.set((1 + v / 2 * cos(u / 2)) * cos(u), v / 2 * sin(u / 2), (1 + v / 2 * cos(u / 2)) * sin(u));
  }, hs(hi, 80, 24), hs(hi, 8, 3)),
  shell: hi => param((u, v, t) => {
    u *= 6 * PI; v *= TAU;
    const e1 = exp(u / (6 * PI)), c2 = cos(v / 2) ** 2;
    t.set(2 * (1 - e1) * cos(u) * c2, 1 - exp(u / (3 * PI)) - sin(v) + e1 * sin(v), 2 * (-1 + e1) * sin(u) * c2);
  }, hs(hi, 96, 24), hs(hi, 24, 10)),
  dini: hi => param((u, v, t) => {
    u *= 4 * PI; v = 0.02 + v * 1.6;
    t.set(cos(u) * sin(v), cos(v) + log(tan(v / 2)) + 0.2 * u, sin(u) * sin(v));
  }, hs(hi, 96, 24), hs(hi, 24, 10)),
  enneper: hi => param((u, v, t) => {
    u = u * 4 - 2; v = v * 4 - 2;
    t.set(u - u ** 3 / 3 + u * v * v, u * u - v * v, v - v ** 3 / 3 + v * u * u);
  }, hs(hi, 40, 16), hs(hi, 40, 16)),
  catenoid: hi => param((u, v, t) => {
    u *= TAU; v = v * 2 - 1;
    t.set(cosh(v) * cos(u), v, cosh(v) * sin(u));
  }, hs(hi, 48, 16), hs(hi, 16, 6)),
  helicoid: hi => param((u, v, t) => {
    u *= 3 * PI; v = v * 2 - 1;
    t.set(v * cos(u), 0.25 * u, v * sin(u));
  }, hs(hi, 96, 24), hs(hi, 8, 4)),
  torusknot: hi => unit(new THREE.TorusKnotGeometry(0.4, 0.07, hs(hi, 192, 64), hs(hi, 8, 4), 3, 7)),
  arrow: hi => extrude(poly([[-1, -0.2], [0.3, -0.2], [0.3, -0.5], [1, 0], [0.3, 0.5], [0.3, 0.2], [-1, 0.2]]), hi, 0.3),
  moon: hi => {
    const s = new THREE.Shape();
    s.absarc(0, 0, 1, 1.008, TAU - 1.008, false);
    s.absarc(0.45, 0, 0.85, TAU - 1.4726, 1.4726, true);
    return extrude(s, hi, 0.35);
  },
  bolt: hi => extrude(poly([[0.2, 1], [-0.45, 0.05], [-0.02, 0.05], [-0.25, -1], [0.45, 0.15], [0.05, 0.15], [0.35, 1]]), hi, 0.25),
  drop: hi => {
    const s = new THREE.Shape(); s.moveTo(0, 1); s.absarc(0, -0.3, 0.6, 0.55, PI - 0.55, true); s.closePath();
    return extrude(s, hi, 0.5);
  },
  hexagon: () => unit(new THREE.CylinderGeometry(1, 1, 0.3, 6)),
  house: hi => extrude(poly([[-1, -1], [1, -1], [1, 0.3], [0, 1.2], [-1, 0.3]]), hi, 1.4),
  'lathe:vase': hi => lathe([[0, 0], [0.5, 0], [0.6, 0.1], [0.75, 0.5], [0.7, 0.9], [0.45, 1.3], [0.32, 1.6], [0.38, 1.85], [0.45, 1.95], [0.42, 1.97], [0.3, 1.9]], hi),
  'lathe:pawn': hi => lathe([[0, 0], [0.6, 0], [0.6, 0.12], [0.45, 0.2], [0.3, 0.35], [0.22, 0.8], [0.38, 0.9], [0.2, 0.98], [0.32, 1.15], [0.34, 1.3], [0.28, 1.45], [0.15, 1.53], [0, 1.55]], hi, false),
  'lathe:pin': hi => lathe([[0, 0], [0.2, 0], [0.33, 0.3], [0.38, 0.6], [0.33, 0.95], [0.18, 1.35], [0.14, 1.5], [0.17, 1.7], [0.19, 1.85], [0.14, 1.97], [0, 2]], hi, false),
  'lathe:bowl': hi => lathe([[0, 0], [0.4, 0], [0.45, 0.03], [0.8, 0.3], [1, 0.6], [0.95, 0.62], [0.75, 0.33], [0.4, 0.08], [0, 0.08]], hi),
  'lathe:goblet': hi => lathe([[0, 0], [0.5, 0], [0.5, 0.05], [0.08, 0.12], [0.06, 0.8], [0.15, 0.9], [0.45, 1.1], [0.55, 1.5], [0.52, 1.52], [0.42, 1.12], [0, 0.95]], hi),
  'lathe:bell': hi => lathe([[0, 1.3], [0.12, 1.3], [0.2, 1.2], [0.45, 1.05], [0.55, 0.6], [0.7, 0.2], [0.85, 0], [0.8, 0], [0.6, 0.15], [0.45, 0.55], [0.35, 0.95], [0, 1.0]], hi),
  'lathe:mushroom': hi => lathe([[0, 0], [0.18, 0], [0.15, 0.5], [0.15, 0.6], [0.6, 0.6], [0.65, 0.7], [0.55, 0.9], [0.3, 1.05], [0, 1.1]], hi, false),
  'lathe:bottle': hi => lathe([[0, 0], [0.4, 0], [0.42, 0.05], [0.42, 0.9], [0.38, 1.05], [0.15, 1.25], [0.13, 1.6], [0.16, 1.62], [0.16, 1.68], [0, 1.68]], hi, false),
  'tube:trefoil': hi => tubeAlong(new CurveExtras.TrefoilKnot(), hi),
  'tube:granny': hi => tubeAlong(new CurveExtras.GrannyKnot(), hi),
  'tube:heart': hi => tubeAlong(new CurveExtras.HeartCurve(), hi),
  'tube:viviani': hi => tubeAlong(new CurveExtras.VivianiCurve(), hi),
  'tube:spring': hi => tubeAlong(new CurveExtras.HelixCurve(), hi, false),
  'tube:cinquefoil': hi => tubeAlong(new CurveExtras.CinquefoilKnot(), hi),
  'tube:figure8': hi => tubeAlong(new CurveExtras.FigureEightPolynomialKnot(), hi),
  'tube:decorated': hi => tubeAlong(new CurveExtras.DecoratedTorusKnot4a(), hi),
  'edges:box': () => struts(new THREE.BoxGeometry(1, 1, 1)),
  'edges:tetra': () => struts(new THREE.TetrahedronGeometry(0.6)),
  'edges:octa': () => struts(new THREE.OctahedronGeometry(0.6)),
  'edges:dodeca': () => struts(new THREE.DodecahedronGeometry(0.6)),
  'edges:ico': () => struts(new THREE.IcosahedronGeometry(0.6)),
};

/* ------------------------------------------------------------ curves through copies */
const col = new THREE.Color();
const linear = (c, i) => col.setRGB(c[i * 3], c[i * 3 + 1], c[i * 3 + 2], THREE.SRGBColorSpace);
/** Color at arc-length parameter t, interpolated between the anchors the curve passes through. */
function colorAt(curve, colors, n, closed, t) {
  const u = curve.getUtoTmapping(t) * (closed ? n : n - 1);
  const i = Math.floor(u) % n, j = (i + 1) % n, f = u - Math.floor(u);
  const a = linear(colors, i).clone(), b = linear(colors, closed ? j : Math.min(j, n - 1));
  return a.lerp(b, f);
}
function catmull(c) {
  const n = c.pts.length / 3, v = [];
  for (let i = 0; i < n; i++) v.push(new THREE.Vector3(c.pts[i * 3], c.pts[i * 3 + 1], c.pts[i * 3 + 2]));
  return { n, curve: new THREE.CatmullRomCurve3(v, c.closed, 'centripetal') };
}

/** Build the Object3D for a curve draw (d.curves). `rt` is the RegThree instance (for materials). */
export function buildCurveObject(d, rt) {
  if (d.geom === 'curve:line') {
    const pos = [], cols = [];
    for (const c of d.curves) {
      const { n, curve } = catmull(c), S = lineSamples(n);
      let prev = null, prevC = null;
      for (let k = 0; k <= S; k++) {
        const t = k / S, p = curve.getPointAt(Math.min(t, 1)), cc = colorAt(curve, c.colors, n, c.closed, Math.min(t, 0.999999));
        if (prev) { pos.push(prev.x, prev.y, prev.z, p.x, p.y, p.z); cols.push(prevC.r, prevC.g, prevC.b, cc.r, cc.g, cc.b); }
        prev = p; prevC = cc;
      }
    }
    const g = new LineSegmentsGeometry(); g.setPositions(pos); g.setColors(cols);
    const m = new LineMaterial({ color: 0xffffff, linewidth: d.mat.glow ? 5 : 3, vertexColors: true, worldUnits: false,
      transparent: d.mat.glass, opacity: d.mat.glass ? 0.4 : 1 });
    const line = new LineSegments2(g, m);
    line.computeLineDistances?.();
    line.userData.ownGeometry = true; line.frustumCulled = false;
    return line;
  }
  // tubes: one TubeGeometry per curve, vertex-colored, merged into ONE geometry, drawn as a single-instance
  // InstancedMesh so the regular material path (motions, shaders, glow…) applies unchanged.
  const parts = [];
  for (const c of d.curves) {
    const { n, curve } = catmull(c), segs = tubularSegments(n), radial = 8;
    const g = new THREE.TubeGeometry(curve, segs, Math.max(0.01, c.radius), radial, c.closed);
    const cols = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i <= segs; i++) {
      const cc = colorAt(curve, c.colors, n, c.closed, Math.min(i / segs, 0.999999));
      for (let j = 0; j <= radial; j++) cols.set([cc.r, cc.g, cc.b], (i * (radial + 1) + j) * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    parts.push(g);
  }
  const geo = parts.length === 1 ? parts[0] : mergeGeometries(parts);
  if (parts.length > 1) for (const p of parts) p.dispose();
  const mat = rt.material(d);
  if (mat.isMeshStandardMaterial) mat.vertexColors = true;
  const mesh = new THREE.InstancedMesh(geo, mat, 1);
  mesh.setMatrixAt(0, new THREE.Matrix4());
  const first = mat.isMeshStandardMaterial ? new THREE.Color(1, 1, 1) : linear(d.curves[0].colors, 0).clone();
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array([first.r, first.g, first.b]), 3);
  mesh.userData.ownGeometry = true;
  if (d.motions.length || d.mat.shader) mesh.frustumCulled = false; else mesh.computeBoundingSphere();
  return mesh;
}
