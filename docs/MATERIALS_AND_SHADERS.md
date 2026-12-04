# Materials, Textures and Shaders

### `[[:what-it-is-made-of:]]`

> In POSIX, `[[:alpha:]]` matches "a letter". In RegThree, `[[:marble:]]` matches "a thing made of marble".
> The joke is the syntax. The shaders are real.

This document covers everything a class (`[…]`) can say about *surface*: the three.js material model, procedural
textures and texture atlases, and the `&shader` presets. Part 2 is a GLSL deep-dive written for AIs that want to add
their own. It is normative for `src/compile-materials.js`, `src/glsl-materials.js` and `src/runtime/materials.js`.

---

## 1. The syntax

A **POSIX bracket expression** inside a class picks a material model or a texture. Everything else in the class
(colors, `* ! % ~ =`, scale, `@x,y,z`) still works and combines with it.

| You write                         | It means                                                              |
|-----------------------------------|-----------------------------------------------------------------------|
| `\k[[:toon:]]`                    | a knot with `MeshToonMaterial`                                        |
| `\b[[:wood:]]`                    | a box with the procedural wood texture                                |
| `\b[[:wood:]{4}]`                 | … repeated 4× in u and v                                              |
| `\b[[:wood:]{4,2}]`               | … 4× in u, 2× in v                                                    |
| `\b[[:^wood:]]`                   | … with inverted colors (PCRE's negated POSIX class, `[[:^alpha:]]`)   |
| `\b[[:wood:][:marble:][:bricks:]]{90}` | 90 boxes, each picks one texture (palette semantics, seeded) — **one draw call** |
| `\s[red [:marble:] !]`            | red-tinted marble, metal                                              |
| `\k[[:physical:] [:checker:] *]`  | physical material + checker texture + glow                            |

Why this is still regex: `[[:alpha:]]` and `[[:^alpha:]]` are real POSIX/PCRE syntax, and inside a regex character
class `{4}` is just three literal characters, so `[[:wood:]{4}]` is a perfectly valid (if pointless) regex.

```
/\b[[:wood:][:marble:][:bricks:]]{90}(?=tumble:0.3)/iy
```

### 1.1 Material models

One per class. Colors multiply the material's color; textures multiply on top.

| `[:name:]`      | three.js                     | Notes                                                       |
|-----------------|------------------------------|-------------------------------------------------------------|
| `basic`         | `MeshBasicMaterial`          | unlit; the cheapest thing that is not black                 |
| `lambert`       | `MeshLambertMaterial`        | matte, no specular                                          |
| `phong`         | `MeshPhongMaterial`          | plastic shine; `!` makes it a mirror-ish specular           |
| `toon`          | `MeshToonMaterial`           | 3-step `gradientMap` (a 3×1 `DataTexture`, nearest filter)  |
| `normal`        | `MeshNormalMaterial`         | ignores color; shows view-space normals                     |
| `depth`         | custom shader                | linear depth across the scene's bounding sphere, white = near |
| `standard`      | `MeshStandardMaterial`       | the default, explicitly                                     |
| `matcap`        | `MeshMatcapMaterial`         | procedural studio matcap (painted on a canvas at runtime)   |
| `clay` `jade` `pearl` `obsidian` | `MeshMatcapMaterial` | four more procedural matcaps                         |
| `physical`      | `MeshPhysicalMaterial`       | light clearcoat                                             |
| `clearcoat`     | physical                     | clearcoat 1, clearcoatRoughness 0.04                        |
| `carpaint`      | physical                     | metallic base under a mirror clearcoat                      |
| `sheen`         | physical                     | sheen 1 (fabric)                                            |
| `velvet`        | physical                     | rough pink-white sheen                                      |
| `iridescent`    | physical                     | thin-film iridescence 100–800 nm                            |
| `soap`          | physical                     | transmission 1 + iridescence, IOR 1.1, double-sided         |
| `anisotropic`   | physical                     | anisotropy 1                                                |
| `brushed`       | physical                     | brushed metal (anisotropy 0.8, rotated 90°)                 |
| `crystal`       | physical                     | transmission 1, thickness 0.6, IOR 1.5                      |
| `diamond`       | physical                     | transmission 1, IOR 2.42, **dispersion 5**                  |
| `gummy`         | physical                     | transmission 0.85, thickness 1.5, IOR 1.35                  |

```
/(\k[[:basic:]] \k[[:lambert:]] \k[[:phong:]] \k[[:toon:]] \k[[:normal:]] \k[[:depth:]])(?=spin:0.3)/iy
```

```
/$(?<ring>(\a[[:diamond:] white 1.2]|\s[[:soap:] white]|\d[[:crystal:] cyan]){18,1.2})(?=spin:0.3,bob:0.5)/igy
```

A class cannot have both a model and a `&shader` (it is an error: "Pick one"). A model cannot be negated
(`[[:^toon:]]` is an error; use `[^…]` to invert colors) and cannot take a repeat.

### 1.2 Procedural textures

All painted at runtime on a 256×256 canvas per tile. No network, no image files, no excuses.

| `[:name:]` | Looks like                                   | Height (→ normal map)     | Roughness            |
|------------|----------------------------------------------|---------------------------|----------------------|
| `checker`  | 8×8 white / charcoal                         | white squares raised      | dark squares glossy  |
| `stripes`  | diagonal red / white candy stripes           | white raised              | 0.4                  |
| `dots`     | white polka dots on pink                     | hemispherical bumps       | dots glossy          |
| `noise`    | 6-octave fbm grayscale                       | the noise                 | follows the noise    |
| `bricks`   | running-bond bricks, varied red, mortar      | mortar recessed           | rough                |
| `wood`     | warped growth rings + fibers                 | rings                     | rings rougher        |
| `marble`   | white with dark veins                        | veins recessed            | polished             |
| `uvgrid`   | UV debug: lettered 8×8 cells, red = u, green = v, origin marker | luminance | luminance |
| `emoji`    | a wallpaper of 🐸🍕🦄🌈🔥💀👾🍩🌵🧀🐙✨           | luminance                 | luminance            |
| `camo`     | three-layer woodland camouflage              | the layers                | 0.9                  |
| `tiles`    | bevelled bathroom tiles + grout              | bevels                    | glossy tiles         |
| `circuit`  | PCB: gold traces, pads, black chips          | luminance                 | luminance            |
| `scales`   | overlapping fish/dragon scales               | each scale domed          | edges rougher        |

Every texture produces **three maps at once**: color (`map`, sRGB), a tangent-space **normal map** derived from the
height field by central differences, and a **roughness map** (`roughnessMap`, used by standard/physical). Bump is
therefore always on; there is nothing to configure. Models that do not support a map simply ignore it (`basic` takes
only `map`, `normal` takes only `normalMap`).

All painters except `circuit` tile seamlessly (the noise is periodic), so `{8}` repeats look continuous.

A textured instance with no color is **white** (so the texture shows its own colors). Give it a color to tint it:
`[gold [:marble:]]`.

```
/^(?<pyramid>\b[[:wood:]{2}]{55})(?=bob:0.2)/igy
```

### 1.3 Atlases: why textures cost zero extra draw calls

The draw key is `(geometry, material flags, model, motions, textured?)` — **not** which texture. Every textured
instance with the same geometry/model/motions goes into one draw, and that draw gets an **atlas**: the union of all
textures its instances use, packed into a G×G grid (G = ⌈√n⌉, 256 px per tile, 4 px gutter). Each instance carries a
`vec4 rtTex = (tile, repeatU, repeatV, seed)` instanced attribute; the shader picks its tile. So

```
/(?<grid>\b[[:checker:][:stripes:][:dots:][:noise:][:bricks:][:wood:][:marble:][:uvgrid:][:emoji:][:camo:][:tiles:][:circuit:][:scales:]]{144})(?=tumble:0.2)/iy
```

is **one draw call** with a 4×4 atlas, and merging even works across terms and literals: `\b[[:wood:]]{9}` in one
layer and `\b[[:^checker:]]{9}` in another share a draw. `explain` shows the atlas as `tex:checker^+wood`.

The `seed` component offsets each instance's UVs, so 500 wooden crates are not cut from the same plank.

### 1.4 New `&shader` presets

Same slot as the classic presets (`[&name]`), same motion support. They also read textures: in a preset, `vC` is the
instance color **times** the texture, so `\s[&voronoi [:wood:]]` gives wooden cells.

| `&name`     | What it does                                                                                    |
|-------------|--------------------------------------------------------------------------------------------------|
| `dissolve`  | fbm threshold animates per instance; `discard` below it, molten orange edge above it. Double-sided. |
| `voronoi`   | animated 3D cellular noise (F1/F2), cells tinted by hash, glowing borders                         |
| `rim`       | dark body + strong fresnel rim in the instance color                                              |
| `hologram`  | additive; fresnel, scan bands, flicker, horizontal glitch slices in the vertex shader             |
| `mercury`   | liquid metal: animated blobby vertex displacement + rippled sky/ground reflection                 |
| `cosmos`    | galaxy skin: refracted starfield + nebula fbm *inside* the object                                 |
| `haze`      | heat-haze: noise-warped normals, rising shimmer bands                                             |
| `ink`       | toon outline: 3 bands, silhouette ink line from `dot(n,V)`, screen-space hatching in the shadows   |
| `scanline`  | CRT skin: RGB phosphor mask, scanlines, rolling bar, a plasma "broadcast" on every face           |
| `disco`     | mirror ball: 10×10×10 facet grid, gap grout, random facets flash in rainbow colors                 |

```
/(\s[&dissolve 2] \s[&voronoi 2] \s[&rim cyan 2] \s[&hologram cyan 2] \s[&mercury 2])(?=spin:0.3)/iy
```

```
/\s[&disco 4 @0,6,0](?=spin:0.3)/ /(?<disc>\e[[:velvet:] hotpink violet cyan]{40,0.9})(?=dance)/iy
```

### 1.5 Errors

```text
/\b[[:tooon:]]/     Unknown material/texture [:tooon:]. Did you mean [:toon:]?
/\b[[:alpha:]]/     [:alpha:] is a real POSIX class, but RegThree has no alphabet.
/\b[[:toon:] &plasma]/   Pick one: [:toon:] (a material model) or &plasma (a custom shader), not both
/\b[[:toon:][:phong:]]/  A class can only have one material model (already [:toon:])
/\b[[:^toon:]]/     a material model cannot be negated (only textures can: [:^checker:])
/\b[[:toon:]{3}]/   Repeat {…} only applies to textures
/\b[[:checker]/     Unterminated POSIX class: expected [:name:]
/\b[red [x]]/       Nested '[' in a class: only POSIX items like [:toon:] or [:checker:] may appear here
```

Lint warnings: more than 5000 transmissive instances (transmission re-renders the scene), textures on `\.`/emoji
(ignored: sprites draw their own pixels), more than 36 textures in one atlas.

---

## 2. GLSL deep-dive (for AIs adding materials or presets)

You will be asked to "just add a shader". Here is everything that bites, in the order it bites.

### 2.1 Two kinds of material, one motion system

RegThree has exactly two ways to make a surface:

1. **A built-in three.js material** (`MeshStandardMaterial`, `MeshToonMaterial`, …) whose shader we *edit* in
   `onBeforeCompile` ("chunk surgery"). You get three's lighting, shadows-ready code, env maps, tone mapping and
   color management for free.
2. **A `ShaderMaterial` preset** (`&name`), where we write the whole shader and fake the lighting with
   `rtLight()` from `COMMON`. Total control, no PBR.

Both must support every GPU motion (`(?=spin)`, `(?=orbit)`, `(?=flee)`…). Motions are GLSL generated by
`motionGLSL()` in `src/glsl.js`: a function `rtMotion(inout vec3 p, inout vec3 n)` that deforms the vertex and
computes `mat4 rtIM`, the *animated* instance matrix.

### 2.2 Chunk surgery, done chunk-agnostically

three's shaders are assembled from `#include <chunk>` lines that are expanded **after** `onBeforeCompile` runs. So in
`onBeforeCompile` you see the includes, not their contents, and you edit by replacing include lines.

The core runtime hooks `#include <beginnormal_vertex>`; that works for `MeshStandardMaterial` but **not** for
`MeshBasicMaterial`, whose vertex shader only includes `beginnormal_vertex` inside
`#if defined( USE_ENVMAP ) || defined( USE_SKINNING )`. `injectVertex()` in `src/glsl-materials.js` avoids depending
on any optional chunk:

```glsl
// declarations are inserted right BEFORE main(), never after #include <common>
// (MeshNormalMaterial's fragment shader has no <common> at all — learned the hard way)
<COMMON> <rtMotion…> attribute vec4 rtTex; varying vec4 vRtTex;
void main() {
  vec3 rtP = position, rtN = normal;
  rtMotion(rtP, rtN);           // reads the REAL instanceMatrix attribute
  vRtTex = rtTex;
#define instanceMatrix rtIM     // from here on, every chunk sees the animated matrix
  ...
#include <beginnormal_vertex>
  objectNormal = rtN;           // only where the chunk exists
  ...
#include <begin_vertex>
  transformed = rtP;
```

The `#define` is the whole trick. The preprocessor is textual: `rtMotion`'s body was written *above* the define, so it
reads the real attribute; `defaultnormal_vertex`, `project_vertex` and `worldpos_vertex` are expanded *below* it, so
they multiply by `rtIM`. Normals, positions, world positions and env reflections all follow the animation without
editing a single one of those chunks.

**Always set `customProgramCacheKey`.** three caches programs by material type + parameters. Two materials with the
same type but different `onBeforeCompile` output will otherwise share one program and one of them will animate with
the other's motions. Our key is `r3mat|model|motions|textured|glow`.

### 2.3 Fragment surgery: the atlas lookup

To sample a tile instead of the whole texture we replace three lookups. Because chunks are not expanded yet, we expand
them ourselves from `THREE.ShaderChunk` and rewrite the call inside:

| Include                        | Original call                                   | Becomes                         |
|--------------------------------|-------------------------------------------------|---------------------------------|
| `map_fragment`                 | `texture2D( map, vMapUv )`                      | `rtAtlas( map, vMapUv )`        |
| `normal_fragment_maps`         | `texture2D( normalMap, vNormalMapUv )`          | `rtAtlas( normalMap, vNormalMapUv )` |
| `roughnessmap_fragment`        | `texture2D( roughnessMap, vRoughnessMapUv )`    | `rtAtlas( … )`                  |

`rtAtlas` is:

```glsl
vec4 rtAtlas(sampler2D s, vec2 uv) {
  float G = rtAtlasGrid.x, pad = rtAtlasGrid.y;
  float tile = mod(floor(vRtTex.x + 0.5), G * G);          // +0.5: an interpolated "integer" may arrive as 2.99999
  vec2 u = uv * vRtTex.yz + fract(vRtTex.w * vec2(7.31, 3.17)); // repeat + per-instance offset
  vec2 cell = vec2(mod(tile, G), floor(tile / G));
  float span = (1.0 - 2.0 * pad) / G;
  vec2 a = (cell + pad) / G + fract(u) * span;
  return textureGrad(s, a, dFdx(u) * span, dFdy(u) * span);
}
```

The `textureGrad` matters. `fract(u)` jumps from 1 to 0 at every repeat seam; plain `texture()` derives the mip level
from the screen-space derivative of `a`, which is huge across that jump, so the GPU picks the 1×1 mip and you get a
visible one-pixel line on every seam. Passing the derivatives of the *unwrapped* `u` keeps mip selection smooth.
The 4 px gutter keeps bilinear and low-mip taps from bleeding into the neighbor tile (it is not perfect at the
smallest mips — at that distance nobody can see which texture it is anyway).

Normal mapping keeps working without tangents: with no `tangent` attribute three builds the TBN from
`dFdx/dFdy(vNormalMapUv)` (`getTangentFrame`). We pass the *unscaled* UVs there, and a positive uniform scale or an
offset does not change the frame's orientation, so tiling never breaks the lighting.

### 2.4 Color space: the four places colors change meaning

1. **Instance colors** are authored in sRGB (`#ff00aa`) and converted to linear once on the CPU
   (`Color.setRGB(r, g, b, SRGBColorSpace)`) before upload. Shaders only ever see linear.
2. **Color textures** (atlas color, matcaps, emoji) are tagged `SRGBColorSpace`. three uploads them as `SRGB8_ALPHA8`,
   so the GPU decodes to linear *during sampling* (and filters in linear, which is correct).
3. **Data textures** — normal, roughness, the toon ramp — must be `NoColorSpace`. Tag a normal map as sRGB and every
   normal tilts toward +Z after decoding; the surface looks inexplicably flat and you will blame the light.
4. **Output.** Built-in materials end with `#include <tonemapping_fragment>` and `#include <colorspace_fragment>`.
   Every `ShaderMaterial` preset must end with those two lines too, after writing `gl_FragColor`, or your preset
   will be the only thing in the scene that skips ACES and sRGB encoding (it will look washed-out next to
   everything else, or blow out under bloom).

The procedural normal map is computed from a canvas whose y axis points **down**, while UV v points **up** (textures
are uploaded with `flipY`). three expects OpenGL-convention (+Y = up) normal maps, so the v-derivative is negated
when encoding. Get this wrong and bricks look lit from below.

### 2.5 Tone mapping and "why is my glow gray"

The renderer uses `ACESFilmicToneMapping`. ACES compresses highlights, so a color of `vec3(1.0)` does **not** come
out white; it comes out ~0.8. Presets that want to glow write values well above 1 (`col *= 2.5`, sparkles `* 4.0`).
Additive presets (`hologram`, `holo`, `xray`, `fire`) skip fog and do not write depth; set `additive: true` and the
material is built with `AdditiveBlending`, `depthWrite: false`, `DoubleSide`.

Glow on built-in materials (`*`) adds `diffuseColor.rgb * 1.1` to `totalEmissiveRadiance` after
`emissivemap_fragment` — `diffuseColor` already includes the texture and the instance color at that point, so a glowing
checker glows in its own pattern.

### 2.6 Precision

* WebGL2 fragment shaders default to `highp` in three (`precision highp float` in the prefix), but **mobile GPUs may
  implement mediump faster**; the hash functions in `COMMON` (`fract(sin(x)*43758.5)`) degrade badly at mediump and
  at large arguments. Keep hash inputs small: hash `floor(vL * k)` (local space, bounded) rather than `vW` far from
  the origin, and fold time with `floor(t * rate)` before hashing.
* `rtTime` grows forever. `sin(t * 50.0)` after a few hours of uptime loses precision and starts stuttering. Use modest
  frequencies or `mod(t, period)` for anything fast.
* An instanced float like the tile index is interpolated across the triangle even though all three vertices agree;
  `floor(x + 0.5)` it. (A `flat` varying would also do in GLSL ES 3.0; we chose the portable route.)
* `gl_InstanceID` is exact; `float(gl_InstanceID)` is exact up to 2²⁴, comfortably above the 300k instance budget.

### 2.7 Performance

* **Draw calls are the budget, not triangles.** Textures never add draws here (atlases). Models do: each distinct
  model is a distinct program and a distinct draw. Prefer one model per scene layer.
* **Transmission** (`soap crystal diamond gummy`) makes three render all opaque objects again into a transmission
  render target, once per frame, then every transmissive fragment samples it. Two
  transmissive draws cost about the same as one; 50k transmissive instances cost a lot of fill. The linter warns at 5k.
* **Dispersion** samples the transmission target three times (per color channel). Diamonds are expensive. As they
  should be.
* `discard` (`dissolve`) disables early-Z for that draw. Fine for hundreds, think twice for 100k.
* `voronoi` is a 27-cell loop per pixel; at full-screen coverage that is noticeable on integrated GPUs.
* Matcaps are the cheapest "looks lit" option: one texture lookup, no lights. Use `[:clay:]`/`[:jade:]` for crowds.
* `[:normal:]`, `[:basic:]`, `[:depth:]` are the cheapest models overall.
* Atlas generation is CPU work at build time: ~5–15 ms per 256² tile (per-pixel fbm). Atlases are cached by their tile
  list, so re-running a program does not repaint.

### 2.8 Adding a preset (checklist)

1. Add the GLSL to `MATERIAL_PRESETS` in `src/glsl-materials.js`. Fragment contract: read `n V vW vL vC vId vUv t`,
   write `col` (and optionally `alpha`). Vertex (optional): modify `p`/`n` in model space; `o` is the instance origin.
   Flags: `additive`, `double` (for `discard`), `facet` (flat normals from derivatives).
2. Add the name to `MATERIAL_SHADERS` in `src/parse.js` (lowercase letters only — the parser reads `&[a-z]+`).
3. Add a row to the table in §1.4, a test is generated automatically for every name in `MATERIAL_SHADERS`.
4. Run `npm test`, then look at it in the playground (`node tools/serve.mjs`) — a preset that compiles in Node can still
   fail to compile in the browser; the string tests only check assembly.

### 2.9 Adding a material model (checklist)

1. Add `name: 'description'` to `MATERIAL_MODELS` in `src/parse.js`.
2. If it is a `MeshPhysicalMaterial` variant, add it to `PHYSICAL` in `src/compile-materials.js` and its parameters to
   `PHYS` in `src/runtime/materials.js`; if it is transmissive, also to `TRANSMISSIVE` (for the linter).
3. Otherwise add a `case` to `makeModel()`. Do **not** add any per-instance work: everything per instance comes from
   `instanceColor`, `instanceMatrix`, `rtTex` and `gl_InstanceID`.
4. Check that the material's vertex shader has a `void main() {` (all of three's do) — that is the only anchor
   `injectVertex` needs.
