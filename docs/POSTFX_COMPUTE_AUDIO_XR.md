# Post-processing, GPU compute, animation, audio and XR

### or: `(*VERBS)`, the part of PCRE nobody reads, now load-bearing

> **Audience:** language models first, humans second. Every untagged code block starting with `/` is compiled by
> `npm test`, so everything here is real syntax. Numbers marked *measured* came from GPU timer queries; numbers marked
> *est.* are calibrated estimates — the method is in §5, so you can redo it on your own hardware with `(*BENCH)`.

---

## 1. The syntax: PCRE verbs

PCRE has a little-known family of constructs that look like `(*NAME)` or `(*NAME:arg)`: start-of-pattern options such
as `(*UTF)` and `(*LIMIT_MATCH=1000)`, and backtracking-control verbs such as `(*ACCEPT)`, `(*FAIL)`, `(*SKIP)`.
RegThree reuses exactly that shape for everything that is not *a thing in the scene*: post-processing passes, time,
audio, XR and benchmarking.

```
/\b{9}(?=spin)(*DOF:8)(*BLOOM)(*LUT:noir)/iy
```

Rules (all enforced, with caret-pointed errors):

| Rule | Example | Error if broken |
|------|---------|-----------------|
| Names are UPPERCASE, as in PCRE | `(*SSAO)` | `Verbs are UPPERCASE, like in PCRE: (*SSAO)` |
| Optional argument after `:` (or `=`, PCRE-style) | `(*DOF:8)` `(*LIMIT_MATCH=5000)` | `takes a number, got 'lots'` / `takes no argument` |
| Arguments are a number, or a lowercase name for `(*LUT:…)` | `(*LUT:teal)` | `Unknown (*LUT:noire). Did you mean 'noir'?` |
| **Zero-width**: a verb produces no geometry and takes no space | `/\b(*SSAO)\b/` = two boxes | — |
| **Program-wide**: a verb anywhere, in any literal or group, applies to the whole program (like PCRE start-of-pattern options; like flags) | `(\b(*GLITCH)){3}` → one glitch | — |
| Verbs cannot be quantified, painted or animated | `(*SSAO){3}` | `Nothing to repeat: the verb (*SSAO) is zero-width…` |
| Unknown names get a suggestion | `(*SSOA)` | `Unknown verb (*SSOA). Did you mean (*SSAO)?` |
| A verb given twice: the last one wins; a verb's argument beats a flag's | `(*SLOWMO:2)` with flag `z` → 2 | — |

Where to put them: **after the scene, before the closing slash.** Nothing stops you putting them first (that is where
PCRE wants its options), but reading `/scene(*EFFECTS)/flags` left to right is how humans and models both parse best.

---

## 2. Verb reference

### 2.1 Post-processing (applied in this order — see §4)

| Verb | Default arg | What it is | three.js |
|------|-------------|------------|----------|
| `(*PIXELATE:n)` | 6 | low-res render + edge pass (pixel size n) | `RenderPixelatedPass` (replaces `RenderPass`) |
| `(*SSAO:k)` | 1 | depth-difference ambient occlusion from the **real** depth buffer | custom pass (`src/glsl-fx.js` `DEPTH_FX`) |
| `(*DOF:k)` / `(*BOKEH:k)` | 6 | depth of field, 32-tap golden-angle bokeh, focus = orbit target | custom pass (same pass as SSAO) |
| `(*GTAO:k)` | 1 | ground-truth AO (blend intensity, max 1) | `GTAOPass` |
| `(*SAO:k)` | 1 | scalable AO (intensity multiplier) | `SAOPass` |
| `(*TILTSHIFT:k)` | 6 | miniature-world blur by screen height + toy saturation | custom pass |
| `(*OUTLINE:px)` | 2 | white outlines around **motionless** draws | `OutlinePass` |
| `(*BLOOM:k)` | 0.9 | bloom strength (flag `u` = 0.55 + antialias + DPR 2) | `UnrealBloomPass` |
| `(*AFTERIMAGE:d)` / `(*TRAILS:d)` | 0.92 | motion trails, damp 0–0.999 | `AfterimagePass` |
| `(*RGBSHIFT:a)` | 0.004 | chromatic split | `RGBShiftShader` |
| `(*HALFTONE:r)` | 4 | CMY dot print, dot radius in px | `HalftonePass` |
| `(*DOTSCREEN:s)` | 1.2 | B/W dot screen | `DotScreenPass` |
| `(*SOBEL)` | — | edge render (luminosity → Sobel) | `LuminosityShader` + `SobelOperatorShader` |
| `(*GLITCH:n)` | 1 | digital glitch; 2 = `goWild` | `GlitchPass` |
| `(*FILM:k)` | 0.5 | grain + scanlines | `FilmPass` |
| `(*LUT:name)` | teal | 3D colour grade: `noir sepia warm cool teal vapor matrix blood gameboy invert` | `LUTPass` + procedural 32³ `Data3DTexture` |
| `(*FXAA)` | — | cheap anti-aliasing | `FXAAShader` |
| `(*SMAA)` | — | better anti-aliasing | `SMAAPass` |

