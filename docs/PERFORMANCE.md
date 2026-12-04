# Performance: how RegThree turns a joke into 60 fps

Every RegThree program, however silly, compiles to the cheapest three.js scene the compiler knows how to build.
This document explains how, so that (a) AIs writing RegThree can predict costs, and (b) AIs writing *plain*
three.js can steal the tricks. Area-specific costs (passes, lights, materials, geometries) live in the companion
docs; this one covers the engine core.

---

## 1. The one rule: draw calls, not triangles

A modern GPU will happily draw millions of triangles. What it will not do quickly is accept thousands of separate
**draw calls**, because each one costs CPU time in three.js and the WebGL driver (state changes, uniform uploads,
validation). The budget is roughly:

| Draw calls per frame | Verdict                         |
|----------------------|---------------------------------|
| < 50                 | free                            |
| 50–300               | fine on desktop                 |
| 300–1000             | mobile struggles                |
| > 1000               | you wrote a `for` loop of `new Mesh` |

RegThree's compiler flattens the entire program into instances and then **merges every instance that shares a
(geometry, material, motions) key into a single draw** (`finalize()` in `src/compile.js`). It does not matter
whether the instances came from one quantifier, ten sequences, three layers and a backreference:

```
/\b{10}\b{10}\b{10}/
```

is one draw call with 30 instances. So is `/(?<cube>\b{200000})/`.

What *does* split draws, so what an AI should keep in mind:

| Splits the draw                         | Does not split the draw            |
|-----------------------------------------|------------------------------------|
| a different shape                       | color (per-instance attribute)     |
| a different material flag/model/shader  | gradients and palettes             |
| a different motion list or speed        | position, rotation, scale, layout  |
| shadow modifiers `(?-c)` `(?-r)`        | which literal or group it came from |
| different textures that are not atlased | (textures in one class are atlased) |

`.` (any shape) costs up to 17 draws. `(\b|\s){1000}` costs 2. Motions with different speeds on different
terms (`spin` vs `spin:2`) cost one draw each.

## 2. Colors are attributes, never materials

The naive way to color 1000 cubes in a gradient is 1000 materials. RegThree uses exactly one material with
`color = white` and writes the color of each instance into `InstancedMesh.instanceColor`, which three.js multiplies
in. Glow does the same in the fragment shader (`totalEmissiveRadiance += vColor * k`). This is why gradients,
palettes and `[^…]` inversion are free.

Gradients are interpolated in **OKLab**, not sRGB, so `red-blue` passes through purple instead of mud. That is
not a performance trick, just good manners.

## 3. Motion runs in the vertex shader

Animating instances on the CPU means rewriting `instanceMatrix` every frame: 200k × 16 floats = 12.8 MB of upload
per frame, plus the JavaScript loop. RegThree never does this. Every motion is a GLSL snippet (`src/glsl.js`):

- **local** motions (spin, jelly, melt…) deform `position`/`normal` in model space before the instance matrix,
- **world** motions (bob, orbit, flee…) build an offset and a rotation around the scene center *after* it.

For three.js's built-in materials the snippets are injected with `onBeforeCompile`:

```js
shader.vertexShader = shader.vertexShader
  .replace('#include <common>', '#include <common>\n' + COMMON + motionGLSL(motions))
  .replace('#include <beginnormal_vertex>',
           '#include <beginnormal_vertex>\nvec3 rtP = position;\nrtMotion(rtP, objectNormal);\n#define instanceMatrix rtIM')
  .replace('#include <begin_vertex>', 'vec3 transformed = rtP;');
```

The `#define instanceMatrix rtIM` line is the trick worth stealing: after the motion function has computed a new
per-instance matrix `rtIM`, a preprocessor macro silently redirects every later chunk (`defaultnormal_vertex`,
`project_vertex`, shadow and depth chunks) to it. Normals, lighting and shadows all follow the motion without
rewriting any of three.js's shader chunks.

