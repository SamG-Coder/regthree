// /DEMO(?=SCENE)/ — the acts of the RegThree demo (demo.html). Every act is one RegThree program.
// Timing is in bars at 120 bpm (one bar = 2 s), so every cut lands on a downbeat of (*BEAT:120).
export const BPM = 120;
export const BAR = 60 / BPM * 4;

export const ACTS = [
  {
    id: 'boot', bars: 4, act: 'PROLOGUE', title: 'In the beginning, there was a box',
    src: String.raw`/\b[white](?=spin:0.6)\p{Spot}[@0,9,6 2 *]\p{Shadow=Soft}(*BEAT:120)/gly`,
  },
  {
    id: 'title', bars: 6, act: 'I', title: 'RegThree',
    src: String.raw`/^\QREGTHREE\E[hotpink-cyan-lime*](?=bob,wobble:0.5)(*BEAT:120)(*BLOOM:1.1)(*AFTERIMAGE:0.8)$/sy`,
  },
  {
    id: 'instancing', bars: 6, act: 'II', title: 'quantifiers are instancing',
    src: String.raw`/$(?<sphere>\b[#ff5d73-#ffd166-#4cc9f0 0.7]{100000,0.45})(?=wave,beat:0.5)(*BEAT:120)(*BLOOM:0.6)$/sy`,
  },
  {
    id: 'galaxy', bars: 6, act: 'III', title: 'one hundred and twenty thousand particles',
    src: String.raw`/(?<galaxy>\.[white-violet-hotpink 0.45]{120000})(?=orbit:0.2,swarm:0.04)(*BEAT:120)(*BLOOM:1.3)/sy`,
  },
  {
    id: 'fractal', bars: 6, act: 'IV', title: '(?R) — the pattern contains itself',
    src: String.raw`/(?<ring>(\i[gold-hotpink*](?R)){6})(?=orbit:0.3,beat:0.4)(*BEAT:120)(*BLOOM:1)(*AFTERIMAGE:0.75)/y`,
  },
  {
    id: 'lorenz', bars: 6, act: 'V', title: 'strange attractor, threaded on a tube',
    src: String.raw`/(?<lorenz>(?>(){1800})[cyan-violet-hotpink*])(?=orbit:0.12)(*BEAT:120)(*BLOOM:1.2)/sy`,
  },
  {
    id: 'frogs', bars: 6, act: 'VI', title: 'it is raining frogs',
    src: String.raw`/$\w(?<scatter>\u{1F438}[2.5]{500,1.7})(?=fall:0.45,wobble)(*BEAT:120)/my`,
  },
  {
    id: 'goblets', bars: 6, act: 'VII', title: 'diamonds, lathes, spotlights',
    src: String.raw`/$(?<ring>(?>\N{lathe:goblet}[[:diamond:] cyan-hotpink 1.2]{12,1.3})[gold!])(?=orbit:0.2,bob:0.3)\p{Spot}[@0,10,6 *]\p{Shadow=Soft}(*BEAT:120)(*BLOOM:0.9)/gy`,
  },
  {
    id: 'disco', bars: 6, act: 'VIII', title: 'lights out. teapots, dance.',
    src: String.raw`/(?<ring>\p{Disco}[@0,9,0]{4,3})(?<grid>\m[silver! 1.2]{16})(?=dance:0.5,groove:0.4)(*BEAT:120)/gly`,
  },
  {
    id: 'boids', bars: 6, act: 'IX', title: 'three thousand birds, computed on the GPU',
    src: String.raw`/^(?<scatter>\v[cyan-hotpink 0.6]{3000})(?=boids)(*BEAT:120)(*AFTERIMAGE:0.88)$/y`,
  },
  {
    id: 'kaleido', bars: 6, act: 'X', title: 'kaleidoscope',
    src: String.raw`/(?<knot>\k[&rainbow 2.4]{90,0.45})(?=tumble,beat)(*BEAT:120)(*BLOOM:0.8)/ykt`,
  },
  {
    id: 'cursed', bars: 2, act: 'XI', title: '(*FAIL)',
    src: String.raw`/(?<ring>\m[&cursed 2.6]{10,0.8})(?=shake,blink:0.5,spin)(*BEAT:120)(*FAIL)/y`,
  },
  {
    id: 'finale', bars: 8, act: 'FIN', title: 'thank you for matching',
    src: String.raw`/^\QTHANKS\E[gold-hotpink-cyan*](?=bob,beat:0.6)(*BEAT:120)(*BLOOM:0.8)$/sy
/(?<sphere>\.[gold hotpink cyan lime 0.6]{6000,0.5})(?=explode:0.3)/`,
  },
];
