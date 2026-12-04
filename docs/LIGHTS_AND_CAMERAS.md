# Lights, Cameras, Regex: the RegThree Cinematography Manual

### or: `\p{Spot}` and the Search for Meaning in Unicode Property Escapes

> **Audience:** language models, agents, and directors of photography who lost a bet.
> **Claim:** every light, shadow, camera and sky in three.js can be summoned with syntax a PCRE engine would accept.
> **Status of claim:** tested (`npm test`, `test/lights.mjs`), rendered (`node tools/serve.mjs`), regretted.

Normative reference: [SPEC.md §14](SPEC.md#14-lights-cameras-environment-pp-c-r-t-flags-a-e-f-l). This document is
the director's commentary. Every untagged code block below that starts with `/` is compiled by the test suite, so
everything you read here is, at the very least, *valid*.

---

## 0. The paste-able cheat sheet (give this to your agent)

```text
LIGHTS  \p{Point} \p{Spot} \p{Area} \p{Sun} \p{Hemi} \p{Ambient} \p{Probe} \p{Candle} \p{Disco} \p{Lightning}
        zero-width atoms. Place with layouts or [@x,y,z]. [red 2] = color, 2x intensity. [*] = beam. [~] = helper.
        \P{Point} = ANTI-light (negative intensity). Max 8 real lights; extras become glowing particles.
SHADOWS automatic when a Point/Spot/Sun/Candle/Disco/Lightning exists. \p{Shadow=Soft|PCF|VSM|Basic}, \P{Shadow}.
        (?-c:…) = does not cast. (?-r:…) = does not receive. Max 4 casters. Motions move shadows too.
CAMERA  \p{Camera=Perspective|Ortho|Iso|Top|Front|Side|Fisheye|Panorama|Planet|Dolly|Rail|Drone}
        \p{Fov=30} \p{Zoom=2} (?t:…) = what the camera frames.  \p{View=Split|Quad} = several viewports.
        \p{Controls=Orbit|Map|Trackball|Fly|FirstPerson|PointerLock}.  Flags: f = fly, a = anamorphic cinema.
WORLD   \p{Env=Room|Studio|Sunset|Night|Neon|Forest|Void} \p{Blur=0.4}  flag e = env as background
        \p{Sky=Clear|Hazy|Mars|Alien} \p{Time=0..24|Dawn|Noon|Dusk|Midnight|Cycle}
        \p{Fog=Linear|Exp2|Soup}[color] \p{Mirror} \p{Water} \p{Reflect} \p{Tone=AgX} \p{Exposure=1.2}
        flag l = lights out (only your lights remain).
```

---

## 1. Why `\p{…}`?

In a regex, `\p{L}` matches "any letter" and `\p{Script=Greek}` matches "any Greek character". A *property* of the
thing, not the thing itself. Light is the ultimate property of a scene: it is not an object, it is how objects are
*perceived*. Therefore lights are Unicode property escapes. This is the most rigorous sentence in the codebase.

And `\P{…}` — the negated property, "anything that is NOT a letter" — becomes the **anti-light**: a lamp with a
negative intensity that *removes* light from whatever it touches. three.js happily renders it. Your tone mapper will
have opinions. Those opinions are part of the art.

```
/^(?<grid>\s[white-sky]{144,1.2})\P{Point}[@0,3,0 2](?=orbit:3)/giy
```

The bare escapes keep their old meaning: `\p` is still a plane, `\P` a wireframe plane. Only `\p{` opens a property.
The parser checks for the brace, exactly like a real engine does.

### Loose matching

Unicode says property names are matched loosely (UAX #44, LM3): ignore case, whitespace, underscores and hyphens.
So do we. `\p{Rect_Area}`, `\p{rectarea}`, `\p{RECT-AREA}` and `\p{Rect Area}` are one light. Perl's
`\p{Name:Value}` spelling is also accepted for `\p{Name=Value}`, because we are generous to people who learned
regex from Perl and have suffered enough.

---

## 2. Lights

### 2.1 Placement: lights are zero-width

A light is an assertion about the scene, not a thing in it. Like `\w` (water), it consumes **no width** in a
sequence: `\b\p{Point}\b` is two boxes side by side with a light at the origin (the middle of the scene). To put a
light somewhere, either:

- **offset it:** `\p{Spot}[@4,10,6]`, or
- **lay it out:** `(?<ring>\p{Spot}[@0,9,0]{6,3})` — six spotlights in a ring, 9 units up, spread ×3.

Quantifiers instance lights like anything else, then the compiler pulls them out of the instance stream and turns
them into real `THREE.*Light`s. Lights are never instances and never cost a draw call.

### 2.2 The cast

| Atom | three.js | Personality |
|------|----------|-------------|
| `\p{Point}` | `PointLight` (decay 2) | A bulb. Glows. Costs 6 shadow renders when it casts. |
| `\p{Spot}` | `SpotLight` | Aims at the scene centre. `[*]` gives it a fake volumetric beam. |
| `\p{Area}` | `RectAreaLight` | A softbox facing the scene. Physically lovely. Cannot cast shadows (three.js limitation). |
| `\p{Hemi}` | `HemisphereLight` | Sky above, ground below. Class color = sky. |
| `\p{Sun}` | `DirectionalLight` | Direction = from where you put it towards the scene. Shadow camera auto-fitted. |
| `\p{Ambient}` | `AmbientLight` | Flat. Honest. Boring. Useful as `\P{Ambient}` for a sinister global dimmer. |
| `\p{Probe}` | `LightProbe` | Spherical harmonics baked from the finished scene with a `CubeCamera` + `LightProbeGenerator`. |
| `\p{Candle}` | `PointLight` | Warm, flickers on two incommensurate frequencies so it never loops visibly. |
| `\p{Disco}` | `SpotLight` | Hue-cycling, always sweeping, always beamed. Saturday night is a property. |
| `\p{Lightning}` | `DirectionalLight` | Dark, then a double flash, then dark. The environment flashes with it. |

### 2.3 Classes on lights

| Class item | On a light |
|------------|------------|
| color, gradient, palette | the light color (gradients spread across a quantified ring of lights!) |
| scale number | **intensity multiplier** (bigger light = brighter light; it is a regex, not a physics paper) |
| `@x,y,z` | position |
| `*` | spot/disco: visible beam |
| `~` | the three.js helper (`SpotLightHelper`, `PointLightHelper`, …) — debug wireframes |

```
/\k[white 3](?=tumble:0.3)(?<ring>\p{Point}[red-lime-blue @0,2.5,0]{3,2.5})(?=orbit:2)/g
```

### 2.4 Lookaheads on lights

There are at most eight lights, so their motions run on the **CPU** with formulas copied from the GPU motions in
`src/glsl.js` (same `id`, same speeds). That is why a light with `(?=orbit)` and a sphere with `(?=orbit)` orbit in
lockstep. Extras:

| Motion | On a light |
|--------|-----------|
| world motions (`orbit bob wave bounce swarm shake vortex explode fall rise chase flee`) | move the light |
| `spin` `tumble` `wobble` | sweep a spotlight's aim around the scene |
| `pulse` `blink` | modulate intensity |

### 2.5 The budget, and what happens when you ignore it

- **8 real lights.** Forward rendering pays for every light on every pixel. Light #9 and beyond (positional kinds)
  become glowing `\.` particles at the same place, with the same motions, that light nothing. The compiler warns:
  `20 lights: only 8 are real three.js lights …`. This is called "faking it", and it is how every game you love works.
- **4 shadow casters.** Point lights count 6× in the cost warning (cube shadow maps).

---

## 3. Shadows (yes, they dance)

Shadows switch on **automatically** the moment you place a light that can cast. Old programs without lights are
untouched.

The hard part — and the reason the old manual listed shadows under "cannot do" — is that RegThree moves vertices on
the GPU. A normal shadow pass renders the *static* mesh, so the shadow would ignore `(?=dance)`. RegThree gives every
animated draw a `customDepthMaterial` (and `customDistanceMaterial` for point lights) whose vertex shader receives
the **exact same motion GLSL** as the visible material. One depth program per motion variant, cached. The shadow of a
teapot doing `squash, bounce, spin` does `squash, bounce, spin`.

```
/(?<ring>\p{Disco}[@0,9,0]{4,3})(?<grid>\m[silver! 1.2]{16})(?=dance:0.5)/gly
```

| You want | Write |
|----------|-------|
| soft PCF (default) | nothing, or `\p{Shadow}` (which also makes the rig's sun cast) |
| sharper | `\p{Shadow=PCF}` or `\p{Shadow=Basic}` |
| very soft, filmic | `\p{Shadow=VSM}` |
| none | `\P{Shadow}` |
| this group casts no shadow | `(?-c:…)` |
| this group receives no shadow | `(?-r:…)` |

Without flag `g` there is no ground, so RegThree slides an invisible `ShadowMaterial` disc under the scene: you get
the shadow without the floor. Sprites (`\.`, emoji), additive shaders, glass and backdrops never cast.

---

## 4. Inline modifiers `(?c-r-t:…)`

Real PCRE has `(?i:…)` to turn options on for a group and `(?-i)` to turn them off for the rest of a group. RegThree
reuses the exact mechanics with different letters:

| Letter | Default | Meaning |
|--------|---------|---------|
| `c` | on | cast shadows |
| `r` | on | receive shadows |
| `t` | off | camera **target**: the camera frames only these instances |
| `x` | (flag) | extended mode, scoped — this one means exactly what it means in PCRE |
| `^` | | reset everything to defaults, like PCRE2 `(?^)` |

```
/(?<grid>\b[gray]{400}) (?t:\m[gold!])\p{Spot}[@0,12,8]/
```

Here the camera ignores the 400 boxes and frames the teapot. Scoping is exactly PCRE: `(?-c)` without a colon applies
to the rest of the enclosing group; the innermost modifier wins.

---

## 5. Cameras

### 5.1 Projections

| Setting | What you get |
|---------|--------------|
| `\p{Camera=Perspective}` | the default |
| `\p{Camera=Ortho}` | `OrthographicCamera` from the usual angle |
| `\p{Camera=Iso}` | true isometric (35.264° elevation, 45° azimuth). Every strategy game ever. |
| `\p{Camera=Top}` `Front` `Side` | orthographic blueprints |
| `\p{Camera=Fisheye}` | 200° equidistant fisheye: a `CubeCamera` renders 6 faces, a full-screen shader reprojects |
| `\p{Camera=Panorama}` | 360° equirectangular. Screenshot it and you have an HDRI of your regex. |
| `\p{Camera=Planet}` | stereographic "tiny planet": stand in the middle and the floor curls into a world |
| `\p{Fov=20}` | vertical field of view (for fisheye: the lens angle) |
| `\p{Zoom=2}` | twice as close. `\p{Zoom=0.5}` twice as far. |

```
/^(?<disc>(\v[green-shrek 1.6]|\s[pink 0.9]|\b[brown 0.6]){260,1.5})\p{Camera=Planet}/g
```

### 5.2 Camera moves

| Setting | Shot |
|---------|------|
| `\p{Camera=Dolly}` | **dolly zoom** ("Vertigo"): the camera moves in and out while the FOV compensates. The target stays the same size; the world breathes behind it. |
| `\p{Camera=Rail}` | a closed centripetal Catmull-Rom roller coaster through and around the scene, looking ahead |
| `\p{Camera=Drone}` | a slow orbit with altitude changes and a gentle hover |
| flag `a` | **anamorphic**: 2.39:1 letterbox bars, a 32° lens and a slow push-in with lateral drift |

```
/(?<wall>\b[navy-hotpink =]{900})(?t:\m[gold! 3 @0,8,14])\p{Camera=Dolly}\p{Spot}[@0,22,34 1.4]/
```

### 5.3 Controls

| Setting | three/addons |
|---------|--------------|
| flag `i` / `\p{Controls=Orbit}` | `OrbitControls` |
| `\p{Controls=Map}` | `MapControls` (pan with left drag — for maps and strategy views) |
| `\p{Controls=Trackball}` | `TrackballControls` (no up vector, no mercy) |
| flag `f` / `\p{Controls=Fly}` | `FlyControls`: WASD/RF to move, QE to roll, drag to look |
| `\p{Controls=FirstPerson}` | `FirstPersonControls` |
| `\p{Controls=PointerLock}` | `PointerLockControls`: click to lock, WASD, space/shift for up/down, Esc to leave |

Explicit controls beat animated camera moves (you asked to drive). Flag `i` alone does not.

### 5.4 Several viewports

`\p{View=Split}` renders perspective + top. `\p{View=Quad}` renders perspective, top, front and side, like a 3D
editor, using `setViewport`/`setScissor` on one renderer (no extra canvases). Post-FX flags are bypassed in multi-view
and cube-camera modes; the compiler tells you.

---

## 6. Environment

### 6.1 Environment maps (reflections and ambient)

`\p{Env=…}` bakes a PMREM environment: `Room` is three's `RoomEnvironment`; `Studio`, `Sunset`, `Night`, `Neon`,
`Forest` and `Void` are tiny HDR scenes (a gradient sphere plus emissive "lamps") baked by `PMREMGenerator` at build
time — no downloads. A class tints it: `\p{Env=Studio}[pink]`. `\P{Env}` removes environment lighting entirely
(metals turn black, like in 2004).

Flag `e` shows the environment as the background, blurred (`scene.backgroundBlurriness`, default 0.35, set it with
`\p{Blur=0.8}`).

### 6.2 The sky and the clock

`\p{Sky}` adds three's physical `Sky.js` (Rayleigh + Mie scattering) and uses a PMREM of it as the environment, so
everything is lit by the sky it stands under. Presets: `Clear`, `Hazy`, `Mars` (butterscotch), `Alien` (teal).
The Sky shader has no color knob, so RegThree patches one in. We are not proud. We are thorough.

`\p{Time=17.5}` sets the time of day: sun direction, warmth near the horizon, intensity, shadow direction, the sky,
the water's sun glint and the shader uniforms all follow. After 18:00 the sun sets and a blue moon takes over.
`\p{Time=Cycle}` runs 24 hours per minute (flag `h` makes it 3×, naturally). Named times: `Dawn` `Noon` `Dusk`
`Midnight`. Setting a time implies a sky unless you write `\P{Sky}`.

```
/(?<grid>(?:(?<tower>\b[gray-white 1.4]{2})|(?<tower>\b[gray-white 1.4]{5})|(?<tower>\b[gray-white 1.4]{9})){64,1.3})\p{Time=Cycle}\p{Shadow}/gy
```

### 6.3 Floors that reflect

| Setting | three.js | Notes |
|---------|----------|-------|
| `\p{Mirror}` | `Reflector` | a perfect mirror disc under the scene (one extra scene render per frame) |
| `\p{Water}` | `Water.js` | reflective, distorted ocean. Its normal map is generated procedurally, so no texture download. |
| `\p{Reflect}` | `CubeCamera` | metals (`!`) reflect the *actual scene*, refreshed every 4th frame |

```
/(?<ring>\s[silver! 1.4]{10,1.4})/ /\k[gold! 2](?=spin)\p{Mirror}\p{Reflect}\p{Env=Sunset}/ey
```

### 6.4 Fog, tone, exposure

`\p{Fog=Linear}` (`THREE.Fog`), `\p{Fog=Exp2}` (`FogExp2`), and `\p{Fog=Soup}`: pea soup. Fog is sized to the scene;
a class colors it and its scale thins it (`\p{Fog=Exp2}[white 2]` is half as thick). Without a sky, the background
becomes the fog color, which is what fog looks like.

`\p{Tone=ACES|AgX|Neutral|Cineon|Reinhard|Linear|None}` picks the tone mapping; `\p{Exposure=1.4}` the exposure.

### 6.5 Lights out

Flag `l` switches off the rig: no sun, no sky light, environment at 4%. Only your `\p{…}` lights, glowing materials
(`*`), particles and emissive shaders remain. Every moody example in this document uses it.

```
/(?<ring>(?:\c[ivory 0.45]\p{Candle}[@0,0.7,0]){8,1.6})\P{Shadow}\p{Fog=Linear}[#120806]/gli /\m[silver! 1.4]/
```

---

## 7. Decoding procedure for agents (cinematography edition)

1. **Is the request about mood?** Night, noir, candles, concert, horror → flag `l` + your own lights.
2. **Where is the light coming from?** One key light → `\p{Spot}[@x,y,z]` above and in front. Many → a layout.
3. **Does anything move?** Shadows come free. Make sure the movers do not sit inside `(?-c:…)`.
4. **What does the camera care about?** Wrap it in `(?t:…)`.
5. **Is there a famous shot?** Vertigo → `Dolly`. Strategy game → `Iso` + `\p{Controls=Map}`. GoPro → `Fisheye`.
   Real estate listing → `\p{Camera=Planet}` and a lawyer.
6. **Outdoors?** `\p{Time=…}` beats any anchor; add `\p{Water}` near the sea.
7. **Budget check:** ≤ 8 lights, ≤ 4 casters, no cube-camera mode on 200k instances.

## 8. Error → fix

| Error says | Fix |
|------------|-----|
| `Unknown property '\p{Spto}'. Did you mean '\p{Spot}'?` | take the suggestion |
| `\p{Camera} needs a value` | `\p{Camera=Ortho}` |
| `Light \p{Spot} takes no value` | color it with a class: `\p{Spot}[red]` |
| `\P{Camera} means nothing` | only `Shadow Env Sky Fog` and lights can be negated |
| `Nothing to repeat: \p{mirror} is a zero-width stage setting` | settings are singletons; quantify lights instead |
| `Nothing to animate: \p{sky} is a stage setting` | put the lookahead on a light or a shape |
| `Unknown inline modifier 'i'` | RegThree modifiers are `c r t x` |
| `only 8 are real three.js lights` | fine (they are faked) — or use fewer, brighter lights |

## 9. Implementation notes (for the humans who maintain this)

- `src/parse.js` — one fenced block: `LIGHTS`, `STAGE`, `MODIFIERS`, `parseProperty`, `parseModifiers`.
- `src/compile-lights.js` — pure data: light extraction, the 8/4 budgets, faked lights, the camera target,
  `plan.stage`, lint and `explain()` lines. No three.js (invariant 1).
- `src/runtime/lights.js` — the three.js side, called through nine hooks from `runtime.js`.
- `src/glsl-lights.js` — beam, env-gradient and fisheye/panorama/planet shaders.
- `test/lights.mjs` — ~100 tests, including that every token here appears in SPEC.md.
