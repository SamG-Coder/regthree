// Geometry, curve and layout vocabulary added by the "geometry, curves and layouts" pass.
// Pure data, no three.js: parse.js, compile.js, the CLI and the runtime all read this table.
//
//   \N{name}           a named geometry (PCRE "named character" syntax: \N{GREEK SMALL LETTER ALPHA})
//   \N{name:variant}   a named geometry with a variant (\N{lathe:vase}, \N{tube:granny}, \N{edges:dodeca})
//
// Every entry: tris = [hi, lo] triangles (measured from src/runtime/geometry.js), color = default color, about = one-line description.

export const NAMED_GEOMETRIES = {
  // ---- platonic & friends (dice!)
  tetra: { tris: [4, 4], color: '#ffbe0b', about: 'tetrahedron (the d4 without the pips)' },
  d4: { tris: [4, 4], color: '#ff006e', about: 'four-sided die = tetrahedron' },
  d6: { tris: [588, 108], color: '#f1faee', about: 'six-sided die = rounded box' },
  d8: { tris: [8, 8], color: '#3a86ff', about: 'eight-sided die = octahedron' },
  d10: { tris: [20, 20], color: '#8338ec', about: 'ten-sided die = pentagonal trapezohedron (a real PolyhedronGeometry)' },
  d12: { tris: [36, 36], color: '#06d6a0', about: 'twelve-sided die = dodecahedron' },
  d20: { tris: [20, 20], color: '#ef476f', about: 'twenty-sided die = icosahedron. Natural 20 not guaranteed' },
  geodesic: { tris: [180, 80], color: '#a0c4ff', about: 'faceted geodesic ball (icosahedron, detail 2, flat)' },
  // ---- flat things
  circle: { tris: [48, 16], color: '#e9edc9', about: 'flat disc facing up (CircleGeometry)' },
  annulus: { tris: [96, 32], color: '#ffd6a5', about: 'flat ring facing up (RingGeometry)' },
  // ---- addon geometries
  roundbox: { tris: [588, 108], color: '#ffadad', about: 'rounded box (RoundedBoxGeometry). Squishy-looking. Phone-shaped if scaled' },
  rock: { tris: [52, 52], color: '#9a8c98', about: 'convex hull of seeded random points (ConvexGeometry). It is a rock' },
  crystal: { tris: [24, 24], color: '#bdb2ff', about: 'convex hull of a stretched hexagonal bipyramid. Healing powers not included' },
  gem: { tris: [48, 48], color: '#72efdd', about: 'brilliant-cut gem: an 8-sided lathe, flat-shaded' },
  // ---- parametric surfaces (ParametricGeometry)
  klein: { tris: [6144, 1152], color: '#ff9f1c', about: 'Klein bottle. Holds no water. Holds all the water' },
  mobius: { tris: [2560, 288], color: '#2ec4b6', about: 'Möbius strip (one side, one edge, one draw call)' },
  shell: { tris: [9216, 960], color: '#ffcad4', about: 'seashell (logarithmic spiral surface)' },
  dini: { tris: [9216, 960], color: '#cdb4db', about: "Dini's surface: a twisted pseudosphere" },
  enneper: { tris: [6400, 1024], color: '#bde0fe', about: "Enneper's minimal surface (a saddle having a crisis)" },
  catenoid: { tris: [3072, 384], color: '#a2d2ff', about: 'catenoid: the soap film between two rings' },
  helicoid: { tris: [3072, 384], color: '#ffc8dd', about: 'helicoid: a spiral ramp, minimal surface' },
  torusknot: { tris: [3072, 512], color: '#ff70a6', about: '(3,7) torus knot, the extra-knotty cousin of \\k' },
  // ---- extruded 2D shapes (Shape + ExtrudeGeometry)
  arrow: { tris: [108, 52], color: '#ffd60a', about: 'extruded arrow pointing +X' },
  moon: { tris: [1048, 168], color: '#fff3b0', about: 'extruded crescent moon' },
  bolt: { tris: [108, 52], color: '#ffea00', about: 'extruded lightning bolt' },
  drop: { tris: [524, 84], color: '#4cc9f0', about: 'extruded water drop' },
  hexagon: { tris: [24, 24], color: '#90be6d', about: 'hexagonal prism lying flat, a tile. Pairs with (?<hexgrid>…)' },
  house: { tris: [76, 36], color: '#e76f51', about: 'extruded house silhouette (pentagon prism)' },
  // ---- lathe (LatheGeometry): spin a profile around Y
  'lathe:vase': { tris: [1280, 400], color: '#e07a5f', about: 'a vase' },
  'lathe:pawn': { tris: [768, 240], color: '#f4f1de', about: 'a chess pawn' },
  'lathe:pin': { tris: [640, 200], color: '#ffffff', about: 'a bowling pin' },
  'lathe:bowl': { tris: [1024, 320], color: '#81b29a', about: 'a bowl' },
  'lathe:goblet': { tris: [1280, 400], color: '#f2cc8f', about: 'a goblet' },
  'lathe:bell': { tris: [1408, 440], color: '#ffc94a', about: 'a bell' },
  'lathe:mushroom': { tris: [512, 160], color: '#ff595e', about: 'a mushroom (paint the cap with a class)' },
  'lathe:bottle': { tris: [576, 180], color: '#2a9d8f', about: 'a bottle (not a Klein one)' },
  // ---- tubes along famous curves (TubeGeometry + addons/curves/CurveExtras.js)
  'tube:trefoil': { tris: [4096, 512], color: '#f72585', about: 'tube along a trefoil knot' },
  'tube:granny': { tris: [4096, 512], color: '#b5179e', about: 'tube along a granny knot' },
  'tube:heart': { tris: [4096, 512], color: '#ff2e63', about: 'tube along a heart curve' },
  'tube:viviani': { tris: [4096, 512], color: '#7209b7', about: "tube along Viviani's curve" },
  'tube:spring': { tris: [4096, 512], color: '#c0c6cf', about: 'a spring (tube along a helix)' },
  'tube:cinquefoil': { tris: [4096, 512], color: '#4361ee', about: 'tube along a cinquefoil knot' },
  'tube:figure8': { tris: [4096, 512], color: '#4cc9f0', about: 'tube along a figure-eight knot' },
  'tube:decorated': { tris: [4096, 512], color: '#3a0ca3', about: 'tube along a decorated torus knot' },
  // ---- edges as struts (EdgesGeometry, every edge rebuilt as a thin box, merged into one geometry)
  'edges:box': { tris: [144, 144], color: '#e0e1dd', about: 'cube cage made of struts' },
  'edges:tetra': { tris: [72, 72], color: '#e0e1dd', about: 'tetrahedron cage' },
  'edges:octa': { tris: [144, 144], color: '#e0e1dd', about: 'octahedron cage' },
  'edges:dodeca': { tris: [360, 360], color: '#e0e1dd', about: 'dodecahedron cage' },
  'edges:ico': { tris: [360, 360], color: '#e0e1dd', about: 'icosahedron cage' },
};

