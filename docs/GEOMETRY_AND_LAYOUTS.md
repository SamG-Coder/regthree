# Geometry, Curves and Layouts

> `/(?>everything){you}(?|ever)(?(1)wanted|needed)/` — the geometry expansion pack.

This document is for **models first, humans second**. It is the field guide to the parts of RegThree that decide
*what shape things are* and *where they go*: 50 named geometries, curves strung through copies, 26 extra layouts,
layout modifiers, and PCRE conditionals. Every untagged code block starting with `/` is compiled by `npm test`.

Normative syntax lives in `docs/SPEC.md` §14. This file is the "how do I use it well" companion.

---

## 0. Cheat sheet (paste me)

```text
GEOMETRY  \N{name} or \N{name:variant}. PCRE named-character syntax, real regex, zero apologies.
  dice     \N{d4} \N{d6} \N{d8} \N{d10} \N{d12} \N{d20}   \N{tetra} \N{geodesic}
  flat     \N{circle} \N{annulus} \N{hexagon} (a flat hex tile)
  addons   \N{roundbox} \N{rock} \N{crystal} \N{gem}
  math     \N{klein} \N{mobius} \N{shell} \N{dini} \N{enneper} \N{catenoid} \N{helicoid} \N{torusknot}
  2D→3D    \N{arrow} \N{moon} \N{bolt} \N{drop} \N{house}
  lathe    \N{lathe:vase|pawn|pin|bowl|goblet|bell|mushroom|bottle}   (\N{lathe} = vase)
  tubes    \N{tube:trefoil|granny|heart|viviani|spring|cinquefoil|figure8|decorated}
  cages    \N{edges:box|tetra|octa|dodeca|ico}
  Bare \N (no brace) is still wire terrain. Wireframe a named geometry with the class item ~.
CURVES    (?>…)  atomic group       = smooth TUBE through every copy the group produced, in order
          (?|…)  branch-reset group = FAT LINE (screen-space pixels) through the same copies
          ()     empty match        = invisible point with a position (a curve with no beads)
          A class on the group paints the curve: (?>\s{9})[gold!]. A gradient class runs ALONG the curve.
LAYOUTS   hexgrid poisson voronoi torus mobius mandelbrot julia plant fern menger maze city gears solar atom
          dna dragon hilbert lorenz koch stairs cylinder ripple arch fountain burst
MODS      (?<base_mod_mod>…)  _jitter _wild _grow _shrink _mirror _sym2…_sym12 _flat _upright
IF        (?(1)yes|no) if group 1 produced copies · (?(R)yes|no) if inside (?R) · (?(DEFINE)…) define, don't render
```

---

## 1. Named geometries: `\N{…}`

In PCRE, `\N{U+263A}` names a character. In RegThree, `\N{klein}` names a geometry. Every one is unit-sized
(fits a 1×1×1 box), centered, cached once per (shape, detail) and instanced — 100,000 Klein bottles are one draw call.

```
/(?<ring>(\N{klein}|\N{mobius}|\N{shell})[peach mint sky 1.5]{12})(?=spin:0.3)/iy
```

### 1.1 Triangle cost table (per instance)

`hi` is used up to 3,000 instances per draw, `lo` above that (the compiler picks; `r3 explain` shows which).

| Geometry | hi tris | lo tris | Notes |
|----------|--------:|--------:|-------|
| `\N{tetra}` `\N{d4}` | 4 | 4 | the cheapest solid there is |
| `\N{d8}` | 8 | 8 | octahedron |
| `\N{d10}` | 20 | 20 | pentagonal trapezohedron via a real `PolyhedronGeometry` |
| `\N{d20}` | 20 | 20 | icosahedron |
| `\N{crystal}` `\N{hexagon}` | 24 | 24 | `ConvexGeometry` bipyramid / hex prism |
| `\N{d12}` | 36 | 36 | dodecahedron |
| `\N{gem}` | 48 | 48 | 8-facet brilliant cut, flat shaded |
| `\N{circle}` | 48 | 16 | one-sided, faces up |
| `\N{rock}` | 52 | 52 | `ConvexGeometry` of 40 seeded points |
| `\N{house}` | 76 | 36 | extruded pentagon |
| `\N{edges:tetra}` … `\N{edges:ico}` | 72–360 | same | `EdgesGeometry`, every edge rebuilt as a strut |
| `\N{annulus}` | 96 | 32 | one-sided, faces up |
| `\N{arrow}` `\N{bolt}` | 108 | 52 | extruded `Shape` |
| `\N{geodesic}` | 180 | 80 | icosahedron detail 2, faceted |
| `\N{drop}` | 524 | 84 | extruded curve |
| `\N{d6}` `\N{roundbox}` | 588 | 108 | `RoundedBoxGeometry` — round corners are not free; use `\b` for crowds |
| `\N{lathe:*}` | 512–1408 | 160–440 | `LatheGeometry`; open ones (vase, bowl, goblet, bell) are glued two-sided |
| `\N{moon}` | 1048 | 168 | extruded arcs |
| `\N{mobius}` | 2560 | 288 | two-sided `ParametricGeometry` |
| `\N{catenoid}` `\N{helicoid}` `\N{torusknot}` | 3072 | 384–512 | minimal surfaces are two-sided |
| `\N{tube:*}` | 4096 | 512 | `TubeGeometry` along `addons/curves/CurveExtras.js` |
| `\N{klein}` | 6144 | 1152 | two-sided, because you can see inside a Klein bottle (from the inside) |
| `\N{enneper}` | 6400 | 1024 | minimal surface having a crisis |
| `\N{shell}` `\N{dini}` | 9216 | 960 | the expensive art |

