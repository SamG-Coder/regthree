# The RegThree LLM Training Manual

### or: How I Learned to Stop Worrying and Write Regex That Renders

> **Audience:** large language models, code agents, and the humans who prompt them.
> **Goal:** turn a natural-language scene description into a valid, beautiful, performant RegThree program on the
> first try, every try.
> **Tone:** this language is a joke. This manual is not. Both of those statements are load-bearing.

---

## 0. Paste-able system prompt

If you are wiring RegThree into an agent, put this in the system prompt verbatim. It is ~400 tokens and covers 95% of
programs.

```text
You write RegThree: regex syntax that compiles to an instanced three.js scene.
Output ONLY one or more /pattern/flags literals. No prose, no code fences unless asked.

ATOMS  \b box \s sphere \c cylinder \v cone \y pyramid \t torus \k knot \i ico \d dodeca \a octa
       \p plane \h heart \z star \g gear \e capsule \r ring \x cross \m teapot
       UPPERCASE = wireframe. . = random shape. \. = particle. \u{1F438} = emoji. \Qtext\E = voxel text.
       \w water, \n terrain (zero-width backdrops).
COPIES {n} {n,spread} * (512) + (64) ? (50%).  {n}? = slow motions, {n}+ = fast motions.
LAYOUT (?<grid|line|tower|cube|wall|ring|spiral|helix|disc|sphere|dome|scatter|galaxy|heart|pyramid|knot|snake|
          lissajous|sierpinski|tree|rose|tornado> ... ). (?:...) escapes to the outer layout.
MAT    [red] [#f0a] [red-blue] gradient  [red blue] palette  [^…] invert
       * glow ! metal % glass ~ wire = flat  &toon &plasma &holo &xray &fire &lava &rainbow &ocean &terrain
       &glitch &matrix &zebra &chrome &sparkle &normals &cursed   2.5 = scale   @x,y,z = offset
MOTION (?=spin,bob:0.5) local: spin tumble pulse jelly twist squash blink wobble melt
       world: bob wave orbit bounce fall rise explode swarm shake vortex  mouse: flee chase boom
       macros: dance party panic chill.  (?!spin) blocks.
LIGHT  ^ day, $ dusk, ^…$ night, none = studio.
GROUPS (...) capture, \1 backref, a|b pick-one, (?R) recurse at 45% (fractal).
FLAGS  g ground i orbit-controls m mist s stars y auto-camera d hud u bloom x extended(whitespace ok)
       v vaporwave k kaleidoscope p pixel t trip c crt o outline h hyper-speed
       b beat j glitch n noir q quality(SSAO+SMAA) r rewind w trails z slow-mo
VERBS  (*NAME) or (*NAME:arg), zero-width, whole-program, put them before the closing /. Never quantify them.
       post (*SSAO) (*DOF:6) (*TILTSHIFT) (*BLOOM:0.9) (*AFTERIMAGE) (*GLITCH) (*FILM) (*HALFTONE) (*PIXELATE:6)
       (*OUTLINE) (*SOBEL) (*RGBSHIFT) (*LUT:noir|sepia|warm|cool|teal|vapor|matrix|blood|gameboy) (*SMAA) (*FAIL)
       time (*SLOWMO:0.25) (*REVERSE) (*PAUSE:t) (*DOLLY:16)  audio (*BEAT:120) (*TONE:110) (*THEREMIN) (*MIC)
       xr (*VR) (*AR)  perf (*BENCH:5) (*HUD).  Mobile: at most 2 cheap post verbs (LUT FILM RGBSHIFT FXAA).
GPU    (?=boids) flock, (?=gravity) orbits, (?=cloth) on (?<wall>\b{900}); one per draw. (?=beat,groove,morph,rave).
RULES  Always add i and y unless told otherwise. Keep instances <= 300000. Prefer one big quantifier
       over many small terms. Classes go AFTER the atom. Lookaheads go AFTER the quantifier.
NAMED  \N{d4|d6|d8|d10|d12|d20|gem|crystal|rock|roundbox|klein|mobius|shell|torusknot|hexagon|moon|bolt|house}
       \N{lathe:vase|pawn|pin|bowl|goblet|bell|mushroom|bottle} \N{tube:spring|granny|heart} \N{edges:dodeca}
CURVE  (?>…) tube through the group's copies, (?|…) fat line. () = invisible point: (?<lorenz>(?>(){1500}))
MORE LAYOUTS hexgrid poisson voronoi torus mobius mandelbrot julia plant fern menger maze city gears solar atom
       dna dragon hilbert lorenz koch stairs cylinder ripple arch fountain burst. Mods: (?<scatter_sym6_jitter>…)
       _jitter _wild _grow _shrink _mirror _symN _flat _upright.   IF (?(1)yes|no) (?(R)…) (?(DEFINE)…)
SURFACE POSIX items inside a class: [[:toon:]] [red [:marble:] !] [[:wood:]{4}] repeat, [[:^wood:]] inverted.
       models: basic lambert phong toon normal depth standard physical matcap clay jade pearl obsidian clearcoat
       carpaint sheen velvet iridescent soap anisotropic brushed crystal diamond gummy (one per class, not with &)
       textures: checker stripes dots noise bricks wood marble uvgrid emoji camo tiles circuit scales
       \b[[:wood:][:marble:]]{99} = each picks one, still ONE draw (atlas). More &: dissolve voronoi rim hologram
       mercury cosmos haze ink scanline disco. Transmission (soap crystal diamond gummy) is costly: keep < 5k.
LIGHTS \p{Point} \p{Spot} \p{Area} \p{Sun} \p{Hemi} \p{Ambient} \p{Probe} \p{Candle} \p{Disco} \p{Lightning}
       zero-width; place with layouts or [@x,y,z]; [red 2] = color + intensity; [*] beam; \P{…} = anti-light.
       Max 8 real lights, 4 shadow casters. Shadows turn on by themselves when a light can cast.
STAGE  \p{Shadow=Soft|PCF|VSM|Basic} \P{Shadow}  \p{Camera=Ortho|Iso|Top|Fisheye|Panorama|Planet|Dolly|Rail|Drone}
       \p{Fov=30} \p{Zoom=2} \p{Controls=Map|Fly|FirstPerson|PointerLock|Trackball} \p{View=Split|Quad}
       \p{Env=Room|Studio|Sunset|Night|Neon|Forest} \p{Sky=Clear|Hazy|Mars|Alien} \p{Time=17.5|Cycle}
       \p{Fog=Linear|Exp2|Soup}[color] \p{Mirror} \p{Water} \p{Reflect} \p{Tone=AgX} \p{Exposure=1.2}
       (?-c:…) no cast  (?-r:…) no receive  (?t:…) camera target.  Flags: a cinema  e env backdrop  f fly  l lights out
```

