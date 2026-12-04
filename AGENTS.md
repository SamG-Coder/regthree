# AGENTS.md — working on RegThree

RegThree is a joke language: regex syntax that compiles to instanced three.js scenes. The joke only works if the
engineering is serious. Read `docs/SPEC.md` first, then this file.

## Architecture

```text
source ──parse.js──▶ AST ──compile.js──▶ plan (pure data) ──runtime.js──▶ three.js scene
                                         │
                                         └─ explain() / r3 CLI / tests (no three.js, runs in Node)
```

| File | Role | Depends on three? |
|------|------|-------------------|
| `src/parse.js` | tokens tables (SHAPES, LAYOUTS, MOTIONS, SHADERS, FLAGS, NAMED_COLORS), parser, `RegThreeError` | no |
| `src/compile.js` | AST → plan: layouts, classes, motions, merging into draws, lint warnings, `explain()` | no |
| `src/font.js` | 5×7 voxel font for `\Q…\E` | no |
| `src/glsl.js` | all GLSL: COMMON helpers, motion snippets, shader presets, sprite/sky/post shaders | no (strings) |
| `src/runtime.js` | `RegThree` class: renderer, geometries, materials, lights, FX, input | **yes** |
| `src/highlight.js` | syntax highlighter for the playground | no |
| `src/roll.js` | random valid program generator | no |
| `src/examples.js` | golden examples (tested; mirrored to `examples/*.r3`) | no |
| `src/geometry-table.js` `src/layouts-extra.js` `src/curves.js` | `\N{…}` table, 26 extra layouts + `_mods`, curve draws for `(?>…)` / `(?\|…)` | no |
| `src/compile-materials.js` `src/glsl-materials.js` | `[[:model:]]` / `[[:texture:]]` keys and atlases; extra `&shaders` | no |
| `src/compile-lights.js` `src/glsl-lights.js` | `\p{…}` lights + stage settings, `(?c-r-t:…)` modifiers | no |
| `src/fx-plan.js` `src/glsl-fx.js` | `(*VERB)` planning, FX/compute/audio GLSL | no |
| `src/runtime/{geometry,materials,lights,fx,compute,audio,xr,perf}.js` | runtime per area, hooked from `runtime.js` | **yes** |
| `src/examples-{geometry,materials,lights,fx}.js` | per-area golden examples, spread into `EXAMPLES` | no |
| `index.html` | playground (import map pins three@0.170.0 from jsDelivr) | yes |
| `bin/r3.mjs` | CLI: explain / check / ast / plan / roll / examples / vocab | no |
| `test/run.mjs` | tests: parser, compiler, every example, every untagged doc code block | no |

## Invariants (do not break these)

1. **parse.js and compile.js never import three.** The plan is plain data. Node must be able to run the compiler.
2. **One draw call per (geometry, material, motions) key.** New features must merge into draws, not add meshes per
   instance.
3. **Motions run on the GPU.** No per-instance work in `frame()`. A new motion is a GLSL snippet in `glsl.js`.
4. **Every new token gets:** a table entry in `parse.js`, a row in `docs/SPEC.md`, a line in the
   `docs/LLM_TRAINING_MANUAL.md` system prompt (§0) if it is common, a test, and ideally an example.
5. **Errors are features.** Every new failure mode needs a caret-pointed `RegThreeError` with a suggestion where
   possible (`closest()` in parse.js does fuzzy matching).
6. **Determinism.** Randomness only via the seeded `rng` in compile.js. Never `Math.random()` in compile.js.
7. **It must still look like regex.** New syntax must reuse real regex/PCRE syntax (escapes, groups, `(?…)`
   constructs, quantifiers, classes, flags, Unicode property escapes `\p{…}`, POSIX classes `[[:alpha:]]`,
   conditionals `(?(1)…|…)`, atomic groups `(?>…)`, `\K`, `\G`, `\A`, `\Z`, verbs like `(*ACCEPT)`…). Never invent
   non-regex syntax.

## Commands

```text
npm test                          # must pass before you finish
node bin/r3.mjs explain -e "/\b{9}(?=spin)/iy"
node bin/r3.mjs roll 5
node tools/serve.mjs 5173         # playground at http://localhost:5173
```

## Docs code blocks are tests

Any untagged ``` block in README.md, docs/*.md or AGENTS.md whose content starts with `/` is compiled by
`npm test`. Tag deliberately wrong examples as ```text.