Real PCRE verbs, reinterpreted:

| Verb | Expands to | Why |
|------|-----------|-----|
| `(*FAIL)` / `(*F)` | `(*GLITCH:2)(*LUT:blood)(*RGBSHIFT:0.01)` | the scene compiles, but it is having a bad day |
| `(*ACCEPT)` | `(*LUT:warm)(*BLOOM:0.6)` | the scene accepts you as you are |
| `(*UTF)` `(*UCP)` | nothing | accepted and ignored; RegThree is always Unicode |
| `(*LIMIT_MATCH=n)` | — | PCRE's match limit = an instance budget: compiling more than n instances is a `CatastrophicBacktrackingError` |

### 2.2 Time and animation

| Verb | Default | Effect |
|------|---------|--------|
| `(*SLOWMO:k)` | 0.25 | scene time × k (k > 1 is fast-forward; stacks with flag `h`) |
| `(*REVERSE)` | — | time runs backwards (starting 10 minutes in, so shaders keep positive time). GPU physics does not rewind. |
| `(*PAUSE:t)` | 1 | time frozen at t seconds: photo mode, deterministic screenshots |
| `(*SKIP:n)` | 2 | render every nth display frame (battery saver; time still advances correctly) |
| `(*DOLLY:s)` | 16 | camera flythrough: an `AnimationClip` with a smooth `VectorKeyframeTrack` on `camera.position`, played by an `AnimationMixer`; loops every s seconds and obeys SLOWMO/REVERSE/PAUSE. Overrides orbit controls. |

New motions (they go in `(?=…)` like every other motion):

| Motion | Kind | Effect |
|--------|------|--------|
| `morph` | local | morph-target-ish: every vertex blends toward a sphere, then a cube, and back. Per-vertex in the shader, so it works on every shape without morph attributes. |
| `beat` | local | scale pumps with the audio kick (`rtfxBeat()`, 0..1) |
| `groove` | world | instances jump on the kick |
| `rave` | macro | `beat, groove, spin` |
| `boids` `gravity` `cloth` | GPU compute | see §6 |

### 2.3 Audio

| Verb | Default | Effect |
|------|---------|--------|
| `(*BEAT:bpm)` | 120 | a synthesized drum machine (kick, snare, hat, pentatonic bass — oscillators and a noise buffer, **no files**) → `AnalyserNode` → `(?=beat)` / `(?=groove)` |
| `(*TONE:hz)` | 110 | a detuned, slowly filtered drone as a `PositionalAudio` at the scene center (orbit around it with flag `i` and hear it pan) |
| `(*THEREMIN)` | — | a `PositionalAudio` sine that follows the pointer; pitch = left/right across the scene |
| `(*MIC)` | — | adds a 🎤 button. **Only a click on that button** requests the microphone; then the mic drives `(?=beat)` (analysed only, never played back) |

### 2.4 XR

| Verb | Effect |
|------|--------|
| `(*VR)` | three's `VRButton`. In a session the scene becomes a 1.5 m diorama in front of you, the composer is bypassed (post FX are mono-only), sky dome and stars are hidden. |
| `(*AR)` | three's `ARButton`. Same diorama, placed on the table in front of you, background removed. |

Both degrade gracefully, because the buttons do: without WebXR they read **WEBXR NOT AVAILABLE**, without a headset
**VR NOT SUPPORTED**. Nothing else changes. `(*VR)(*AR)` shows both, side by side.

### 2.5 Performance