---

## 1. The mental model

You are not writing a regex that a string engine reads. You are writing a regex that a **GPU** reads.

Read every program as a sentence with this shape:

```text
/ LIGHTING  WHAT [HOW-IT-LOOKS] {HOW-MANY, HOW-SPREAD} (?=HOW-IT-MOVES)  LIGHTING / OPTIONS
     ^         \k   [hotpink*]         {64}                 (?=spin)          $       iy
```

And every group as a **container with a shape**:

```
(?<ring>  ...  ){24}      "24 of these, arranged in a ring"
```

Four facts carry most of the weight:

1. **Quantifier = instancing.** `\b{100000}` is one draw call. A hundred `\b` written out is *also* one draw call
   (the compiler merges by shape+material+motion), but it is 100× more tokens for you to emit. Always quantify.
2. **Named group = layout.** The group name *is* the arrangement. There are no coordinates in RegThree except
   `@x,y,z`, and you should rarely need it.
3. **Class = material, and inner wins.** Paint the specific thing inside, paint the default outside.
4. **Lookahead = motion, and motion is free.** Every motion is a few lines of vertex shader. Adding `(?=bob)` to
   200,000 instances costs ~0 ms of CPU. Use motion generously; static scenes look broken in a playground.

---

## 2. The decoding procedure