Each distinct motion list compiles a distinct program, so `material.customProgramCacheKey` returns the motion
code. All materials share the same uniform objects (`rtTime`, `rtMouse`, …), so per frame the CPU updates
**one float** for time, whatever the scene size.

Interactive motions (`flee`, `chase`, `boom`) are GPU-only too: the CPU raycasts the pointer against one plane per
pointer event and writes a single `vec3` uniform.

## 4. Culling honestly

`InstancedMesh` computes a bounding sphere from instance positions, but a vertex shader that moves things makes
that sphere a lie, and three.js would cull instances that are still visible. RegThree sets
`frustumCulled = false` on every animated or shader-displaced draw and calls `computeBoundingSphere()` only on
static ones. If you copy the motion trick, copy this too.

## 5. Level of detail by count, not distance

Classic LOD swaps meshes by camera distance, which needs one mesh per level and per-frame CPU work. RegThree picks
detail **once, by instance count**: a draw with more than 3000 instances (`LOD_THRESHOLD`) uses the low-poly variant
of round shapes (sphere 1280 → 120 triangles, torus 1536 → 192, knot 4096 → 576, teapot 6144 → 1536). When there
are 50,000 spheres on screen, nobody can count their facets.

## 6. Geometry and texture caching

Geometries are built once per (shape, detail) and shared by every draw in every recompile
(`geoCache` in `src/runtime.js`). Emoji textures are rendered to a canvas once per code point. Recompiling in the
playground on every keystroke therefore only rebuilds materials and instance buffers.

## 7. Pixel cost

| Lever                     | Default                    | Why                                                    |
|---------------------------|----------------------------|--------------------------------------------------------|
| device pixel ratio        | `min(dpr, 1.5)`, `u` → 2   | DPR 2 is 4× the fragments of DPR 1                     |
| antialiasing              | off, on with `u`           | MSAA costs memory bandwidth on every pass              |
| additive shaders (`&holo`, `&xray`, `&fire`, `\.`) | depthWrite off | overdraw: 20k overlapping additive quads can cost more than 2M opaque triangles |
| glass `%`                 | cheap transparency         | real transmission needs an extra scene render; it is opt-in via `[[:crystal:]]` etc. |
| post FX                   | none unless asked          | every full-screen pass reads and writes every pixel    |

The lint in `compile.js` warns about the expensive combinations (`r3 explain` prints them).

## 8. The budget

- Hard cap: **300,000 instances** per program, enforced before allocation (so a typo like `{1000000}` fails
  instantly instead of freezing the tab). Nested quantifiers multiply; the check runs per term, with the
  product, so `(\b{1000}){1000}` is rejected before it builds a million matrices.
- The compiler keeps instances as plain JS objects with a `Float64Array(16)` matrix until the final merge, when
  each draw gets one `Float32Array`. That transient garbage grows linearly with instance count, which is the
  real reason the cap exists: past it, compile time and memory become noticeable in a live editor.

## 9. Measure, don't guess

- `r3 explain` prints draw calls, instance counts, estimated triangles and warnings without a browser.
- Flag `d` shows a live HUD (fps, real draw calls, real triangles).
- The playground footer shows fps and draw calls for every program.
- `(*BENCH)` (see `POSTFX_COMPUTE_AUDIO_XR.md`) runs a timed benchmark for agents that need numbers.

## 10. Stealing this for plain three.js

1. Group by (geometry, material) and use one `InstancedMesh` per group.
2. Put per-object color in `instanceColor` and keep materials white.
3. Animate in the vertex shader; inject with `onBeforeCompile` and redirect `instanceMatrix` with a `#define`.
4. Share uniform objects between materials; update one time uniform per frame.
5. Turn off frustum culling for shader-animated meshes.
6. Choose geometry detail by how many copies there are.
7. Cache geometries and textures across rebuilds.
8. Clamp the pixel ratio, and treat every post pass as a cost.
