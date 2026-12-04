# RegThree Language Specification v1

> `/regex(?=but it renders)/`

RegThree is a language that looks like a regular expression and matches nothing. Every construct a regex engine
would use to *match text* is reinterpreted to *build a three.js scene*. The parser is strict, the output is
deterministic, and every program compiles to the minimum possible number of draw calls.

This document is normative. If the implementation (`src/parse.js`, `src/compile.js`) disagrees with it, file a bug
against whichever one is less funny.

---

## 1. The mapping

| Regex concept            | Regex meaning                    | RegThree meaning                                   |
|--------------------------|----------------------------------|----------------------------------------------------|
| `/…/flags`               | a regex literal                  | a **layer** of the scene                           |
| `\b \s \d …`             | character-class escapes          | **shapes**                                         |
| `.`                      | any character                    | **any shape** (random per instance)                |
| `\Q…\E`                  | quote literal text               | **voxel text**                                     |
| `\u{1F438}`              | Unicode code point               | **emoji billboard**                                |
| `\.`                     | a literal dot                    | **a particle** (it is, after all, a dot)           |
| concatenation `ab`       | a then b                         | a and b **side by side** along +X                  |
| a literal space          | a space                          | **a 1-unit gap** (unless flag `x`)                 |
| `{n}` `*` `+` `?`        | quantifiers                      | **instancing** (n copies, one draw call)           |
| `{n}?` / `{n}+`          | lazy / possessive                | motions at **¼ speed** / **4× speed**              |
| `( … )`                  | capture group                    | group, numbered for backreferences                 |
| `(?:…)`                  | non-capturing group              | group that **escapes the enclosing layout**        |
| `(?<name>…)`             | named group                      | group with a **layout** (`name` must be a layout)  |
| `a\|b`                   | alternation                      | **pick one** (independently per copy)              |
| `\1`                     | backreference                    | **instantiate group 1 again**                      |
| `(?R)`                   | recursion (PCRE)                 | **the whole pattern again at 45% scale** (fractal) |
| `[…]`                    | character class                  | **material** (the "character" of the thing)        |
| `[^…]`                   | negated class                    | material with **inverted colors**                  |
| `(?=…)`                  | lookahead                        | **motion** (it looks ahead in *time*)              |
| `(?!…)`                  | negative lookahead               | **block** inherited motions                        |
| `(?<=…)` `(?<!…)`        | lookbehind                       | **error** — RegThree does not look into the past   |
| `^` `$`                  | anchors                          | **lighting**: day / dusk / (both) night            |
| `(?#…)`                  | comment                          | comment                                            |
| flags                    | engine options                   | **scene options and post-processing**              |

---

## 2. Grammar (EBNF)

```ebnf
program      = { ws | line_comment | literal } ;
literal      = "/" pattern "/" { flag } ;
line_comment = "#" { any_char - "\n" } ;          (* only between literals, or anywhere with flag x *)

pattern      = alternation ;
alternation  = sequence { "|" sequence } ;
sequence     = { term } ;
term         = atom { postfix } ;
postfix      = class | quantifier | lookahead | comment ;

atom         = shape | backdrop | particle | emoji | text | "." | anchor | group | backref | recursion | space ;
shape        = "\" ( "b"|"s"|"c"|"v"|"y"|"t"|"k"|"i"|"d"|"a"|"p"|"h"|"z"|"g"|"e"|"r"|"x"|"m" )   (* lowercase: solid *)
             | "\" ( "B"|"S"|"C"|"V"|"Y"|"T"|"K"|"I"|"D"|"A"|"P"|"H"|"Z"|"G"|"E"|"R"|"X"|"M" ) ; (* UPPERCASE: wireframe *)
backdrop     = "\" ( "w" | "n" | "W" | "N" ) ;
particle     = "\." ;
emoji        = "\u{" hex{1,6} "}" | "\u" hex{4} ;
text         = "\Q" { any_char } ( "\E" | end_of_pattern ) ;
anchor       = "^" | "$" ;
group        = "(" [ "?:" | "?<" layout ">" ] alternation ")" ;
backref      = "\" digit1to9 { digit } ;
recursion    = "(?R)" | "(?0)" ;
space        = ws_char ;                           (* only without flag x *)

quantifier   = ( "{" int [ "," number ] "}" | "*" | "+" | "?" ) [ "?" | "+" ] ;
lookahead    = "(?" ( "=" | "!" ) motion { "," motion } ")" ;
motion       = motion_name [ ":" number ] ;
comment      = "(?#" { any_char - ")" } ")" ;

class        = "[" [ "^" ] { class_item } "]" ;
class_item   = ws | color | "-" | "*" | "!" | "%" | "~" | "=" | "&" shader_name | number | "@" number "," number "," number ;
color        = "#" hex{3} | "#" hex{6} | named_color ;
flag         = "g"|"i"|"m"|"s"|"y"|"d"|"u"|"x"|"v"|"k"|"p"|"t"|"c"|"o"|"h" ;   (* each at most once *)
```