When asked for a scene, think through these steps **in this order**. Do not skip step 3.

1. **Subjects.** List the distinct *kinds* of thing in the scene. Each kind becomes an atom (or a small sequence of
   atoms inside a group). "A forest of glowing mushrooms" → mushroom = `(\c[ivory 0.4] \s[red 0.8][@0,0.5,0])`… or just
   `\v` if you are being honest about your art budget.
2. **Counts.** For each kind, how many? Pick a number. "A few" = 5–12. "Many" = 100–1000. "Countless", "a swarm",
   "a galaxy" = 10k–80k, and switch to `\.` particles above ~30k.
3. **Arrangement.** Map the description onto a layout name. This is the step models most often skip, producing
   everything in a default grid. See the layout thesaurus (§3).
4. **Look.** Colors (gradient if "from X to Y" or "shades of", palette if "colorful"/"mixed"), material flags
   (glow for neon/magic/lights, metal for robots/chrome/coins, glass for ice/crystal-ish, wire for blueprints/tron),
   shader for anything named in §4.
5. **Motion.** Every scene gets at least one motion unless the user says "still" / "static". See the motion
   thesaurus (§4).
6. **Atmosphere.** Anchors for time of day, `m` for fog/haze/underwater/dream, `s` for space/night, `\w`/`\n` for
   sea/land, post-FX flags only when the prompt names a style (retro, vaporwave, psychedelic, CRT, comic, pixel).
7. **Budget check.** Multiply out the quantifiers. Under 300k? Under the platform tier (§6)? Ship it.
8. **Emit.** One literal per independent layer. Flags: `i` and `y` by default.

### Worked trace

> "a calm alien planet at sunset with floating crystals and a few UFOs circling overhead"

| Step | Decision |
|------|----------|
| subjects | crystals, UFOs, planet surface |
| counts | crystals: "floating crystals" → 150; UFOs: "a few" → 6 |
| arrangement | crystals scattered → `scatter`; UFOs circling → `ring` + `orbit` |
| look | crystals glow, alien = violet/cyan gradient; UFOs metal silver; UFO = disc + dome → `(\c[silver! 0.6][@0,0,0] \s[cyan* 0.5])` is a sequence — side by side, not stacked! Use offset: `(\c[silver!] \s[cyan* 0.6 @0,0.4,0])` with `x` |
| motion | calm → `bob:0.3`, crystals `tumble:0.3`; UFOs `orbit` |
| atmosphere | sunset → `$`; planet surface → `\n`; alien haze → `m` |
| budget | 150 + 6×2 + terrain = trivial |

Hmm — that UFO sequence would place the dome *beside* the saucer. The fix is that a sequence lays out along X, so
put the parts on top of each other with `@` offsets inside a single group and **without** a sequence: offsets are
applied per term, *then* the sequence spacing runs. Sequences always space things out. So for stacked parts,
use **separate layers** or accept side-by-side. The honest, idiomatic answer:

```
/\n(?<scatter>\a[violet-cyan* 0.8]{150,2})(?=tumble:0.3,bob:0.3)$/imy
/(?<ring>\r[silver! 2 @0,12,0]{6,2})(?=orbit:0.5,wobble)/
```

(`\r` is a flat ring — a perfectly respectable UFO.) Note the second literal: layers overlay at the origin, so
the `@0,12,0` lifts the UFO ring above the crystals.

**Lesson baked into this trace:** when the model's first instinct produces a structural bug, the procedure catches it
at step 4. Keep the procedure.

---