| Verb | Effect |
|------|--------|
| `(*HUD)` | frame-time graph (green < 17.5 ms, yellow < 33 ms, red above; blue = GPU ms). Flag `d` shows it too. |
| `(*BENCH:s)` | 0.5 s warm-up, then s seconds of measurement (default 5): avg / p50 / p95 / p99 / worst frame ms, fps, 1%-low fps, CPU ms inside `frame()`, GPU ms (if `EXT_disjoint_timer_query_webgl2` exists). Report on screen, in `window.__r3bench`, as an `r3bench` DOM event on the container, and in the console. |

---

## 3. Flags `b j n q r w z`

Seven new flags, each a shorthand for verbs. Every lowercase letter of the alphabet is now a RegThree flag; regex
engines will be jealous.

| Flag | Mnemonic | Same as |
|------|----------|---------|
| `b` | **b**eat | `(*BEAT)` |
| `j` | **j**ank | `(*GLITCH)` |
| `n` | **n**oir | `(*LUT:noir)(*FILM:0.6)` |
| `q` | **q**uality | `(*SSAO)(*SMAA)` |
| `r` | **r**ewind | `(*REVERSE)` |
| `w` | **w**hoosh | `(*AFTERIMAGE)` |
| `z` | **z**zz | `(*SLOWMO:0.3)` |

```
/(?<ring>\s[hotpink-cyan*]{48})(?=rave)/iybw
```

---

## 4. The pipeline

All passes — flags and verbs — go into **one** `EffectComposer`, always in this order:

```text
RenderPass | RenderPixelatedPass
 → SSAO+DOF (one pass, reads the render's depth texture)
 → GTAO → SAO → TILTSHIFT → OUTLINE → BLOOM → AFTERIMAGE
 → FLAGS (v k p t c o, one shader)
 → RGBSHIFT → HALFTONE → DOTSCREEN → SOBEL → GLITCH → FILM
 → OutputPass (tone mapping + sRGB)
 → LUT → FXAA → SMAA
```

Why this order:

1. **Depth readers first.** SSAO and DOF read the depth texture of the main render. The composer is created with a
   `DepthTexture` on both ping-pong targets (each gets its own — a cloned `DepthTexture` shares its GPU texture and
   WebGL reports a feedback loop), and SSAO+DOF are fused into one pass right after the render.
2. **Lighting-ish effects in linear HDR** (AO, DOF, bloom, trails) before stylization.
3. **Stylization** (shifts, halftone, glitch, film) after bloom, so bloom does not bloom the halftone dots.
4. **Tone mapping once**, in `OutputPass`.
5. **Display-referred last.** LUTs are authored in sRGB, and FXAA/SMAA expect sRGB edges, so they go after `OutputPass`.

`r3 explain` prints the exact pipeline and its estimated cost:

```text
post: SSAO:1 -> DOF:8 -> BLOOM:0.9 -> OUTPUT -> LUT:noir -> SMAA
      ≈ 3.47 ms @1080p desktop · 153 fetches/px · 0 extra scene renders
warning: Post-processing ≈ 3.5 ms/frame at 1080p on a mid desktop GPU (≈ 17 ms on a mid phone). …
```

No verbs and no FX flags → no composer at all; the scene renders straight to the canvas.

---

## 5. Costs

### 5.1 The table

`fetches/px` = full-screen texture samples per output pixel, counted from the shaders (a bandwidth proxy).
`desktop ms` = est. cost at 1920×1080 on a mid desktop GPU (GTX 1660 / M1 class).
`phone ms` = est. on a mid phone at DPR 2 (≈ 5× desktop). `scenes` = extra scene renders (their cost grows with your
draw calls and triangles, and is **not** in the ms column).

