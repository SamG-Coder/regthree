# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- `demo.html`: **/DEMO(?=SCENE)/**, a 2½-minute demoscene production in 13 acts, each one RegThree program,
  typed live on screen with its draw-call stats and cut on the downbeat of a synthesized `(*BEAT:120)` soundtrack.
  Keys: ← → skip, space pause, H hide HUD, F fullscreen; `demo.html#galaxy` starts at an act.
- The playground header links to the demo.

## [1.0.0] — 2026-12-04

First public release.

### Core language
- Regex literals as scene layers; 18 shape escapes, UPPERCASE wireframes, `.` for any shape.
- `\.` particles, `\u{…}` emoji billboards, `\Q…\E` voxel text, `\w` / `\n` water and terrain backdrops.
- Quantifiers as GPU instancing, with lazy (`?`) and possessive (`+`) speed modifiers and a 300,000-instance budget
  (`CatastrophicBacktrackingError`).
- Named groups as layouts (22 core), alternation, backreferences, `(?R)` recursion, `(?#…)` comments, flag `x`.
- Character classes as materials: colors, OKLab gradients, palettes, glow, metal, glass, wire, flat, scale, offset,
  16 shader presets.
- Lookaheads as GPU motions (22, plus macros), including mouse-reactive `flee`, `chase` and `boom`.
- Anchors as lighting rigs: day, dusk, night.
- Flags for ground, controls, mist, stars, camera, HUD, bloom and screen-space effects.

### Geometry, curves and layouts
- 49 `\N{…}` named geometries (parametric surfaces, lathes, tubes, polyhedra, edges, extrusions).
- `(?>…)` tubes and `(?|…)` fat lines threaded through a term's copies.
- PCRE conditionals `(?(1)…|…)`, `(?(R)…)`, `(?(DEFINE)…)`.
- 26 more layouts and `_jitter` / `_mirror` / `_symN` layout modifiers.

### Materials, textures and shaders
- POSIX classes `[[:model:]]` for every three.js material model, including physical transmission, clearcoat,
  sheen, iridescence and anisotropy.
- Procedural textures `[[:texture:]]` with repeat and inversion, atlased into one draw.
- 10 more shader presets.

### Lights, shadows, cameras and environment
- `\p{…}` light atoms and anti-lights `\P{…}`.
- Motion-aware shadows; `\p{Shadow=…}`, camera, controls, viewport, environment, sky, time of day, fog, tone
  mapping and reflection settings.
- Inline modifiers `(?c-r-t:…)`; flags `a e f l`.

### Post FX, GPU compute, audio and XR
- PCRE verbs `(*NAME:arg)` for post-processing passes, GPU compute motions, time control, audio, WebXR and
  benchmarking; flags `b j n q r w z`.

### Tooling
- Zero-dependency playground with syntax highlighting, examples, random programs and shareable links.
- `r3` CLI: `explain`, `check`, `ast`, `plan`, `roll`, `examples`, `vocab`.
- Test suite covering the parser, compiler, all 80 examples and every code block in the docs.
- Specification, LLM training manual, performance guide and four area guides.

[1.0.0]: https://github.com/SamG-Coder/regthree/releases/tag/v1.0.0
