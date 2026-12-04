// Golden examples for post-processing, GPU compute, animation, audio and XR — the (*VERBS).
// Same shape as src/examples.js (spread into EXAMPLES there); every one is compiled by `npm test`.
export const EXAMPLES_FX = [
  {
    name: 'boids',
    title: 'Boids (GPU flocking, 3k agents)',
    intent: '3000 cones flocking on the GPU (positions live in a float texture), facing where they fly, with motion trails. Hover to scatter them.',
    src: String.raw`/^(?<scatter>\v[cyan-hotpink 0.6]{3000})(?=boids)(*AFTERIMAGE:0.85)$/iy`,
  },
  {
    name: 'gravity-galaxy',
    title: 'N-body-ish galaxy (30k particles)',
    intent: 'A disc of 30k particles in softened orbits around the center, simulated on the GPU, bloomed. The pointer is a small black hole.',
    src: String.raw`/(?<disc>\.[white-violet-hotpink]{30000})(?=gravity)(*BLOOM:1.1)(*FILM:0.3)/sy`,
  },
  {
    name: 'cloth',
    title: 'Cloth in the wind (Verlet on the GPU)',
    intent: 'A 30×30 wall of boxes pinned at the top, simulated as cloth with gusting wind, with depth-based ambient occlusion and SMAA.',
    src: String.raw`/^(?<wall>\b[crimson-gold 0.9]{900,0.6})(?=cloth)(*SSAO:1.5)(*SMAA)/giy`,
  },
  {
    name: 'rave',
    title: 'Rave (synth drum machine → (?=beat))',
    intent: 'A synthesized 128 bpm beat (click the scene to unmute) drives a ring of glowing spheres and a dancing floor through an AnalyserNode.',
    src: String.raw`/$(?<ring>\s[hotpink-cyan-lime*]{48})(?=rave) (?<disc>\b[vapor vaporblue vaporgreen*0.7]{200})(?=groove)(*BEAT:128)(*BLOOM:1.1)(*RGBSHIFT)/iy`,
  },
  {
    name: 'tiny-city',
    title: 'Tilt-shift toy city with a camera dolly',
    intent: 'A grid of towers that looks like a miniature: tilt-shift blur, depth AO, a warm LUT, and an AnimationMixer flying the camera.',
    src: String.raw`/^(?<grid>(?:(?<tower>\b[white sand gray coral]{5})|(?<tower>\b[white sand]{2})|\c[green 0.8]){144,1.1})(*TILTSHIFT:7)(*SSAO:1.5)(*LUT:warm)(*DOLLY:24)/g`,
  },
  {
    name: 'noir-teapots',
    title: 'Film noir teapots (morph + DOF, VR-ready)',
    intent: 'Metal teapots morphing into spheres and cubes, depth of field, film grain, a noir LUT, and an Enter-VR button that degrades gracefully.',
    src: String.raw`/(?<ring>\m[white!]{12})(?=morph:0.5,spin:0.2)(*DOF:10)(*FILM:0.8)(*LUT:noir)(*VR)/igy`,
  },
  {
    name: 'gameboy',
    title: 'Pocket console',
    intent: 'A cube of tumbling icosahedra, pixelated by RenderPixelatedPass and graded to four shades of green.',
    src: String.raw`/(?<cube>\i[white]{125})(?=tumble)(*PIXELATE:5)(*LUT:gameboy)/iy`,
  },
  {
    name: 'rewind',
    title: 'Rewind (an explosion, backwards)',
    intent: 'A tower that explodes — with time running in reverse, so it implodes — leaving motion trails.',
    src: String.raw`/(?<tower>\b[cyan-violet*]{30})(?=explode)(*REVERSE)(*AFTERIMAGE:0.9)/iy`,
  },
  {
    name: 'bad-day',
    title: '(*FAIL)',
    intent: 'The scene compiles, but it is having a bad day: glitch, red LUT, RGB shift.',
    src: String.raw`/\Q404\E[white*](?=shake)(*FAIL)/i`,
  },
  {
    name: 'comic',
    title: 'Comic book knots',
    intent: 'Motionless torus knots with white outlines (OutlinePass) printed as a halftone.',
    src: String.raw`/^(?<sphere>\k[red yellow blue]{40})(*OUTLINE:3)(*HALFTONE:4)/iy`,
  },
  {
    name: 'theremin',
    title: 'Theremin pond',
    intent: 'Spheres on water flee the pointer; a PositionalAudio theremin follows it (pitch = left/right). Half speed.',
    src: String.raw`/^\w(?<disc>\s[cyan 0.6]{200})(?=flee,bob)(*THEREMIN)(*SLOWMO:0.5)/iy`,
  },
  {
    name: 'bench',
    title: 'Benchmark: 50k-instance galaxy',
    intent: 'Runs (*BENCH:5): frame-time graph, CPU and (where available) GPU timings, then a report in window.__r3bench.',
    src: String.raw`/(?<galaxy>(\s|\a)[white-violet*0.3]{50000})(?=orbit:0.2)(*BENCH:5)/d`,
  },
];