| Pass | fetches/px | desktop ms | phone ms | scenes | follows GPU motions? |
|------|-----------:|-----------:|---------:|-------:|----------------------|
| `(*PIXELATE)` | 9 | 0.25 | 1.3 | 1 (low-res) | colour yes, edges no |
| `(*SSAO)` | 17 | 0.4 | 2 | 0 | **yes** (real depth) |
| `(*DOF)` | 65 | 1.4 | 7 | 0 | **yes** (real depth) |
| `(*GTAO)` | ~40 | 1.0 | 5 | 1 | no (rest pose) |
| `(*SAO)` | ~30 | 1.0 | 5 | 1 | no (rest pose) |
| `(*TILTSHIFT)` | 24 | 0.3 | 1.5 | 0 | n/a |
| `(*OUTLINE)` | ~25 | 1.2 | 6 | 2 | only static draws are selected |
| `(*BLOOM)` / flag `u` | ~48 | 0.9 | 4.5 | 0 | n/a |
| `(*AFTERIMAGE)` / flag `w` | 2 | 0.3 | 1.5 | 0 | n/a |
| flags `v k p t c o` (one pass) | ~4 | 0.2 | 1 | 0 | n/a |
| `(*RGBSHIFT)` | 3 | 0.1 | 0.5 | 0 | n/a |
| `(*HALFTONE)` | 12 | **1.9** | 9.5 | 0 | n/a |
| `(*DOTSCREEN)` | 1 | 0.1 | 0.5 | 0 | n/a |
| `(*SOBEL)` | 10 | 0.3 | 1.5 | 0 | n/a |
| `(*GLITCH)` | 4 | 0.15 | 0.75 | 0 | n/a |
| `(*FILM)` | 1 | 0.1 | 0.5 | 0 | n/a |
| OutputPass (automatic) | 1 | 0.25 | 1.3 | 0 | n/a |
| `(*LUT)` | 2 | 0.12 | 0.6 | 0 | n/a |
| `(*FXAA)` | 9 | 0.2 | 1 | 0 | n/a |
| `(*SMAA)` | 20 | 0.4 | 2 | 0 | n/a |

### 5.2 How the numbers were made (measured)

GPU timer queries (`EXT_disjoint_timer_query_webgl2`) around a whole frame of `/(?<grid>\b[gray white]{400})(?=spin)/`
plus one verb, median of 60 frames, on an **RTX 5080** (ANGLE/D3D11) at 594×720 (0.43 MP). Baseline without a composer:
0.003 ms; with only OutputPass: ~0.011 ms.

| Verb | measured ms (whole frame, 0.43 MP, RTX 5080) |
|------|------:|
| `(*SSAO)` | 0.026 |
| `(*DOF)` | 0.069 |
| `(*SSAO)(*DOF)` | 0.075 (fused: AO is nearly free next to DOF) |
| `(*GTAO)` | 0.049 |
| `(*SAO)` | 0.048 |
| `(*TILTSHIFT)` | 0.023 |
| `(*BLOOM)` | 0.047 |
| `(*AFTERIMAGE)` | 0.024 |
| `(*HALFTONE)` | 0.090 |
| `(*SOBEL)` | 0.023 |
| `(*SMAA)` | 0.027 |
| `(*FXAA)` | 0.018 |
| `(*PIXELATE)` | 0.021 |
| `(*RGBSHIFT)` `(*DOTSCREEN)` `(*FILM)` `(*LUT)` `(*GLITCH)` | 0.014–0.016 |

The desktop column = (measured − OutputPass) × 4.85 (pixels to 1080p) × ~5 (an RTX 5080 has ~5× the memory bandwidth
of a GTX 1660, and full-screen passes are bandwidth-bound), rounded. Treat them as ±50%. Want your own numbers? Add
`(*BENCH)` and compare `gpuAvgMs` with and without the verb.

### 5.3 Budgets

| Target | Post budget | Rule of thumb |
|--------|-------------|---------------|
| Desktop 60 fps | ≤ 3 ms | anything in the table, 4–6 passes |
| Desktop 120/144 fps | ≤ 1.5 ms | no `(*DOF)` + `(*HALFTONE)` together |
| Mid phone 60 fps | ≤ 4 ms on the phone ≈ **0.8 desktop-ms** | at most 2–3 cheap passes: `(*LUT)`, `(*FILM)`, `(*RGBSHIFT)`, `(*FXAA)`, `(*AFTERIMAGE)`, or `(*BLOOM)` alone |
| XR | 0 | the composer is bypassed in XR sessions anyway |

The compiler warns when the estimated total passes 3 desktop-ms, when a pipeline costs 2+ extra scene renders, when a
rest-pose pass meets moving instances, and when both FXAA and SMAA are on.

---

## 6. GPU compute motions

`(?=boids)`, `(?=gravity)` and `(?=cloth)` are motions whose **state lives on the GPU**. For every draw that has one,
the runtime creates a `GPUComputationRenderer` with two float textures of ⌈√n⌉ × ⌈n/⌈√n⌉⌉ texels: positions, and
velocities (for cloth: previous positions). Each frame the sim advances in fixed steps; the vertex shader reads its own
texel with `texelFetch(…, gl_InstanceID)`. After setup the CPU never touches an instance. The draw-call invariant holds:
still one draw per (shape, material, motions).