---

## 3. Atoms

### 3.1 Shapes

All shapes are unit-sized (fit in a 1×1×1 box), centered at the origin.

| Escape | Shape     | Notes                                     |
|--------|-----------|-------------------------------------------|
| `\b`   | box       | the cheapest thing in the universe (12 tris) |
| `\s`   | sphere    | 1280 tris hi / 120 lo                     |
| `\c`   | cylinder  |                                           |
| `\v`   | cone      | it looks like a cone if you squint at the letter |
| `\y`   | pyramid   | 4-sided cone                              |
| `\t`   | torus     |                                           |
| `\k`   | knot      | torus knot. Expensive. Beautiful.         |
| `\i`   | icosahedron |                                         |
| `\d`   | dodecahedron |                                        |
| `\a`   | octahedron | "a gem"                                  |
| `\p`   | plane     | horizontal 1×1 tile                       |
| `\h`   | heart     | extruded                                  |
| `\z`   | star      | extruded, 5 points                        |
| `\g`   | gear      | extruded, 12 teeth, has a hole            |
| `\e`   | capsule   |                                           |
| `\r`   | ring      | flat extruded annulus                     |
| `\x`   | cross     | extruded plus sign                        |
| `\m`   | teapot    | the Utah teapot ("m" for mug). 6k tris. Use responsibly. |

UPPERCASE escapes produce the same shape in **wireframe** (`\B` = wire box). This mirrors regex, where uppercase
escapes negate: a wireframe is a shape with its insides negated.

### 3.2 Backdrops (zero-width)

`\w` (water) and `\n` (terrain) are **zero-width assertions**: they consume no space in a sequence. They are sunk
below the lowest point of the scene and scaled to the scene's size. They use the `&ocean` / `&terrain` shaders unless
a class overrides the shader.

### 3.3 Particles, emoji, text

- `\.` — a camera-facing glowing particle (additive). 2 triangles. Use tens of thousands.
- `\u{1F438}` — a camera-facing emoji billboard. One texture + one draw call per distinct emoji.
- `\Qtext\E` — voxel text. Each lit pixel of a 5×7 font becomes one box instance. Case-insensitive.
  Supported: `A–Z 0–9 ! ? . , - + : ' < > = * # / ♥` and space. Unknown characters render as `?`.
  `\Q` without `\E` quotes to the end of the pattern (exactly like PCRE).

### 3.4 `.`

Matches any of the 17 primitive shapes, chosen independently per instance. `.{400}` produces ~17 draw calls
(one per shape actually used).

### 3.5 Anchors

Anchors produce no geometry; they choose the lighting rig for the **whole program**:

| Anchors present | Rig       | Look                                           |
|-----------------|-----------|------------------------------------------------|
| none            | `studio`  | dark backdrop, neutral key light, room env map |
| `^`             | `day`     | blue sky dome, warm high sun                   |
| `$`             | `dusk`    | purple→orange sky, low orange sun              |
| `^` and `$`     | `night`   | navy sky, moonlight, stars ("full match = full moon") |

---

## 4. Sequences and spacing

Terms in a sequence are laid out left to right along +X, separated by a 0.4-unit gap, and the whole sequence is
centered on X. A literal whitespace character (without flag `x`) inserts an additional 1-unit gap.

With flag `x`, whitespace and `#…` end-of-line comments inside the pattern are ignored (as in PCRE extended mode).

---

## 5. Quantifiers = instancing

| Quantifier | Copies               |
|------------|----------------------|
| `{n}`      | n                    |
| `{n,s}`    | n, layout spread × s |
| `*`        | 512                  |
| `+`        | 64                   |
| `?`        | 1 with probability ½, else 0 (seeded) |

Suffixes: `?` (lazy) multiplies the speed of motions declared on that term by 0.25; `+` (possessive) by 4.

Quantifying an anchor, a space, a backdrop or `(?R)` is an error ("Nothing to repeat").

The copies are positioned by the **current layout** (§6). All copies of the same shape+material+motion end up in a
single `InstancedMesh`, no matter where they appear in the program.

**Budget:** a program may produce at most **300,000** instances. Exceeding it raises
`CatastrophicBacktrackingError` (the name is a tribute).

---

## 6. Groups and layouts