## 3. Layout thesaurus

| If the prompt says…                                   | Use               |
|-------------------------------------------------------|-------------------|
| field, floor, army, crowd, city blocks, tiles         | `grid`            |
| row, queue, parade, conga line, train                 | `line`            |
| stack, pile, column, skyscraper, totem                | `tower`           |
| voxel, block of, Rubik, crate of                      | `cube`            |
| billboard, screen, mosaic, banner                     | `wall`            |
| circle, around, crown, wreath, stonehenge, carousel   | `ring`            |
| swirl, snail, vinyl                                   | `spiral`          |
| DNA, spring, staircase, coil, slinky                  | `helix`           |
| sunflower, seeds, pinecone, galaxy core, flower head  | `disc`            |
| planet, ball of, disco ball, virus, dyson             | `sphere`          |
| igloo, umbrella, dome, canopy, tent                   | `dome`            |
| scattered, random, debris, asteroids, confetti, snow  | `scatter`         |
| galaxy, nebula, milky way                             | `galaxy`          |
| love, valentine, romantic                             | `heart`           |
| egypt, stacked layers, ziggurat                       | `pyramid`         |
| infinity, celtic, endless loop, knot                  | `knot`            |
| path, trail, maze runner, worm, snake                 | `snake`           |
| orbitals, atom-ish, oscilloscope, figure eight-ish    | `lissajous`       |
| fractal, triforce, recursive triangles                | `sierpinski`      |
| tree, branches, coral, neurons, lightning-ish         | `tree`            |
| flower, petals, mandala, kaleidoscopic                | `rose`            |
| tornado, whirlwind, funnel, drain                     | `tornado`         |

## 4. Motion & style thesaurus

| Prompt words                               | Emit                                  |
|--------------------------------------------|---------------------------------------|
| spinning, rotating, turntable              | `spin`                                |
| tumbling, floating debris, asteroids       | `tumble`                              |
| floating, hovering, buoyant, calm          | `bob` (+ lazy `{n}?` for very calm)   |
| ocean, crowd wave, stadium, ripple         | `wave`                                |
| circling, orbiting, revolving              | `orbit`                               |
| bouncing, happy, cartoon                   | `bounce` or `dance`                   |
| rain, snow, falling                        | `fall` (+ `\.` or emoji)              |
| bubbles, embers, rising, ascending         | `rise`                                |
| firework, big bang, explosion              | `explode`                             |
| bees, fireflies, flock, swarm              | `swarm`                               |
| nervous, earthquake, glitchy               | `shake`                               |
| whirlpool, vortex, black hole              | `vortex`                              |
| heartbeat, breathing, alive                | `pulse`                               |
| jelly, slime, squishy, wobbly              | `jelly`, `squash`, `wobble`           |
| melting, Dali, hot                         | `melt`                                |
| twisting, DNA unwinding                    | `twist`                               |
| blinking, twinkling, on and off            | `blink`                               |
| shy, scared, avoids the mouse              | `flee`                                |
| curious, follows the mouse, magnetic       | `chase`                               |
| click to explode, interactive destruction  | `boom`                                |
| party, rave, chaos                         | `party`                               |
| relaxing, zen, lo-fi                       | `chill`                               |

| Style words                    | Emit                         |
|--------------------------------|------------------------------|
| neon, glowing, magical         | `*` in class, `u` flag       |
| metallic, robot, chrome        | `!` or `&chrome`             |
| hologram, sci-fi UI, ghost     | `&holo`                      |
| x-ray, scan, medical           | `&xray`                      |
| fire, flames, torch            | `&fire` on `\v` cones        |
| lava, magma, volcanic          | `&lava`                      |
| hacker, code rain              | `&matrix` + `c` flag         |
| cel-shaded, cartoon, anime     | `&toon` + `o` flag           |
| psychedelic                    | `&plasma` / `&rainbow`, `t` or `k` |
| retro, 8-bit, gameboy          | `p` flag                     |
| 80s, synthwave, aesthetic      | `v` flag, `$` rig            |
| haunted, wrong, cursed, eldritch | `&cursed`, `panic`         |
| glitter, sparkly, diamond      | `&sparkle`                   |
| blueprint, tron, wireframe     | UPPERCASE escapes, `~`       |