Budget rule of thumb: **instances × tris ≤ 8M**. `\N{klein}{1000}` is fine, `\N{klein}{50000}` is a slideshow
(it switches to `lo` above 3,000 and still costs 57M triangles). Dice and gems are almost free: use thousands.

### 1.2 Picking a geometry from a prompt

| Prompt says… | Use |
|--------------|-----|
| dice, D&D, tabletop, "roll" | `(\N{d4}\|\N{d6}\|\N{d8}\|\N{d10}\|\N{d12}\|\N{d20})` with `_wild` |
| vase, pottery, ceramics, museum | `\N{lathe:vase}` `\N{lathe:bowl}` `\N{lathe:goblet}` `\N{lathe:bottle}` |
| chess, board game | `\N{lathe:pawn}` on `(?<grid>…{64})` |
| bowling | `\N{lathe:pin}` (ten of them: `(?<pyramid>…{10})` looks close enough from above) |
| church, Christmas, alarm | `\N{lathe:bell}` |
| forest floor, fairy, Mario-adjacent | `\N{lathe:mushroom}` on `poisson` |
| rocks, asteroids, rubble | `\N{rock}` with `_wild` |
| crystals, gems, treasure, loot | `\N{crystal}` `\N{gem}` with glow `*` |
| maths, topology, "impossible" | `\N{klein}` `\N{mobius}` `\N{enneper}` `\N{catenoid}` |
| beach, ocean floor | `\N{shell}` |
| spring, coil, slinky | `\N{tube:spring}` |
| knots, sailors, Celtic | `\N{tube:granny}` `\N{tube:trefoil}` `\N{tube:cinquefoil}` |
| love | `\N{tube:heart}` (or the classic `\h`) |
| scaffolding, molecules, wireframe art | `\N{edges:*}` (real struts, so they take light and metal) |
| tiles, board game map, honeycomb | `\N{hexagon}` on `(?<hexgrid>…)` |
| weather, storm, power | `\N{bolt}`, `\N{drop}` |
| night, dreams | `\N{moon}` |
| village, town | `\N{house}` |
| UI, phone, soft, toy | `\N{roundbox}` |

```
/^(?<hexgrid>\N{hexagon}[green-teal-sky]{127})(?=wave:0.4)/igy
```

---

## 2. Curves through copies: `(?>…)` and `(?|…)`

In PCRE, `(?>…)` is an *atomic* group: once it matches, it holds on and never lets go. In RegThree, it holds its
copies together **with a string**. `(?|…)` is a *branch reset* group; a pipe is a line, so it draws a **line**.

- The curve passes through **every instance the term produced, in order** (layout order).
- `(?>…)` = a smooth centripetal Catmull-Rom **tube** (lit, takes materials, shaders and motions).
- `(?|…)` = a **fat screen-space line** (`LineSegments2` + `LineMaterial`, 3 px, 5 px with `*`). Lines are unlit and
  **ignore motions** — use them for static diagrams, constellations, graphs.
- Closed automatically when the last copy sits about one step from the first (ring, heart, knot, rose, koch…).
- Tube radius = ¼ of the median step, at most 12% of the median bead size. Scale the beads to fatten the string.
- **One draw call for all curves of the same kind + material + motions**, however many strings there are.

```
/(?<ring>(?>\s[ivory! 0.7]{48,0.8})[gold!])(?=orbit:0.2)$/iy
```