### 6.1 Layout resolution

A quantifier uses the layout of the **innermost named group that contains it or that it is applied to**.
With no named group anywhere above it, the layout is `grid`.

```
(?<ring>\b){24}        24 boxes in a ring  (quantifier on the named group)
(?<ring>\b{24})        same thing          (quantifier inside the named group)
(?<grid>(?<tower>\b{6}){81})     81 towers *stacked in a tower* — the {81} is on the tower group!
(?<grid>(?:(?<tower>\b{6})){81}) 81 towers in a grid — (?:…) escapes to the outer layout
```

### 6.2 Layouts

`spread` (the `s` in `{n,s}`) multiplies every layout's natural size. The natural spacing (`cell`) adapts to the size
of the content being repeated, so repeating a big group spaces copies further apart.

| Layout       | Shape of the arrangement                                       |
|--------------|----------------------------------------------------------------|
| `grid`       | square grid on the XZ floor (default)                          |
| `line`       | along X                                                        |
| `tower`      | stacked along +Y                                               |
| `cube`       | 3D grid                                                        |
| `wall`       | grid on the XY plane, growing up                               |
| `ring`       | circle on XZ, items face the tangent                           |
| `spiral`     | flat Archimedean spiral, constant arc spacing                  |
| `helix`      | rising spiral                                                  |
| `disc`       | sunflower (phyllotaxis, golden angle)                          |
| `sphere`     | Fibonacci sphere, items oriented outward                       |
| `dome`       | upper hemisphere of the above                                  |
| `scatter`    | random cube, random rotation, random scale 0.6–1.2 (seeded)    |
| `galaxy`     | 3-armed spiral galaxy, dense core                              |
| `heart`      | the parametric heart curve, upright in XY                      |
| `pyramid`    | stacked square layers                                          |
| `knot`       | along a trefoil (2,3 torus knot)                               |
| `snake`      | seeded random walk on a lattice                                |
| `lissajous`  | 3D Lissajous curve (3:4:5)                                     |
| `sierpinski` | Sierpinski tetrahedron via the chaos game                      |
| `tree`       | fractal tree, 3 branches per node, shrinking 0.85 per level    |
| `rose`       | 8-petal rhodonea curve                                         |
| `tornado`    | funnel that widens with height                                 |

Unknown names are an error, with a suggestion (`(?<rign>` → "Did you mean 'ring'?").

### 6.3 Alternation

`a|b` inside a group chooses one alternative per copy (seeded). At the top level of a literal it chooses one for the
whole literal. `(\b|\s){100}` produces ~50 boxes and ~50 spheres → 2 draw calls.

### 6.4 Backreferences

`\n` re-instantiates capture group n (as it was compiled, before its own quantifier). Groups are numbered by their
opening parenthesis, across the whole program. Referring to a group that has not closed yet is an error — infinite
recursion is not a scene. Use `(?R)` for that.

### 6.5 Recursion

`(?R)` (or `(?0)`) inserts the entire current literal again, scaled by 0.45, up to depth 4. The recursive copy
includes the lookaheads of the outer terms, so nested copies accumulate motions (an `orbit` inside an `orbit`
orbits faster). Instance count grows geometrically; the budget still applies.

---

## 7. Classes = materials

A class applies to the term it follows. Items are whitespace-separated (whitespace inside a class is always ignored).

| Item          | Meaning                                                                 |
|---------------|-------------------------------------------------------------------------|
| `red` `#f0a` `#ff00aa` | a color (see named colors in `src/parse.js`)                   |
| `a-b-c`       | **gradient** across the term's instances, interpolated in OKLab        |
| `a b c`       | **palette**: each instance picks one at random (seeded)                 |
| `^` (first)   | invert final colors                                                     |
| `*`           | glow (emissive = instance color)                                        |
| `!`           | metal (metalness 1, low roughness, env reflections)                     |
| `%`           | glass (cheap: transparent, no depth write, *not* sorted within a draw)  |
| `~`           | wireframe                                                               |
| `=`           | flat shading                                                            |
| `&name`       | custom shader preset (§9)                                               |
| `2.5`         | uniform scale of the term's content (applied before layout)             |
| `@x,y,z`      | offset of the term's content (applied before layout)                    |

**Inheritance:** a class only colors instances that have no color yet, and only sets the material of instances that
have no material yet. Inner classes win. `(\b[red]\s)[blue]` → red box, blue sphere.

Mixing a palette and a gradient in one class is an error.

---

## 8. Lookaheads = motions

`(?=spin,bob:0.5)` attaches motions to every instance produced by the term. The optional number is a speed multiplier.
Motions stack; the lazy/possessive suffix of the term's quantifier scales them. `(?!spin)` removes `spin` from the
term's instances and prevents enclosing terms from adding it later.

