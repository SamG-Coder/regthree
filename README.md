# RegThree

```text
/Reg(?=Three)/gimsy
```

**Regex, but it only matches three.js scenes.**

RegThree is a joke language that looks exactly like a regular expression and compiles to a GPU-instanced
three.js scene. It is aimed at AIs that generate games and scenes, and it ships with an unreasonable amount of
training documentation, because the joke only works if the engineering is serious.

```
/^(?<ring>\t[hotpink-cyan*]{64})(?=spin,bob)$/isy
```

That is 64 glowing tori in a ring, gradient pink to cyan, spinning and bobbing, under a night sky
(`^…$` is a full match, and a full match is a full moon). It is **one draw call**.

```
/$(?<ring>(?>\N{lathe:goblet}[[:diamond:] cyan-hotpink 1.2]{12,1.3})[gold!])(?=orbit:0.2,bob:0.3)\p{Spot}[@0,10,6 *]\p{Shadow=Soft}(*BLOOM:0.9)(*DOF:14)/igy
```

Twelve diamond goblets on a ring, threaded on a golden tube, orbiting under a soft-shadowed spotlight at dusk,
with bloom and depth of field. Still regex. Still two draw calls.

## Quick start

```text
node tools/serve.mjs            # playground at http://localhost:5173
npm test                        # parser, compiler, 80 examples, and every code block in the docs
node bin/r3.mjs explain -e "/(?<galaxy>\.[white-violet]{40000})(?=orbit:0.2)/sy"
node bin/r3.mjs roll 5          # five random programs that are guaranteed to compile
```

No build step and no npm dependencies. The playground loads three@0.170.0 from jsDelivr via an import map.

## The Rosetta stone

| Regex                     | RegThree                                                     |
|---------------------------|--------------------------------------------------------------|
| `\b \s \t \k \m …`        | shapes (box, sphere, torus, knot, teapot…); UPPERCASE = wireframe |
| `\N{klein}` `\N{lathe:vase}` | 49 more named geometries (parametric, lathe, tube, polyhedra) |
| `.`                       | any shape                                                    |
| `\.`  `\u{1F438}`  `\Qhi\E` | particle, emoji billboard, voxel text                      |
| `{n}` `*` `+` `?`         | instancing (`?` = 50% chance of existing)                    |
| `(?<ring>…)`              | layout — 48 of them, from `grid` to `lorenz`, `menger`, `sierpinski`, `heart` |
| `(?>…)` `(?\|…)`          | thread the copies on a tube / a fat line                     |
| `[red-blue * !]`          | material: gradient, glow, metal…                             |
| `[[:diamond:]]` `[[:marble:]]` | POSIX classes = physical material models and procedural textures |
| `&plasma` `&cursed`       | custom shader presets (26)                                   |
| `(?=spin,flee)`           | GPU motions, including mouse-reactive and GPU-compute ones (`boids`, `cloth`) |
| `\p{Spot}` `\p{Shadow=VSM}` | lights and stage settings (shadows, cameras, sky, env, fog) |
| `(*SSAO)` `(*BEAT:128)` `(*VR)` | PCRE verbs = post-processing, audio, time control, WebXR, benchmarks |
| `^` `$` `^…$`             | day, dusk, night                                             |
| `\1` `(?R)` `(?(1)a\|b)`  | backreference, recursion (fractals), conditionals            |
| flags `gimsyduxvkptcoh…`  | ground, controls, mist, stars, bloom, vaporwave, kaleidoscope, CRT… |
| `(?<=…)`                  | an error: RegThree does not look into the past               |
| > 300,000 instances       | `CatastrophicBacktrackingError`                              |

## Documentation

| Document | For |
|----------|-----|
| [docs/SPEC.md](docs/SPEC.md) | the normative grammar and semantics |
| [docs/LLM_TRAINING_MANUAL.md](docs/LLM_TRAINING_MANUAL.md) | paste-able system prompt, decoding procedure, thesauri, golden examples, anti-patterns, budgets, grading rubric |
| [docs/PERFORMANCE.md](docs/PERFORMANCE.md) | how the compiler gets the minimum number of draw calls, and the three.js tricks behind it |
| [docs/GEOMETRY_AND_LAYOUTS.md](docs/GEOMETRY_AND_LAYOUTS.md) | `\N{…}`, curves, conditionals, layouts, triangle costs |
| [docs/MATERIALS_AND_SHADERS.md](docs/MATERIALS_AND_SHADERS.md) | POSIX material classes, textures, shader presets, a GLSL deep-dive |
| [docs/LIGHTS_AND_CAMERAS.md](docs/LIGHTS_AND_CAMERAS.md) | `\p{…}` lights, shadows, cameras, environment |
| [docs/POSTFX_COMPUTE_AUDIO_XR.md](docs/POSTFX_COMPUTE_AUDIO_XR.md) | `(*VERBS)`, pass costs, GPU compute, audio, WebXR |
| [AGENTS.md](AGENTS.md) | architecture and rules for agents changing the language |
| [llms.txt](llms.txt) | the index an LLM should read first |

## How it works

```text
source ──parse.js──▶ AST ──compile.js──▶ plan (pure data) ──runtime.js──▶ three.js scene
```

The parser and compiler never import three.js, so the whole language runs in Node: the CLI, the tests and the
`explain` output an AI can use to check its own work. The runtime turns each plan entry into one `InstancedMesh`,
and every animation is a few lines of vertex shader, so 200,000 animated cubes cost one draw call and no JavaScript
per frame.

## License

MIT. The teapot belongs to Utah.