// \N{lathe} = \N{lathe:vase} etc.
export const GEOMETRY_DEFAULT_VARIANT = { lathe: 'vase', tube: 'trefoil', edges: 'box' };

/** Resolve the text inside \N{…} to a geometry key, or null. */
export function resolveNamedGeometry(text) {
  const t = text.trim().toLowerCase();
  if (NAMED_GEOMETRIES[t]) return t;
  if (GEOMETRY_DEFAULT_VARIANT[t]) return `${t}:${GEOMETRY_DEFAULT_VARIANT[t]}`;
  return null;
}

// New layouts (implemented in src/layouts-extra.js). The value is the one-line description used by docs/CLI.
export const EXTRA_LAYOUTS = {
  hexgrid: 'hexagonal grid on the floor, grown in rings. Magic counts 7 19 37 61 91 127 169 217 271 331',
  poisson: 'Poisson-disc scatter on the floor: random, but nothing overlaps (Bridson)',
  voronoi: 'points on the walls of a Voronoi diagram on the floor (cells, cracks, giraffe)',
  torus: 'golden-angle points on a torus (donut) surface, oriented outward',
  mobius: 'a Möbius strip of instances (3 lanes), oriented by the surface normal',
  mandelbrot: 'points inside the Mandelbrot set, on the floor',
  julia: 'points on the Julia set boundary (inverse iteration, c = -0.8+0.156i), on the floor',
  plant: '3D L-system plant (bracketed turtle). Magic counts 6 30 150 750',
  fern: 'Barnsley fern (iterated function system), upright',
  menger: 'Menger sponge cubes. Magic counts 20 400 8000 160000',
  maze: 'walls of a seeded perfect maze, on the floor',
  city: 'city blocks: buildings with random heights (non-uniform scale!) and streets',
  gears: 'a gear train, upright: alternating big and small gears that touch',
  solar: 'a solar system: first copy is the sun (big), the rest orbit on widening rings',
  atom: 'a nucleus cluster plus electrons on three tilted orbits',
  dna: 'double helix: copies alternate between two strands (connect with (?>…) for a ladder)',
  dragon: 'Heighway dragon curve on the floor',
  hilbert: '3D Hilbert curve (a space-filling cube). Magic counts 8 64 512 4096 32768',
  lorenz: 'the Lorenz attractor (butterfly). Best with (?>…) or (?|…)',
  koch: 'Koch snowflake outline on the floor',
  stairs: 'spiral staircase',
  cylinder: 'grid wrapped around a vertical cylinder, oriented outward',
  ripple: 'concentric rings on the floor with a frozen ripple',
  arch: 'a catenary arch, upright (connect with (?>…) for a bridge cable)',
  fountain: 'twelve parabolic jets from the center',
  burst: 'firework burst: points along rays from the center',
};