All motions run in the vertex shader. They cost nothing on the CPU.

**Local motions** deform each instance in its own space:
`spin` `tumble` `pulse` `jelly` `twist` `squash` `blink` `wobble` `melt`

**World motions** move whole instances (relative to the scene center):
`bob` `wave` `orbit` `bounce` `fall` `rise` `explode` `swarm` `shake` `vortex`
and the **interactive** ones, which read the pointer on the GPU:
`flee` (avoid the cursor) · `chase` (follow the cursor) · `boom` (explode away from where you click)

**Macros** expand at parse time:

| Macro   | Expands to                   |
|---------|------------------------------|
| `dance` | `squash, bounce, spin`       |
| `party` | `dance, pulse, swarm`        |
| `panic` | `shake, flee, blink`         |
| `chill` | `bob:0.3, spin:0.2`          |

---

## 9. Shader presets (`&name`)

`toon` `plasma` `holo`¹ `xray`¹ `fire`¹ `lava` `rainbow` `ocean` `terrain` `glitch` `matrix` `zebra` `chrome`
`sparkle` `normals` `cursed`

¹ additive blending, no depth write.

See `docs/SHADERS.md` for what each one computes and how to add your own.

---

## 10. Flags

| Flag | Name           | Effect                                                         |
|------|----------------|----------------------------------------------------------------|
| `g`  | ground         | floor disc + grid under the scene                              |
| `i`  | interactive    | orbit controls (drag/zoom)                                     |
| `m`  | mist           | exponential fog sized to the scene                             |
| `s`  | stars          | 4000-star sky (night rig has them anyway)                      |
| `y`  | sticky camera  | camera auto-orbits                                             |
| `d`  | debug HUD      | fps / draw calls / triangles overlay                           |
| `u`  | ultra          | bloom + antialiasing + DPR 2                                   |
| `x`  | extended       | ignore whitespace and `#` comments inside patterns             |
| `v`  | vaporwave      | chromatic aberration, pink/cyan grade, scanlines               |
| `k`  | kaleidoscope   | 6-fold screen-space mirror                                     |
| `p`  | pixel          | 4px pixelation + 4×4 Bayer dither                              |
| `t`  | trip           | hue rotation over time + UV wobble                             |
| `c`  | crt            | barrel distortion, scanlines, vignette                         |
| `o`  | outline        | luminance-edge outlines                                        |
| `h`  | hyper          | time runs 3× faster                                            |

Flags from all literals are unioned. A flag may appear only once per literal. `v k p t c o` share one full-screen
pass; `u` adds a bloom pass.

---

## 11. Layers

A program may contain several literals. Each is compiled independently and all are overlaid at the origin.
Comments starting with `#` may appear between literals. Capture-group numbers continue across literals.

```
/$(?<ring>\v[&fire 2]{14,1.5})(?=jelly:2)/imy
/\z[gold* 3](?=spin,bob)/
```

---

## 12. Determinism

The random number generator is seeded with a hash of the source text. The same program always produces the same
scene. Change one character and everything random reshuffles — like a hash, because it is one.

---

## 13. Errors

Every error has a position and a caret, in the style of a regex engine:

```
RegThreeSyntaxError: Invalid RegThree (1:10): Unknown motion 'spn'. Did you mean 'spin'? Motions: …
  /\b{3}(?=spn)/
           ^
```

Errors include: invalid escape, literal letters ("RegThree matches geometry, not text. Did you mean \b?"),
nothing to repeat, nothing to paint, unknown layout/motion/shader/color (with suggestions), unterminated
group/class/pattern, unmatched `)`, invalid/duplicate flag, lookbehind, bad backreference, mixed palette+gradient,
and `CatastrophicBacktrackingError` for budget overruns.

---

## 14. Geometry, curves and layouts (expansion)

Companion guide with cost tables and prompt-word mappings: `docs/GEOMETRY_AND_LAYOUTS.md`.

### 14.1 Grammar additions

```ebnf
atom        += named_geom | cond ;
named_geom   = "\N{" name [ ":" variant ] "}" ;                 (* bare \N (no brace) is still wire terrain *)
group       += "(?>" alternation ")"                             (* atomic group: tube through its copies *)
             | "(?|" alternation ")" ;                           (* branch-reset group: fat line through its copies *)
cond         = "(?(" ( digits | "R" [ digits ] | "DEFINE" ) ")" sequence [ "|" sequence ] ")" ;
layout_name  = layout { "_" modifier } ;                         (* modifier = jitter|wild|grow|shrink|mirror|symN|flat|upright *)
```

