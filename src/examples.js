import { MATERIAL_EXAMPLES } from './examples-materials.js'; // materials additions
// Golden examples. These are the canonical training set: every one is tested (npm test)
// and mirrored to examples/*.r3 by `node bin/r3.mjs examples`.
import { GEOMETRY_EXAMPLES } from './examples-geometry.js'; // --- geometry additions
import { LIGHT_EXAMPLES } from './examples-lights.js';
import { EXAMPLES_FX } from './examples-fx.js'; // --- fx/compute additions ---
export const EXAMPLES = [
  {
    name: 'hello-box',
    title: 'Hello, box',
    intent: 'The smallest possible scene.',
    src: String.raw`/\b(?=spin)/i`,
  },
  {
    name: 'neon-ring',
    title: 'Neon torus ring',
    intent: '64 glowing tori in a ring, pink-to-cyan gradient, spinning, at night.',
    src: String.raw`/^(?<ring>\t[hotpink-cyan*]{64})(?=spin,bob)$/isy`,
  },
  {
    name: 'galaxy',
    title: 'Galaxy (40k instances, 2 draw calls)',
    intent: 'A spiral galaxy of tiny glowing spheres and gems, slowly orbiting.',
    src: String.raw`/(?<galaxy>(\s|\a)[white-violet-hotpink*0.35]{40000})(?=orbit:0.15)/sdiu`,
  },
  {
    name: 'ocean-buoys',
    title: 'Ocean with bobbing buoys',
    intent: 'Animated water backdrop, a disc of buoys riding the waves, daytime.',
    src: String.raw`/^\w(?<disc>(\c[orange 0.6]\s[white 0.5]){60,1.6})(?=wave)/imy`,
  },
  {
    name: 'terrain-crystals',
    title: 'Terrain + crystal field',
    intent: 'Procedural terrain at dusk with a field of glowing crystals.',
    src: String.raw`/\n(?<scatter>\a[cyan-violet*0.8]{300,2})(?=tumble:0.4,pulse)$/imgy`,
  },
  {
    name: 'dna',
    title: 'DNA helix',
    intent: 'Two-color helix of spheres joined by rods, twisting slowly.',
    src: String.raw`/(?<helix>(\s[hotpink 0.6] \c[white 0.25] \s[cyan 0.6]){80,0.9})(?=orbit:0.4)/xiy`,
  },
  {
    name: 'city',
    title: 'Metal city grid',
    intent: 'A grid of towers of metal boxes in a mist, interactive.',
    src: String.raw`/(?<grid>(?:(?<tower>\b[silver-navy!]{6})){81,1.2})(?=pulse:0.3)$/imgy`,
  },
  {
    name: 'shader-zoo',
    title: 'Shader zoo',
    intent: 'One knot per shader preset, side by side.',
    src: String.raw`
/ \k[&toon cyan 1.5]
  \k[&plasma 1.5]
  \k[&holo cyan 1.5]
  \k[&lava 1.5]
  \k[&rainbow 1.5]
  \s[&ocean 2]
/xiy  # x flag: whitespace and # comments are ignored`,
  },
  {
    name: 'disco',
    title: 'Disco ball',
    intent: 'A sphere of metal tiles with a palette, spinning above a dance floor.',
    src: String.raw`/(?<sphere>\p[silver gold hotpink cyan!]{900,1.3})(?=orbit:0.6)(?<grid>\b[#222 #f0f #0ff #ff0 *0.95]{144})(?=pulse:2)/igy`,
  },
  {
    name: 'any-match',
    title: '. matches anything',
    intent: 'A scatter of random shapes. The dot picks a random primitive per instance.',
    src: String.raw`/(?<scatter>.{400,1.4})(?=tumble)/iys`,
  },
  {
    name: 'backref-towers',
    title: 'Backreferences',
    intent: 'Define a little sculpture once in group 1, then reuse it with \\1.',
    src: String.raw`/(\c[gold!]\t[crimson]\s[gold*]) \1 \1 \1/iy`,
  },
  {
    name: 'jellyfish',
    title: 'Holo jellyfish',
    intent: 'Additive holographic blobs, jiggling, drifting in a misty night.',
    src: String.raw`/^(?<scatter>\s[cyan-violet &holo 2]{60,2})(?=jelly,bob:0.5)$/imsy`,
  },
  {
    name: 'frog-rain',
    title: 'It is raining frogs',
    intent: 'Emoji billboards (\\u{...}) falling and wobbling onto an ocean. Biblical.',
    src: String.raw`/^\w(?<scatter>\u{1F438}[2.5]{400,1.6})(?=fall:0.4,wobble)/iy`,
  },
  {
    name: 'hello-text',
    title: '\\Q text \\E',
    intent: 'Literal text the regex way: \\Q...\\E quotes it, and it becomes voxels.',
    src: String.raw`/^\QREGEX\E[hotpink-cyan-lime*](?=bob,wobble:0.5)$/iyu`,
  },
  {
    name: 'fractal',
    title: 'Fractal via (?R)',
    intent: 'A ring of six gems, each containing the whole pattern again at 45% scale. Recursion depth 4 = 9k instances.',
    src: String.raw`/(?<ring>(\i[gold-hotpink*](?R)){6})(?=orbit:0.3)/iyu`,
  },
  {
    name: 'part-the-sea',
    title: 'Hover to part the sea',
    intent: '(?=flee) reads the mouse on the GPU. Move your cursor over the grid.',
    src: String.raw`/(?<grid>\b[cyan-violet 0.9]{2500,0.7})(?=flee,wave:0.3)/igy`,
  },
  {
    name: 'boom',
    title: 'Click to (?=boom)',
    intent: 'A golden pyramid of cubes. Click anywhere on it.',
    src: String.raw`/^(?<pyramid>\b[gold!]{285})(?=boom)/igu`,
  },
  {
    name: 'heart',
    title: 'Heart of hearts',
    intent: 'Hearts arranged on the parametric heart curve. Pulsing. Bloom. Feelings.',
    src: String.raw`/^(?<heart>\h[hotpink-crimson*0.8]{140})(?=pulse,bob:0.5)$/iyu`,
  },
  {
    name: 'sierpinski',
    title: 'Sierpinski particles',
    intent: '60,000 particles placed by the chaos game. \\. is a glowing billboard.',
    src: String.raw`/(?<sierpinski>\.[cyan-violet-hotpink 0.5]{60000})(?=orbit:0.2,swarm:0.1)/iys`,
  },
  {
    name: 'vortex',
    title: 'Particle vortex',
    intent: 'A sunflower disc of 80k particles with differential rotation (inner spins faster).',
    src: String.raw`/(?<disc>\.[orange-hotpink-violet 0.6]{80000,0.25})(?=vortex:0.3)/iyu`,
  },
  {
    name: 'teapot-party',
    title: 'Teapot party (vaporwave)',
    intent: 'A dome of chrome teapots doing the party macro (dance + pulse + swarm) with the v flag.',
    src: String.raw`/$(?<dome>\m[&chrome 1.2]{90,1.3})(?=party:0.5)/iyv`,
  },
  {
    name: 'cursed',
    title: 'Cursed teapots on a CRT',
    intent: '&cursed shader, panic macro (shake + flee + blink), c flag = CRT.',
    src: String.raw`/(?<scatter>\m[&cursed 1.4]{40,1.5})(?=panic)/iyc`,
  },
  {
    name: 'tornado',
    title: 'Debris tornado',
    intent: 'A tornado layout of random debris over terrain, spinning faster near the core.',
    src: String.raw`/\n(?<tornado>(\b|\i|\a|\g)[gray-silver-tan 0.7]{1500})(?=vortex:0.5,tumble)$/imy`,
  },
  {
    name: 'pixel-garden',
    title: 'Pixel rose garden',
    intent: 'Hearts and stars on a rhodonea (rose) curve. p flag = dithered pixel art.',
    src: String.raw`/^(?<rose>(\h|\z)[hotpink-gold*]{500})(?=spin,bob)/iyp`,
  },
  {
    name: 'matrix-wall',
    title: 'Wall of &matrix',
    intent: 'A wall of cubes running the matrix shader, waving, through a CRT.',
    src: String.raw`/(?<wall>\b[&matrix]{900,0.7})(?=wave:0.3)/iyc`,
  },
  {
    name: 'campfire',
    title: 'Two layers: fire ring + star',
    intent: 'Separate /literals/ are layers overlaid at the origin. Ring of &fire cones around a golden star.',
    src: String.raw`
/$(?<ring>\v[&fire 2]{14,1.5})(?=jelly:2)/imy
/\z[gold* 3](?=spin,bob)/`,
  },
  {
    name: 'trip',
    title: 'Kaleidoscope trip',
    intent: 'Knot layout of rainbow knots, k (kaleidoscope) + t (trip) + h (hyper-speed).',
    src: String.raw`/(?<knot>\k[&rainbow 0.8]{160})(?=tumble,pulse)/iykth`,
  },
  {
    name: 'snake',
    title: 'Random-walk snake',
    intent: 'A seeded random walk (snake layout) of capsules, outlined (o flag).',
    src: String.raw`/^(?<snake>\e[lime-teal-cyan]{400,0.7})(?=bob:0.5)/igyo`,
  },
  {
    name: 'stress',
    title: 'Stress test: 200k cubes',
    intent: 'Two hundred thousand animated cubes. One draw call.',
    src: String.raw`/(?<cube>\b[#ff5d73-#ffd166-#4cc9f0 0.6]{200000,0.6})(?=wave)/idy`,
  },
  ...GEOMETRY_EXAMPLES, // --- geometry additions
  ...MATERIAL_EXAMPLES, // materials additions
  ...LIGHT_EXAMPLES,
  ...EXAMPLES_FX, // --- fx/compute additions ---
];