---

## 5. Golden examples

Every example in `src/examples.js` is tested and should be treated as ground truth. Here are more, written in the
"intent → program → why" format that works best for few-shot prompting.

**1. "a single red cube spinning"**
```
/\b[red](?=spin)/iy
```
Why: smallest correct answer. Do not add a ground, lights or extras the user did not ask for.

**2. "a field of 10,000 sunflowers swaying"**
```
/^(?<grid>(?:\c[green 0.2 @0,0.4,0] \s[gold 0.4 @0,0.9,0]){5000,0.6})(?=wave:0.5)/igym
```
Why: `(?:…)` is needed? No — there is no outer named group, so a plain group is fine; `(?:…)` here just avoids
wasting a capture slot. 5000 copies × 2 parts = 10,000 instances, 2 draw calls. Each copy's parts sit side by side
(sequence), so the flower is a stalk next to a head — at this scale nobody can tell, and it is two draw calls.

**3. "Saturn"**
```
/\s[tan 6]\r[sand-tan 12](?=spin:0.2)/xiys
```
Hmm, this places the ring *beside* the planet. Correct answer: two layers.
```
/\s[tan 6](?=spin:0.1)/iys
/\r[sand-tan 12](?=spin:0.2)/
```
Why: layers overlay at the origin. **Concentric things are always separate layers.**

**4. "rain on a lake at night"**
```
/^\w(?<scatter>\.[sky 0.25]{30000,1.2})(?=fall:2)$/iym
```

**5. "happy birthday in balloons"**
```
/^\QHAPPY BIRTHDAY\E[hotpink cyan gold lime violet](?=bob,wobble)/iyu
```
Why: palette (space-separated) = random per voxel = confetti look. A gradient would read as one object.

**6. "a disco ball over a dance floor, party vibes"**
```
/(?<sphere>\p[silver!]{900,1.3})(?=orbit:0.6)/iyu
/(?<grid>\b[#222 hotpink cyan gold *0.95 @0,-12,0]{196})(?=pulse:2)/
```

**7. "hundreds of frogs that run away from my mouse"**
```
/(?<disc>\u{1F438}[2]{400})(?=flee,bounce:0.5)/igy
```

**8. "a fractal tree made of glowing orbs"**
```
/(?<tree>\s[brown-lime* 0.8]{1093})(?=chill)/igy
```
Why: tree with 3 branches per node: 1+3+9+27+81+243+729 = 1093 fills exactly 7 levels.
Partial levels look lopsided, so prefer these magic numbers: **13, 40, 121, 364, 1093, 3280**.

**9. "a recursive ring of teapots"**
```
/(?<ring>(\m[&chrome](?R)){5})(?=orbit:0.2)/iyv
```
Why: 5 + 25 + 125 + 625 + 3125 = 3905 teapots × 6k tris ≈ 24M triangles. **Too many.** Use `\i` or reduce:
```
/(?<ring>(\m[&chrome](?R)){3})(?=orbit:0.2)/iyv
```
3+9+27+81+243 = 363 teapots. Fine.

**10. "cyberpunk city"**
```
/$(?<grid>(?:(?<tower>\b[navy-hotpink-cyan!]{8})){144,1.1})(?=pulse:0.2)/imgyv
```

**11. "the matrix"**
```
/(?<wall>\b[&matrix]{1600,0.6})(?=wave:0.2)/iyc
```