### 2.1 Where the quantifier goes

| You write | You get |
|-----------|---------|
| `(?>\s{20})` | one curve through 20 spheres |
| `(?<ring>(?>\s){20})` | the same (the quantifier is on the atomic group: its copies are connected) |
| `(?<grid>(?:(?<helix>(?>\s{10}))){9})` | **nine** separate curves (each copy of the outer group has its own) — still one draw |
| `(?>\s{5}){3}` | one curve through all 15 |

### 2.2 Invisible anchors: `()`

The empty match `()` (or `(?:)`, or an empty alternative `(\b|)`) produces **nothing visible** but still has a
position. Use it to draw a curve with no beads:

```
/(?<lorenz>(?>(){1500})[cyan-violet-hotpink*])(?=orbit:0.1)/iyu
```

`(\b|){100}` is "a box half the time, nothing otherwise" — exactly what the regex means.

### 2.3 Colors

| Class on the connecting group | The curve |
|-------------------------------|-----------|
| none | silver (`#e0e1dd`) or an outer class |
| `[gold]` / `[gold!]` | gold (metal) — beads keep their own inner colors |
| `[red-blue]` gradient | the gradient runs **along** the curve, through each bead's color |
| `[*]`, `[&plasma]`, `[%]`… | the curve gets the material too |

### 2.4 Best layouts to string

`ring` (necklace), `helix` (spring), `knot` (pretzel), `lorenz` (butterfly), `hilbert` (pipes), `dna` (ladder!),
`snake` (constellation), `arch` (bridge cable), `koch` (snowflake outline), `lissajous` (roller coaster),
`dragon` (folded ribbon).

```
/(?<dna>(?>\s[hotpink cyan 0.5]{80})[white 0.6])(?=orbit:0.3)/iy
```

---

## 3. Layouts

All layouts take `{n}` and `{n,spread}`. `cell` (the natural spacing) adapts to the content size, so bigger things
spread further. Some layouts have **magic counts** — counts that complete the shape. Other counts work but are
either trimmed (strided evenly over the full shape) or stop early.

### 3.1 Which layout for which prompt word

| Prompt word | Layout | Magic counts / notes |
|-------------|--------|----------------------|
| honeycomb, board game, tiles, hex | `hexgrid` | 7 19 37 61 91 127 169 217 271 331 (= 3k(k+1)+1) |
| natural, scattered but tidy, forest, rocks | `poisson` | nothing overlaps; ~any count |
| cells, cracks, giraffe, dry mud, stained glass | `voronoi` | points cluster on cell walls |
| donut, bagel, torus, ring-world | `torus` | ~any; oriented outward |
| Möbius, infinite loop, Escher | `mobius` | ≥ 30 gives 3 lanes |
| fractal, Mandelbrot | `mandelbrot` | 5k–50k particles looks great |
| Julia, fractal dust, lace | `julia` | 5k–50k particles |
| plant, bush, coral, growth | `plant` | 6 30 150 750 (L-system levels) |
| fern, leaf, frond | `fern` | 3k–20k particles |
| sponge, Menger, fractal cube | `menger` | 20 400 8000 160000 |
| maze, labyrinth, hedge | `maze` | ~n walls; use 400–4000 |
| city, skyline, downtown, buildings | `city` | non-uniform (tall) boxes; ~any |
| machine, clockwork, steampunk | `gears` | use with `\g`; 6–20 |
| solar system, planets | `solar` | first copy is the sun; 6–12 |
| atom, science, physics | `atom` | 30% nucleus, rest electrons on 3 orbits |
| DNA, biology, double helix | `dna` | even counts; string it with `(?>…)` |
| dragon curve, folded paper | `dragon` | powers of two |
| Hilbert, space-filling, pipes, plumbing | `hilbert` | 8 64 512 4096 32768 |
| chaos, butterfly, attractor | `lorenz` | string it: `(?>(){1500})` |
| snowflake (outline), Koch | `koch` | ~any; closed curve |
| staircase, tower climb | `stairs` | ~any |
| column, pillar, wrapped | `cylinder` | ~any |
| pond, drop, ripple | `ripple` | ~any |
| arch, bridge, gateway | `arch` | ~any |
| fountain, water jets | `fountain` | multiples of 12 |
| firework, explosion (static) | `burst` | ~any |

```
/(?<menger>\b[&plasma]{8000})(?=pulse:0.2)/iyu
```

```
/^(?<plant>\c[olive-lime 0.35]{150}) (?<fern>\.[lime 1.2]{6000}) (?<poisson>\N{lathe:mushroom}[red ivory 0.8]{40})/igy
```