### 14.2 Named geometries `\N{…}`

| Name | Shape |
|------|-------|
| `tetra` `d4` `d6` `d8` `d10` `d12` `d20` `geodesic` | polyhedra; `d6` is a rounded box, `d10` a pentagonal trapezohedron (`PolyhedronGeometry`) |
| `circle` `annulus` | flat, facing up (`CircleGeometry`, `RingGeometry`) |
| `roundbox` `rock` `crystal` `gem` | `RoundedBoxGeometry`, `ConvexGeometry` ×2, faceted lathe |
| `klein` `mobius` `shell` `dini` `enneper` `catenoid` `helicoid` | `ParametricGeometry` surfaces (open ones are two-sided) |
| `torusknot` | (3,7) torus knot |
| `arrow` `moon` `bolt` `drop` `house` `hexagon` | extruded shapes / prism |
| `lathe:vase` `lathe:pawn` `lathe:pin` `lathe:bowl` `lathe:goblet` `lathe:bell` `lathe:mushroom` `lathe:bottle` | `LatheGeometry`; `\N{lathe}` = vase |
| `tube:trefoil` `tube:granny` `tube:heart` `tube:viviani` `tube:spring` `tube:cinquefoil` `tube:figure8` `tube:decorated` | `TubeGeometry` along `CurveExtras`; `\N{tube}` = trefoil |
| `edges:box` `edges:tetra` `edges:octa` `edges:dodeca` `edges:ico` | `EdgesGeometry` rebuilt as struts; `\N{edges}` = box |

Names are case-insensitive. Unknown names are an error with a suggestion. Named geometries are not part of `.`.

### 14.3 Curves through copies