| Motion | Model | Step | Per agent per step | Best with |
|--------|-------|------|--------------------|-----------|
| `boids` | cohesion + alignment + separation, soft boundary at 0.75 × scene radius, flee the pointer; agents turn their +Y axis toward their velocity | 1/120 s | ≤ 512 agents: exact O(n²); more: 48 random neighbours (26 fetches avg) | `\v` `\y` `\e` in `(?<scatter>…)`, 500–20k |
| `gravity` | softened central mass + 16 sampled agents (n-body-lite); starts in circular orbits around +Y; the pointer is a small black hole | 1/120 s | 18 fetches | `\.` particles in `(?<disc>…)` or `(?<galaxy>…)`, up to 262k |
| `cloth` | Verlet + one Jacobi pass over 8 spring constraints (4 structural, 4 shear), gravity, gusting wind; the texel row with the highest average Y is pinned; the pointer pokes it | 1/360 s (6 per frame) | 9 fetches | `(?<wall>\b{900})` (a curtain) or a flat `\b{n}` grid (falls and hangs from one edge) |

Measured on the RTX 5080 (whole frame, compare against the same scene with a CPU-free motion):

| Program | ms | same scene, plain motion |
|---------|---:|---:|
| `(?<scatter>\v{512})(?=boids)` (exact) | ~0.1 | — |
| `(?<scatter>\v{1024})(?=boids)` if it were exact | 0.378 | 0.015 — this is why exact stops at 512 |
| `(?<scatter>\v{3000})(?=boids)` | 0.112 | 0.039 |
| `(?<scatter>\.{100000})(?=boids)` | 0.138 | 0.073 |
| `(?<disc>\.{100000})(?=gravity)` | 0.093 | 0.073 |
| `(?<wall>\b{900})(?=cloth)` | 0.057 | 0.008 |
| `(?<wall>\.{65536})(?=cloth)` | 0.115 | 0.044 |

Rules:

- **One simulation per draw.** `(?=boids,cloth)` warns; the last one wins.
- **≤ 262,144 agents per draw** (a 512² state texture). More is a `CatastrophicBacktrackingError`.
- **Cloth topology = texel neighbours.** Texel (x, y) is instance y·W + x, which matches `grid` and `wall` layouts of a
  single term. Elsewhere you get abstract string art (fine, but call it that).
- **Physics does not rewind.** `(*REVERSE)` runs everything else backwards; sims ignore negative time (with a warning).
  `(*PAUSE)` and `(*SLOWMO)` do affect them.
- Motions still stack: `(?=boids,spin)` spins each bird around its flight axis; `(?=gravity,pulse)` pulses the stars.
- If float render targets are unavailable, the sim switches itself off and instances stay where the layout put them.

```
/^(?<scatter>\v[cyan-hotpink 0.6]{3000})(?=boids)(*AFTERIMAGE:0.85)$/iy
/(?<disc>\.[white-violet-hotpink]{30000})(?=gravity)(*BLOOM:1.1)(*FILM:0.3)/sy
/^(?<wall>\b[crimson-gold 0.9]{900,0.6})(?=cloth)(*SSAO:1.5)(*SMAA)/giy
```

---

## 7. Audio, honestly

- **Autoplay.** Browsers keep an `AudioContext` suspended until a user gesture. RegThree shows a "🔊 click to unmute"
  chip; clicking it, or anywhere in the scene, resumes audio. Before that, `(?=beat)` follows a synthetic
  envelope at the same bpm, so the visuals pulse from the first frame and never wait for permission.
- **Microphone.** Never requested on load, never requested by any verb on its own. `(*MIC)` only adds a button; the
  permission prompt appears when the user clicks it. The mic is analysed, not played back.
- **Routing.** One `AudioListener` on the camera. `(*BEAT)` goes through `THREE.Audio`, `(*TONE)`/`(*THEREMIN)` through
  `THREE.PositionalAudio` (they pan as you orbit). Everything also feeds one `AnalyserNode` (fft 256). The beat value is
  the energy of the lowest four bins over an adaptive peak, shaped with a fast attack and a 0.85/frame release.
- **No files.** Every sound is an oscillator or a seeded noise buffer.

```
/$(?<ring>\s[hotpink-cyan-lime*]{48})(?=rave) (?<disc>\b[vapor vaporblue vaporgreen*0.7]{200})(?=groove)(*BEAT:128)(*BLOOM:1.1)(*RGBSHIFT)/iy
/^\w(?<disc>\s[cyan 0.6]{200})(?=flee,bob)(*THEREMIN)(*SLOWMO:0.5)/iy
/\a[violet*]{64}(?=beat)(*MIC)(*TONE:55)/iy
```