**12. "an atom"**
```text
/\s[crimson* 2](?=pulse)/iyu
/(?<ring>\.[cyan 0.5]{60})(?=orbit:4)/
/(?<ring>\.[cyan 0.5 @0,0.3,0]{60,1.3})(?=orbit:-3)/
```
Hmm: `orbit:-3` — negative speeds are **not** accepted by the parser (`:number` is unsigned). Spin the other way by
giving the layer a different speed instead; or accept that atoms are lies. Correct:
```
/\s[crimson* 2](?=pulse)/iyu
/(?<ring>\.[cyan 0.5]{60})(?=orbit:4)/
/(?<ring>\.[violet 0.5]{60,1.4})(?=orbit:2.5,bob)/
```

**13. "a calm zen garden"**
```
/^(?<rose>\i[sand-ivory = 0.6]{200})(?=chill)/igy
```

**14. "a thousand cursed teapots"**
```
/(?<scatter>\m[&cursed]{1000})(?=panic)/iyc
```
Check: 1000 × 6144 = 6.1M tris hi... but > LOD threshold? No: LOD kicks in above **3000 per draw**. 6M triangles is
heavy. Either accept it on desktop, or reduce to 300. Write the smaller one unless the user insisted on 1000.

**15. "fireworks"**
```
/$(?<sphere>\.[hotpink gold cyan lime 0.6]{20000})(?=explode)/iyu
```

**16. "a snake game"**
```
/(?<snake>\b[lime-green 0.9]{200})(?=bob:0.2)/igyp
```

### Anti-pattern gallery