`(?>…)` and `(?|…)` are non-capturing groups (like `(?:…)`) that additionally connect **every instance the term
produced** (in layout order, including the group's own quantifier copies) with a centripetal Catmull-Rom curve:
a lit tube for `(?>…)`, a 3 px (5 px with `*`) screen-space line for `(?|…)`. The curve is closed when the last
point lies within 1.6 median steps of the first. The class of the connecting term paints the curve (a gradient
class is interpolated along it); outer classes paint uncolored curves. Curves follow outer layouts, sequences
and motions (tubes move rigidly; lines ignore motions). All curves with the same kind, material and motions are
merged into **one** draw.

The empty match `()` (an empty group or empty alternative) produces an invisible point: it takes part in layout,
spacing, bounds and curves, and renders nothing.

### 14.4 Conditionals

`(?(n)yes|no)` compiles `yes` if capture group n has closed and its quantifier produced at least one copy, else
`no` (or nothing). `(?(R)…)` tests "inside `(?R)`", `(?(Rn)…)` tests recursion depth n. `(?(DEFINE)…)` compiles its
body for its capture groups and renders nothing. More than two branches, a group number beyond the program's
capture count, and named conditions are errors.

### 14.5 Extra layouts and modifiers

`hexgrid` `poisson` `voronoi` `torus` `mobius` `mandelbrot` `julia` `plant` `fern` `menger` `maze` `city` `gears`
`solar` `atom` `dna` `dragon` `hilbert` `lorenz` `koch` `stairs` `cylinder` `ripple` `arch` `fountain` `burst`.
Layouts may return fewer than n placements (fractal levels, mazes); see the magic counts in the companion guide.

A layout name may carry `_modifier` suffixes, applied left to right: `_jitter` `_wild` `_grow` `_shrink` `_mirror`
`_sym2`…`_sym12` `_flat` `_upright`. `_mirror` and `_symN` first move the base layout to the +X side, then
reflect the poses (P·M·P, P = diag(−1,1,1), so meshes are never inside-out) or rotate them around Y.

```
/(?<hilbert>(?>\s[gold! 0.5]{512})[silver!])(?=orbit:0.15)/iy
```

---

## 15. Materials and textures: POSIX classes (`[[:…:]]`)

Full reference and a GLSL deep-dive: `docs/MATERIALS_AND_SHADERS.md`.

Grammar addition (inside a class):

```ebnf
class_item   = … | posix ;
posix        = "[:" [ "^" ] posix_name ":]" [ "{" number [ "," number ] "}" ] ;   (* repeat: textures only *)
posix_name   = material_model | texture ;
```

| Item                  | Meaning                                                                          |
|-----------------------|----------------------------------------------------------------------------------|
| `[:model:]`           | three.js material model (at most one per class; not with `&shader`)             |
| `[:texture:]`         | procedural texture → color + normal + roughness maps                             |
| `[:texture:]{u}` / `{u,v}` | texture repeat                                                              |
| `[:^texture:]`        | inverted texture colors                                                          |
| several textures      | each instance picks one (seeded, like a palette)                                 |

**Models:** `basic lambert phong toon normal depth standard physical matcap clay jade pearl obsidian clearcoat
carpaint sheen velvet iridescent soap anisotropic brushed crystal diamond gummy`

**Textures:** `checker stripes dots noise bricks wood marble uvgrid emoji camo tiles circuit scales`

**New shader presets (§9):** `&dissolve &voronoi &rim &hologram &mercury &cosmos &haze &ink &scanline &disco`.
In every preset, a texture in the same class tints `vC`.

**Draw merging:** the model is part of the draw key; the texture is **not**. All textured instances that share
geometry, model, flags and motions are one draw whose atlas is the union of their textures. A textured instance
without a color is white. Inheritance follows §7: the first class to set a material (model, texture or flag) on an
instance wins.

```
/(?<grid>\b[[:wood:][:marble:][:^checker:]]{100})(?=tumble:0.3)/iy
```

Errors: unknown name (with suggestion), real POSIX names (`[:alpha:]`), two models, model + `&shader`, negated model,
repeat on a model, repeat ≤ 0, unterminated `[:…`, any other nested `[`.

---

## 16. Lights, cameras, environment (`\p{…}`, `\P{…}`, `(?c-r-t:…)`, flags `a e f l`)

> A regex engine uses `\p{…}` to ask "what *kind* of character is this?". RegThree uses it to ask "what kind of
> *light* is this?". Long-form guide with every knob: [`docs/LIGHTS_AND_CAMERAS.md`](LIGHTS_AND_CAMERAS.md).

### 16.1 Grammar additions

```ebnf
atom        = … | property ;
property    = ( "\p{" | "\P{" ) name [ ( "=" | ":" ) value ] "}" ;   (* bare \p / \P are still planes *)
group       = … | "(?" modifiers ":" alternation ")" ;
atom        = … | "(?" modifiers ")" ;                                (* applies to the rest of the enclosing group *)
modifiers   = [ "^" ] { "c" | "r" | "t" | "x" } [ "-" { "c" | "r" | "t" | "x" } ] ;
flag        = … | "a" | "e" | "f" | "l" ;
```

Names and values use Unicode **loose matching** (UAX #44): case, spaces, `_` and `-` are ignored, so
`\p{Rect_Area}`, `\p{rectarea}` and `\p{RECT-AREA}` are the same light. `\p{Name:Value}` is accepted like Perl.

### 16.2 Light atoms

Lights are **zero-width** atoms (like `\w`): they take no room in a sequence, sit at the scene origin unless a
layout or `@x,y,z` places them, and are never instances. A class colors a light, its **scale is the intensity
multiplier**, `*` adds a visible beam (spots) and `~` adds the three.js light helper. Lookaheads move lights: world
motions are evaluated on the CPU with the same formulas as the GPU ones (there are at most 8 lights);
`spin`/`tumble`/`wobble` sweep a spotlight's aim, `pulse`/`blink` modulate intensity.

| Escape | three.js | Notes |
|--------|----------|-------|
| `\p{Point}` (`Bulb`, `Lamp`) | `PointLight` | glowing bulb; shadows cost 6 renders each |
| `\p{Spot}` | `SpotLight` | aims at the scene centre; `[*]` = volumetric beam |
| `\p{Area}` (`RectArea`, `Panel`, `Softbox`) | `RectAreaLight` | soft panel facing the scene; never casts shadows |
| `\p{Hemi}` (`Hemisphere`) | `HemisphereLight` | class color = sky color |
| `\p{Sun}` (`Directional`) | `DirectionalLight` | direction = from its position towards the scene; fitted shadow camera |
| `\p{Ambient}` | `AmbientLight` | flat fill |
| `\p{Probe}` (`LightProbe`) | `LightProbe` | spherical harmonics baked from the scene at build time |
| `\p{Candle}` | `PointLight` | warm, flickers |
| `\p{Disco}` | `SpotLight` | hue-cycling, always sweeping, always beamed |
| `\p{Lightning}` | `DirectionalLight` | dark, then random double-flash strikes |
| `\P{…}` | any of the above | **anti-light**: negative intensity. It removes light. |

**Budget:** at most **8** real lights. Further positional lights become glowing `\.` particles (they light nothing)
and the compiler warns. At most **4** lights cast shadows. When you place lights of your own, the rig's sun and sky
light are dimmed so your lights read.

### 16.3 Shadows

Shadows switch on automatically as soon as a light that can cast (`Point Spot Sun Candle Disco Lightning`) is
placed. Instances keep their **GPU motions in the shadow pass** (motion-injected `customDepthMaterial` /
`customDistanceMaterial`), so a dancing teapot casts a dancing shadow. Without `g`, an invisible shadow catcher is
put under the scene. Sprites, additive shaders, glass and backdrops never cast.

| Setting | Effect |
|---------|--------|
| `\p{Shadow}` / `\p{Shadow=Soft}` | PCF soft shadows; also makes the rig sun cast |
| `\p{Shadow=PCF}` `\p{Shadow=VSM}` `\p{Shadow=Basic}` | other `shadowMap.type`s |
| `\P{Shadow}` | no shadows at all |
| `(?-c:…)` / `(?-r:…)` | the group does not cast / does not receive (one extra draw key) |

### 16.4 Stage settings (`\p{Key=Value}`)

Zero-width, cannot be quantified or animated, last one wins. A class on a setting colors it (`\p{Fog=Linear}[pink]`).

| Setting | Values | Effect |
|---------|--------|--------|
| `\p{Camera=…}` | `perspective ortho iso top front side` | projection; the ortho family is `OrthographicCamera` |
|  | `fisheye panorama planet` | cube camera + reprojection: 200° fisheye, 360° equirect, tiny planet |
|  | `dolly rail drone` | animated: dolly zoom (Vertigo), Catmull-Rom roller coaster, drone flyover |
| `\p{Fov=n}` | 1…179 | vertical FOV (fisheye: lens angle) |
| `\p{Zoom=n}` | 0.05…20 | closer (>1) or further (<1) |
| `\p{Controls=…}` | `orbit map trackball fly firstperson pointerlock` | three/addons controls (pointerlock: click, WASD, space/shift) |
| `\p{View=…}` | `single split quad` | several viewports (perspective + top/front/side) |
| `\p{Env=…}` / `\P{Env}` | `room studio sunset night neon forest void` | PMREM environment (reflections + ambient) |
| `\p{Blur=n}` | 0…1 | show the environment as a blurred background |
| `\p{Sky=…}` / `\P{Sky}` | `clear hazy mars alien` | physical `Sky.js` sky (and its PMREM as the environment) |
| `\p{Time=…}` | 0…24, `dawn noon dusk midnight cycle` | time of day: sun direction/color/intensity, moon at night; `cycle` = 24h per minute |
| `\p{Fog=…}` / `\P{Fog}` | `linear exp2 soup` | `Fog` / `FogExp2`, sized to the scene; class = color, scale = thinner |
| `\p{Exposure=n}` | 0…20 | `toneMappingExposure` |
| `\p{Tone=…}` | `aces agx neutral cineon reinhard linear none` | tone mapping |
| `\p{Mirror}` | — | `Reflector` mirror floor |
| `\p{Water}` | — | `Water.js` ocean floor with reflections (procedural normals) |
| `\p{Reflect}` | — | `CubeCamera` at the scene center; metals reflect the real scene (every 4th frame) |

### 16.5 Inline modifiers

| Modifier | Default | Meaning |
|----------|---------|---------|
| `c` | on | instances cast shadows |
| `r` | on | instances receive shadows |
| `t` | off | **camera target**: the camera frames only these instances (and dolly/fisheye centre on them) |
| `x` | flag | PCRE extended mode, scoped |
| `^` | | reset to defaults (PCRE2 `(?^)`) |

`(?-c:…)` scopes to the group; `(?-c)` applies to the rest of the enclosing group, exactly like PCRE. Inner wins.

### 16.6 Flags

| Flag | Name | Effect |
|------|------|--------|
| `a` | anamorphic | 2.39:1 letterbox, 32° lens, slow cinematic push-in |
| `e` | environment | the environment map becomes the (blurred) background |
| `f` | fly | `FlyControls` (WASD + drag to look), same as `\p{Controls=Fly}` |
| `l` | lights out | rig lights and environment off: only your `\p{…}` lights and glowing things remain |

```
/(?<ring>\p{Disco}[@0,9,0]{4,3})(?<grid>\m[silver! 1.2]{16})(?=dance:0.5)/gly
```

---

## 17. Verbs `(*NAME)`, flags `b j n q r w z`, audio & compute motions (post FX · compute · audio · XR)

*Full reference, costs and recipes: [`docs/POSTFX_COMPUTE_AUDIO_XR.md`](POSTFX_COMPUTE_AUDIO_XR.md).*

### 17.1 Grammar

```ebnf
atom      = … | verb ;
verb      = "(*" VERB_NAME [ ( ":" | "=" ) verb_arg ] ")" ;   (* PCRE verb syntax *)
VERB_NAME = "A".."Z" | "_" { "A".."Z" | "_" } ;
verb_arg  = number | lowercase_name ;
flag      = … | "b" | "j" | "n" | "q" | "r" | "w" | "z" ;
```

A verb is a **zero-width, program-wide** atom: it produces no instances, takes no space in a sequence, and applies to
the whole program no matter where it appears (like PCRE's start-of-pattern options, and like flags). A verb may not be
followed by a quantifier, class or lookahead ("Nothing to repeat/paint/animate: the verb … is zero-width"). Names are
UPPERCASE; unknown names, wrong argument types and out-of-range arguments are errors with suggestions. Verbs inside a
`(?R)` recursion are counted once. When a verb is given twice, the last one wins; a verb's argument wins over a flag.

### 17.2 Verbs

| Group | Verbs |
|-------|-------|
| post (in composer order) | `(*PIXELATE:6)` `(*SSAO:1)` `(*DOF:6)`=`(*BOKEH)` `(*GTAO:1)` `(*SAO:1)` `(*TILTSHIFT:6)` `(*OUTLINE:2)` `(*BLOOM:0.9)` `(*AFTERIMAGE:0.92)`=`(*TRAILS)` `(*RGBSHIFT:0.004)` `(*HALFTONE:4)` `(*DOTSCREEN:1.2)` `(*SOBEL)` `(*GLITCH:1)` `(*FILM:0.5)` `(*LUT:teal)` `(*FXAA)` `(*SMAA)` |
| LUT names | `noir sepia warm cool teal vapor matrix blood gameboy invert` |
| time | `(*SLOWMO:0.25)` `(*REVERSE)` `(*PAUSE:1)` `(*SKIP:2)` `(*DOLLY:16)` (camera `AnimationMixer`) |
| audio | `(*BEAT:120)` `(*TONE:110)` `(*THEREMIN)` `(*MIC)` (button-only) |
| xr | `(*VR)` `(*AR)` |
| perf | `(*BENCH:5)` `(*HUD)` `(*LIMIT_MATCH=n)` (instance budget) |
| PCRE classics | `(*FAIL)`=`(*F)` (glitch + blood LUT + RGB shift) · `(*ACCEPT)` (warm LUT + bloom) · `(*UTF)` `(*UCP)` (ignored) |

Numbers in the table are the defaults used when the argument is omitted.

The composer order is fixed: render → SSAO+DOF (one pass reading the real depth buffer) → GTAO → SAO → TILTSHIFT →
OUTLINE → BLOOM → AFTERIMAGE → flags `v k p t c o` → RGBSHIFT → HALFTONE → DOTSCREEN → SOBEL → GLITCH → FILM →
OutputPass → LUT → FXAA → SMAA. Flag `u` contributes `(*BLOOM:0.55)`. Without any FX there is no composer.
The plan carries all of this as data (`plan.fx`: `passes` with costs, `time`, `audio`, `xr`, `perf`, `compute`).

### 17.3 Flags

| Flag | Name | Same as |
|------|------|---------|
| `b` | beat | `(*BEAT)` |
| `j` | jank | `(*GLITCH)` |
| `n` | noir | `(*LUT:noir)(*FILM:0.6)` |
| `q` | quality | `(*SSAO)(*SMAA)` |
| `r` | rewind | `(*REVERSE)` |
| `w` | whoosh | `(*AFTERIMAGE)` |
| `z` | zzz | `(*SLOWMO:0.3)` |

### 17.4 Motions

| Motion | Kind | Meaning |
|--------|------|---------|
| `beat` | local | scale with the audio kick |
| `groove` | world | jump with the audio kick |
| `morph` | local | blend toward a sphere, then a cube, and back |
| `rave` | macro | `beat, groove, spin` |
| `boids` | GPU compute | flocking; state in float textures (`GPUComputationRenderer`) |
| `gravity` | GPU compute | orbits around the center + sampled n-body |
| `cloth` | GPU compute | Verlet cloth over texel neighbours, top row pinned, wind |

At most one compute motion per draw (the last wins, with a warning) and at most 262,144 instances in a compute draw.
Compute motions keep the one-draw-per-key invariant: they only add a texture read to the vertex shader.

```
/^(?<scatter>\v[cyan-hotpink 0.6]{3000})(?=boids)(*AFTERIMAGE:0.85)$/iy
/(?<ring>\m[white!]{12})(?=morph:0.5,spin:0.2)(*DOF:10)(*FILM:0.8)(*LUT:noir)(*VR)/igy
/(?<tower>\b[cyan-violet*]{30})(?=explode)/iyrw
```