// Which extra layouts are 3D (spacing uses the item's largest extent).
export const EXTRA_SOLID_LAYOUTS = ['torus', 'mobius', 'menger', 'hilbert', 'lorenz', 'atom', 'burst', 'plant', 'solar', 'dna', 'fountain'];

// Layout modifiers: (?<scatter_sym6_jitter>…). Group names are \w+, so `_` is the one character regex lets us use.
export const LAYOUT_MODS = {
  jitter: 'random small tilt + scale 0.75–1.25 per copy',
  wild: 'random full rotation + scale 0.5–1.5 per copy',
  grow: 'copies grow from 0.3× to 1.5× along the sequence',
  shrink: 'copies shrink from 1.5× to 0.3× along the sequence',
  mirror: 'bilateral symmetry: every copy gets a mirror twin across the YZ plane (half the count each side)',
  sym: 'sym2…sym12: N-fold rotational symmetry around Y (sym6 = snowflake)',
  flat: 'squash the layout onto the floor (y = 0)',
  upright: 'throw away layout rotations (keep position and scale)',
};

/** Validate a layout name with optional _mods. Returns null if fine, or an error string. */
export function checkLayoutName(name, baseLayouts) {
  const [base, ...mods] = name.split('_');
  if (!baseLayouts.includes(base)) return { bad: base, what: 'layout' };
  for (const m of mods) {
    if (/^sym(\d+)$/.test(m)) { const k = +m.slice(3); if (k >= 2 && k <= 12) continue; }
    else if (LAYOUT_MODS[m] && m !== 'sym') continue;
    return { bad: m, what: 'modifier' };
  }
  return null;
}

// Curves through a group's copies. (?>…) atomic group = tube, (?|…) branch-reset group = fat line.
export const CURVE_KINDS = { '>': 'tube', '|': 'line' };