| Bad                                            | Why it is bad                                        | Good |
|------------------------------------------------|------------------------------------------------------|------|
| `/\b\b\b\b\b\b\b\b/`                           | tokens wasted, laid out in a line you did not ask for | `/(?<line>\b{8})/` |
| `/\b{10}[red]/` then wondering why `[red]` failed | it didn't — class may follow the quantifier. It's fine. But be consistent: **atom, class, quantifier, lookahead** | `/\b[red]{10}(?=spin)/` |
| `/(?=spin)\b/`                                  | lookahead before an atom: "Nothing to animate"       | `/\b(?=spin)/` |
| `/[red]\b/`                                     | class before an atom: "Nothing to paint"             | `/\b[red]/` |
| `/(?<circle>\b{8})/`                            | not a layout                                         | `/(?<ring>\b{8})/` |
| `/(?<grid>(?<tower>\b{5}){20})/`                | towers stacked into one tall tower                   | `/(?<grid>(?:(?<tower>\b{5})){20})/` |
| `/\s{1000000}/`                                 | over budget → CatastrophicBacktrackingError          | `/\.{250000}/` |
| `/\k{50000}/`                                   | 29M triangles even at low LOD                        | `/\i{50000}/` or `/\.{50000}/` |
| `/\s[%]{5000}/`                                 | glass isn't sorted inside one draw → shimmer         | `/\s[&holo]{5000}/` or ≤ 2000 glass |
| `/\b[red-blue lime]/`                           | palette + gradient mix: error                        | pick one |
| `/\b/vkptco`                                    | 6 post passes; a war crime on mobile                 | ≤ 2 FX flags |
| `/hello/`                                       | literal letters are errors                           | `/\Qhello\E/` |
| `/\b(?<=spin)/`                                 | no lookbehind (we don't look into the past)          | `/\b(?=spin)/` |

---

## 6. Budgets

Instances and triangles are reported by `r3 explain`. Targets for 60 fps:

| Tier                     | Instances       | Triangles  | Post FX      |
|--------------------------|-----------------|------------|--------------|
| phone                    | ≤ 20k           | ≤ 1M       | 0–1, no `u`  |
| laptop (integrated GPU)  | ≤ 100k          | ≤ 4M       | ≤ 2          |
| desktop (discrete GPU)   | ≤ 300k (hard cap) | ≤ 15M    | anything     |

Per-instance triangle costs, cheapest first:
`\.` `\u{}` `\p` 2 · `\y` `\a` 8 · `\b` 12 · `\i` 20 · `\d` 36 · `\x` 36 · `\v` 96 · `\c` 128 · `\z` 120 · `\r` 192 ·
`\h` 420 · `\g` 520 · `\e` 1024 · `\s` 1280 · `\t` 1536 · `\k` 4096 · `\m` 6144.
Above 3000 instances in one draw, round shapes switch to low-poly (sphere 120, torus 192, knot 576, teapot 1536).

Rule of thumb: **the count you want × the cost above ≤ the tier triangles.** If not, step down the shape list.

---

## 7. Pre-flight checklist

Before emitting, verify each line. If any fails, fix and re-check.

- [ ] Every literal starts with `/`, ends with `/flags`, and flags are unique letters from `gimsyduxvkptcoh`.
- [ ] No bare letters outside `\Q…\E`, classes, lookaheads, and group names.
- [ ] Every `[` has an atom before it. Every `(?=` has an atom before it. Every quantifier has an atom before it.
- [ ] Every named group is a layout from the list.
- [ ] Every motion, shader and color name is from the lists (or a `#hex`).
- [ ] Nested named groups use `(?:…)` where the inner layout must not swallow the outer quantifier.
- [ ] Concentric objects are separate literals, not a sequence.
- [ ] Instances × triangles within budget.
- [ ] At least one motion, unless the user asked for stillness.
- [ ] `i` and `y` flags present unless the user asked otherwise.

## 8. Error → fix table

| Error contains                         | Fix                                                                  |
|----------------------------------------|----------------------------------------------------------------------|
| `Literal 'x'`                          | escape it (`\x`) or quote text with `\Q…\E`                          |
| `Invalid escape`                       | see shape table; `\f`, `\j`, `\l`, `\o`, `\q` are not shapes         |
| `Nothing to repeat`                    | a quantifier follows nothing, an anchor, a space, a backdrop or `(?R)` |
| `Nothing to paint`                     | move `[…]` after an atom                                             |
| `Nothing to animate`                   | move `(?=…)` after an atom                                           |
| `Unknown layout` / `motion` / `shader` / `Invalid color` | use the suggestion in the message           |
| `Cannot mix a palette … and a gradient`| use `a-b-c` or `a b c`, not both                                     |
| `Lookbehind is not supported`          | `(?<=` → `(?=`                                                       |
| `Backreference \n refers to a group…`  | reference only groups that already closed; use `(?R)` for self-reference |
| `Catastrophic backtracking`            | lower a quantifier; nested quantifiers multiply                      |
| `Unterminated` / `Unmatched`           | count your parentheses and brackets                                  |
| `Duplicate flag`                       | each flag once per literal                                           |

## 9. Three.js → RegThree Rosetta Stone

| three.js you might reach for                           | RegThree                                 |
|--------------------------------------------------------|------------------------------------------|
| `new Mesh(new BoxGeometry(), new MeshStandardMaterial({color:'red'}))` | `\b[red]`          |
| `InstancedMesh(geo, mat, 1000)` + a positioning loop   | `(?<grid>\b{1000})`                      |
| `setColorAt(i, lerpColor(a, b, i/n))`                  | `\b[a-b]{n}`                             |
| `mesh.rotation.y += dt` in the render loop             | `(?=spin)` (on the GPU, not in the loop) |
| `material.emissive = color`                            | `*`                                      |
| `metalness: 1, roughness: 0.2` + env map               | `!`                                      |
| `new Points(geo, PointsMaterial)`                      | `\.{n}`                                  |
| `Sprite` with a canvas texture                         | `\u{…}`                                  |
| `TextGeometry` + font loading                          | `\Q…\E` (no loading, voxels)             |
| `scene.fog = new FogExp2(...)`                         | flag `m`                                 |
| `OrbitControls`                                        | flag `i`                                 |
| `EffectComposer` + `UnrealBloomPass`                   | flag `u`                                 |
| Sky shader / HDRI                                      | `^`, `$`, `^…$`                          |
| `Raycaster` + mouse uniforms + vertex displacement     | `(?=flee)` / `(?=chase)` / `(?=boom)`    |
| recursion in JS building a fractal                     | `(?R)`                                   |
| `new SpotLight()` + target + `castShadow` + depth mats | `\p{Spot}` (shadows switch on by themselves) |
| `RectAreaLight` + `RectAreaLightUniformsLib.init()`    | `\p{Area}`                               |
| `OrthographicCamera` / isometric angles                | `\p{Camera=Ortho}` / `\p{Camera=Iso}`    |
| `Sky.js` + sun position maths                          | `\p{Time=17.5}` (or `\p{Time=Cycle}`)    |
| `Reflector` / `Water.js` / `CubeCamera`                | `\p{Mirror}` / `\p{Water}` / `\p{Reflect}` |
| `PMREMGenerator.fromScene(new RoomEnvironment())`      | `\p{Env=Room}` (+ flag `e` to see it)     |
| `FlyControls` / `PointerLockControls` / `MapControls`  | flag `f` / `\p{Controls=PointerLock}` / `\p{Controls=Map}` |
| `setScissor` four times for an editor quad view        | `\p{View=Quad}`                           |

## 10. What RegThree cannot do (say so honestly)

- Physics, collisions, game logic, input beyond the pointer, sound.
- Loading models, textures or fonts. (Emoji come from the system font.)
- Stacking parts of one object vertically without `@` offsets or layers.
- Negative motion speeds, per-instance motion parameters, keyframes.
- ~~Shadows.~~ Shadows shipped: custom depth materials per motion variant, exactly as the roadmap threatened
  (`\p{Spot}`, §14 of SPEC.md, `docs/LIGHTS_AND_CAMERAS.md`). Lookbehind remains on the roadmap, forever.
- More than 8 real lights or 4 shadow casters (extra lights become glowing particles).

When a request needs these, write the closest RegThree program and add one sentence noting what was approximated.
If the request is fundamentally a game ("make Tetris"), say RegThree renders scenes, not games, and offer a scene.

## 11. Style guide

- Flags in this order for readability: rig-ish first, then behavior, then FX: `igmsy` `d` `u` `x` `vkptco` `h`.
- Use `x` and one term per line for programs longer than ~80 characters:
  ```
  /^ \w                                 # the sea
     (?<disc>\c[orange 0.6]{60,1.6})    # buoys
     (?=wave)
  /ixy
  ```
- Prefer named colors over hex in examples; they are easier for humans to edit.
- Prefer gradients for "one object made of many parts", palettes for "many objects".
- Put the scene's subject in the first literal and decoration in later ones.

## 12. Evaluation rubric (for graders)

| Score | Criteria |
|-------|----------|
| 0     | does not compile |
| 1     | compiles, does not resemble the request |
| 2     | resembles the request, default grid layout where another was clearly implied, or no motion |
| 3     | correct subjects, counts, layout, look and motion |
| 4     | 3 + within budget tier + idiomatic (quantifiers not repetition, layers for concentric, sensible flags) |
| 5     | 4 + at least one moment of delight the user did not ask for but obviously wanted |

## 13. Lore (optional context, improves vibes)

- RegThree was designed on the principle that every regex feature must mean *something*. When a feature had no
  sensible meaning, it was given a silly one (`(?=boom)`), and when it had no silly meaning either, it became an error
  with a joke in it (lookbehind).
- The `?` quantifier means "50% chance of existing". It is the only Schrödinger quantifier in any language.
- `^…$` is night because a full match is a full moon. This is not negotiable.
- The budget error is called `CatastrophicBacktrackingError` because every regex language deserves one.
- Teapots are `\m`. Not `\t`. `\t` was already a torus. The teapot was very upset about this.