---

## 8. What to combine (recipes for agents)

| Intent words | Verbs |
|--------------|-------|
| cinematic, filmic, movie | `(*DOF:6)(*FILM:0.4)(*LUT:teal)` |
| noir, black and white, detective | flag `n`, or `(*LUT:noir)(*FILM:0.8)` |
| miniature, toy, diorama, tiny | `(*TILTSHIFT:7)(*SSAO)(*LUT:warm)` |
| retro, 8-bit, handheld | `(*PIXELATE:5)(*LUT:gameboy)` |
| comic, print, pop art | `(*OUTLINE:3)(*HALFTONE:4)` on a static scene |
| dreamy, ethereal | `(*BLOOM:1.2)(*AFTERIMAGE:0.9)` |
| broken, error, cursed | `(*FAIL)` or flag `j` |
| speed, motion blur, trails | flag `w` |
| crisp, high quality, product shot | flag `q` (`(*SSAO)(*SMAA)`) |
| music video, club, party | flag `b` + `(?=rave)` + `(*BLOOM)` |
| slow motion, bullet time | `(*SLOWMO:0.2)` or flag `z` |
| rewind, implode, undo | flag `r` with `(?=explode)` |
| flock, swarm of birds, fish school | `(?=boids)` on `\v` |
| galaxy, orbit, solar system dust | `(?=gravity)` on `\.` |
| flag, curtain, banner, sail | `(?=cloth)` on `(?<wall>\b{…})` |
| VR, headset, immersive | `(*VR)` (keep the scene under ~100k instances) |
| "make it fast", "for mobile" | no verbs, or `(*LUT)` alone; maybe `(*SKIP:2)` |

Combinations to **avoid**:

- `(*GTAO)` / `(*SAO)` / `(*OUTLINE)` with motions — they see the rest pose. Use `(*SSAO)`.
- `(*PIXELATE)` with `(*SSAO)`/`(*DOF)` — the pixelated render has no depth texture; they are skipped (warned).
- `(*FXAA)` + `(*SMAA)` — pick one.
- `(*HALFTONE)` + `(*DOF)` + `(*BLOOM)` on mobile — ~4 desktop-ms ≈ 20 ms on a phone.
- More than one LUT — the last one wins; you cannot stack grades.

---

## 9. Benchmarking for agents

```
/(?<galaxy>(\s|\a)[white-violet*0.3]{50000})(?=orbit:0.2)(*BENCH:5)/d
```

After 5.5 s, `window.__r3bench` holds:

```text
{ seconds, frames, avgMs, p50Ms, p95Ms, p99Ms, worstMs, fps, onePercentLowFps, cpuAvgMs, gpuAvgMs,
  draws, instances, triangles, calls, passes, postMsEstimate }
```

Read it like this:

1. `avgMs` and `fps` are **capped by the display** (rAF). A 60 Hz monitor reads ~16.7 ms whatever you do.
2. `gpuAvgMs` is the real cost. If it is null, the browser hides GPU timers; compare `p95Ms` instead.
3. `cpuAvgMs` should stay under 0.5 ms; RegThree does no per-instance CPU work, so a high number means your machine is
   busy elsewhere (or the HUD itself — it is cheap, but not free).
4. A background tab throttles rAF to a few fps. Bench in a visible tab.

---

## 10. Limitations (say so honestly)

- `AnimationMixer` animates the camera (`(*DOLLY)`), not instances: instance animation is GPU motions, by design.
  There is no glTF/skinning import — there are no files in RegThree.
- `morph` is a shader blend, not three's `morphAttributes` (those would be per-geometry, and RegThree geometries are
  shared and procedural).
- `(*OUTLINE)`, `(*GTAO)`, `(*SAO)` and `(*PIXELATE)` edges render with override materials, which do not run motions.
- `(*DOF)` focuses on the orbit target (the scene center), not on what is under the pointer.
- Post FX are skipped inside XR sessions (the composer renders mono).
- `(*BEAT)` is a fixed four-on-the-floor pattern; the bass line is the same pentatonic loop for every program.
- `(*FXAA)` prints a D3D shader-compiler *warning* (a derivative in a loop) on Windows/ANGLE. It is three's shader and harmless.
