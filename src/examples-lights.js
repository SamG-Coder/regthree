// Golden examples for lights, shadows, cameras and environments (\p{…}, \P{…}, (?c-r-t:…), flags a e f l).
// Same shape as src/examples.js; spread into EXAMPLES there. Every one is tested by `npm test`.
export const LIGHT_EXAMPLES = [
  {
    name: 'disco-spotlights',
    title: 'Disco inferno (lights out, 4 disco spots, real shadows)',
    intent: 'Lights out. Four hue-cycling disco spotlights with volumetric beams sweep a grid of dancing chrome teapots; the shadows dance too.',
    src: String.raw`/(?<ring>\p{Disco}[@0,9,0]{4,3})(?<grid>\m[silver! 1.2]{16})(?=dance:0.5)/gly`,
  },
  {
    name: 'noir',
    title: 'Film noir (one swinging spot, VSM shadows, anamorphic)',
    intent: 'A single swinging spotlight over the word NOIR in a dark room, soft variance shadow maps, letterboxed 2.39:1 with a slow push-in.',
    src: String.raw`/\QNOIR\E[white]\p{Spot}[@3,12,9 1.5 *](?=wobble:0.4)\p{Shadow=VSM}\p{Tone=AgX}/glai`,
  },
  {
    name: 'time-lapse',
    title: 'Time-lapse city (physical sky, 24h in 60s)',
    intent: 'A city of towers under a physically based Sky.js sky; the sun rises, crosses and sets every minute, shadows follow, then the moon takes over.',
    src: String.raw`/(?<grid>(?:(?<tower>\b[gray-white 1.4]{2})|(?<tower>\b[gray-white 1.4]{5})|(?<tower>\b[gray-white 1.4]{9})){64,1.3})\p{Time=Cycle}\p{Shadow}/gy`,
  },
  {
    name: 'hall-of-mirrors',
    title: 'Hall of mirrors (Reflector floor + cube-camera reflections)',
    intent: 'A ring of chrome spheres around a spinning golden knot, on a real mirror floor, under a blurred sunset environment; the knot reflects the actual spheres. Two literals = two overlaid layers.',
    src: String.raw`/(?<ring>\s[silver! 1.4]{10,1.4})/ /\k[gold! 2](?=spin)\p{Mirror}\p{Reflect}\p{Env=Sunset}/ey`,
  },
  {
    name: 'tiny-planet',
    title: 'Tiny planet (stereographic cube-camera projection)',
    intent: 'A forest on a ground disc, seen through a tiny-planet projection: the floor curls into a little world with the sky all around it.',
    src: String.raw`/^(?<disc>(\v[green-shrek 1.6]|\s[pink 0.9]|\b[brown 0.6]){260,1.5})\p{Camera=Planet}/g`,
  },
  {
    name: 'vertigo',
    title: 'Vertigo (dolly zoom)',
    intent: 'The Hitchcock shot: the camera dollies in and out while the field of view compensates, so the golden teapot stays put and the world warps behind it.',
    src: String.raw`/(?<wall>\b[navy-hotpink =]{900})(?t:\m[gold! 3 @0,8,14])\p{Camera=Dolly}\p{Spot}[@0,22,34 1.4]/`,
  },
  {
    name: 'quad-view',
    title: 'Quad view (editor-style viewports, orbiting RGB lights)',
    intent: 'A white knot lit by three orbiting red/green/blue point lights, shown in four viewports: perspective, top, front and side.',
    src: String.raw`/\k[white 3](?=tumble:0.3)(?<ring>\p{Point}[red-lime-blue @0,2.5,0]{3,2.5})(?=orbit:2)\p{View=Quad}/gl`,
  },
  {
    name: 'anti-light',
    title: 'The anti-light (\\P{Point}: a lamp that emits darkness)',
    intent: 'A sunny field of spheres. A negated point light circles above it, sucking the light (and some of the sanity of the tone mapper) out of everything it passes.',
    src: String.raw`/^(?<grid>\s[white-sky]{144,1.2})\P{Point}[@0,3,0 2](?=orbit:3)/giy`,
  },
  {
    name: 'candlelight',
    title: 'Candlelight dinner (8 flickering candles)',
    intent: 'Lights out. Eight flickering candles in a ring around a silver teapot on a table. Shadows off, so it stays cheap.',
    src: String.raw`/(?<ring>(?:\c[ivory 0.45]\p{Candle}[@0,0.7,0]){8,1.6})\P{Shadow}\p{Fog=Linear}[#120806]/gli /\m[silver! 1.4]/`,
  },
  {
    name: 'fisheye-swarm',
    title: 'Fisheye swarm (200° equidistant fisheye)',
    intent: 'Stand inside a swarm of glowing gems and look through a 200° fisheye lens.',
    src: String.raw`/$(?<sphere>\a[cyan-violet-hotpink* 0.8]{600,1.6})(?=swarm,tumble)\p{Camera=Fisheye}\p{Zoom=12}/is`,
  },
  {
    name: 'golden-hour',
    title: 'Golden hour (hazy sky, water, long shadows)',
    intent: 'Late afternoon on the water: a hazy Sky.js sky at 17:12, Water.js waves, buoys bobbing, long golden shadows.',
    src: String.raw`/(?<disc>(\c[orange 0.7]\s[white 0.5 @0,0.6,0]){40,1.6})(?=bob)\p{Sky=Hazy}\p{Time=17.2}\p{Water}\p{Shadow}/iy`,
  },
  {
    name: 'blueprint',
    title: 'Blueprint (isometric ortho camera, area light)',
    intent: 'An isometric orthographic diorama of gears and pyramids, lit by a soft rectangular area light.',
    src: String.raw`/(?<grid>(\g[#9ec5ff=]|\y[white]){36,1.2})(?=spin:0.3)\p{Area}[@-6,8,6 2]\p{Camera=Iso}\p{Env=Studio}/g`,
  },
];