### 3.2 Modifiers: `(?<base_mod_mod>…)`

Group names are `\w+` in every regex flavour, and `_` is the only punctuation `\w` allows. So modifiers are
underscore suffixes. They chain left to right.

| Modifier | Effect |
|----------|--------|
| `_jitter` | random small tilt + random yaw + scale 0.75–1.25 per copy (natural, hand-placed look) |
| `_wild` | random full rotation + scale 0.5–1.5 (rubble, dice, asteroids) |
| `_grow` / `_shrink` | scale ramps 0.3→1.5 / 1.5→0.3 along the layout order |
| `_mirror` | bilateral symmetry across x = 0: half the copies on each side (the *pose* is mirrored; the mesh is not, because a true reflection would flip triangle winding for the whole instanced draw) |
| `_sym2` … `_sym12` | N-fold rotational symmetry around Y (`_sym6` = snowflake) |
| `_flat` | y = 0 for every copy |
| `_upright` | throw away the layout's rotation, keep position and scale |

```
/^$(?<scatter_sym6_jitter>\N{crystal}[white-cyan-sky* 0.6]{240,0.5})(?=twist:0.3)/isy
```

```
/(?<scatter_wild>(\N{d4}|\N{d6}|\N{d8}|\N{d10}|\N{d12}|\N{d20})[red white crimson ivory gold =]{150})(?=tumble:0.5)/iy
```

---

## 4. Conditionals: `(?(…)yes|no)`

Real PCRE conditionals, evaluated **at compile time** (the regex engine is the compiler):

| Syntax | Chooses `yes` when… |
|--------|---------------------|
| `(?(1)yes\|no)` | capture group 1 produced copies (it exists, has closed, and its quantifier was not 0 / a lost `?` coin flip) |
| `(?(R)yes\|no)` | we are inside a `(?R)` recursion (any depth) |
| `(?(R2)yes\|no)` | we are exactly 2 recursion levels deep |
| `(?(DEFINE)…)` | never rendered. Defines capture groups for later `\1` backreferences |

Named groups count when numbering (they are capture groups whose name happens to be a layout).

```
/(?(DEFINE)(\N{torusknot}[gold!]))(?<ring>(\h[hotpink])?(?(3)\N{lathe:bell}[gold!]|\1)){12}(?=bob)/iy
```

Fractals that change shape with depth:

```
/(?<ring>((?(R)\N{d20}[cyan*]|\N{klein}[2] (?R))){5})/iy
```

---

## 5. Common mistakes (and the error you will get)

```text
/\N{klien}/                 Unknown named geometry \N{klien}. Did you mean \N{klein}?
/(?<grid_jiter>\b{9})/      Unknown layout modifier '_jiter' in 'grid_jiter'. Did you mean '_jitter'?
/(?(4)\b)/                  Conditional refers to group 4, but the program only has 0 capture group(s)
/(?(1)\b|\s|\t)/            Conditional group contains more than two branches
/(?(ring)\b)/               Named conditions are not supported (group names are layouts here)
/(?<ring>(?>\s)){12}/       (no error, but no curve: the {12} is on the ring, the atomic group holds one sphere)
```

Fixes for the last one: `(?<ring>(?>\s){12})` or `(?<ring>(?>\s{12}))`.

- `\z` is a star, `\Z` a wire star, `\K` a wire knot, `\G` a wire gear, `\A` a wire octahedron. These PCRE
  anchors are taken by shapes and keep their shape meaning.
- Fat lines `(?|…)` ignore motions. If your beads `bob`, use a tube `(?>…)` or no motion.
- Tubes move **rigidly**: world motions that depend on each bead's position (`bob`, `wave`, `swarm`) make beads
  leave the string. `orbit`, `vortex` and no motion keep everything together.

---

## 6. Implementation map

| File | What |
|------|------|
| `src/geometry-table.js` | names, triangle counts, colors, layout + modifier names (pure data) |
| `src/parse.js` (block `geometry additions`) | `\N{…}`, `(?>`, `(?\|`, `(?(…)`, layout `_mods` |
| `src/layouts-extra.js` | the 26 layouts and modifiers, merged into `LAYOUT_FNS` via a Proxy |
| `src/curves.js` | curve items → merged curve draws (pure data) |
| `src/runtime/geometry.js` | three.js factories + tube/line builders (the only file here that imports three) |
| `test/geometry.mjs` | tests |
| `src/examples-geometry.js` | 18 golden examples |
