// Golden examples for materials, textures and the extra &shader presets ([:posix:] classes).
// Spread into EXAMPLES by src/examples.js, so they are tested and mirrored to examples/*.r3 like the rest.
export const MATERIAL_EXAMPLES = [
  {
    name: 'material-zoo',
    title: 'Material zoo: every three.js material model',
    intent: 'Three shelves of knots: basic lambert phong toon normal depth / matcaps / physical variants.',
    src: String.raw`/(\k[[:basic:]] \k[[:lambert:]] \k[[:phong:]] \k[[:toon:]] \k[[:normal:]] \k[[:depth:]])[ghost @0,2.4,0](?=spin:0.3)/iy
/(\k[[:matcap:]] \k[[:clay:]] \k[[:jade:]] \k[[:pearl:]] \k[[:obsidian:]] \k[[:standard:]])[ghost](?=spin:0.3)/
/(\k[[:clearcoat:]] \k[[:carpaint:]] \k[[:sheen:]] \k[[:iridescent:]] \k[[:brushed:]] \k[[:velvet:]])[crimson @0,-2.4,0](?=spin:0.3)/`,
  },
  {
    name: 'jewel-box',
    title: 'Jewel box (transmission, IOR, dispersion)',
    intent: 'A ring of diamonds, soap bubbles and crystals around a candy-red car-paint teapot, at dusk.',
    src: String.raw`/$(?<ring>(\a[[:diamond:] white 1.2]|\s[[:soap:] white]|\d[[:crystal:] cyan]){18,1.2})(?=spin:0.3,bob:0.5)/igy
/\m[[:carpaint:] crimson 3](?=spin:0.2)/`,
  },
  {
    name: 'texture-atlas',
    title: 'Texture atlas: 13 procedural textures, one draw call',
    intent: 'A grid of tumbling boxes, each with a random procedural texture — all in one atlas, one draw.',
    src: String.raw`/(?<grid>\b[[:checker:][:stripes:][:dots:][:noise:][:bricks:][:wood:][:marble:][:uvgrid:][:emoji:][:camo:][:tiles:][:circuit:][:scales:]]{144})(?=tumble:0.2)/iy`,
  },
  {
    name: 'museum',
    title: 'Museum of teapots',
    intent: 'Marble pedestals in a ring, each carrying a pearl matcap teapot; daytime, ground.',
    src: String.raw`/^(?<ring>\c[[:marble:] 1.2]{8,1.5})/igy
/(?<ring>\m[[:pearl:] 1.2]{8,1.5})[@0,1.2,0](?=spin:0.3)/`,
  },
  {
    name: 'shader-zoo-2',
    title: 'Shader zoo, part 2',
    intent: 'One sphere per new &shader preset: dissolve voronoi rim hologram mercury cosmos haze ink scanline disco.',
    src: String.raw`/(\s[&dissolve 2] \s[&voronoi 2] \s[&rim cyan 2] \s[&hologram cyan 2] \s[&mercury 2])[@0,1.4,0](?=spin:0.3)/iy
/(\s[&cosmos 2] \s[&haze 2] \s[&ink orange 2] \b[&scanline 1.6] \s[&disco 2])[@0,-1.4,0](?=spin:0.3)/`,
  },
  {
    name: 'disco-inferno',
    title: 'Disco inferno',
    intent: 'A disco ball over a glowing checker dance floor; a crowd of velvet capsules dancing.',
    src: String.raw`/$(?<grid>\p[[:checker:] hotpink cyan violet yellow *]{144,0.62})/iy
/\s[&disco 4 @0,6,0](?=spin:0.3)/
/(?<disc>\e[[:velvet:] hotpink violet cyan]{40,0.9})[@0,0.6,0](?=dance)/`,
  },
  {
    name: 'toon-town',
    title: 'Toon town',
    intent: 'Cel-shaded cone trees and bushes on a toon lawn, wobbling, outlined (flag o), daytime.',
    src: String.raw`/^(?<disc>(\v[[:toon:] green 1.5]|\s[[:toon:] lime]){60,1.2})(?=wobble:0.3)/iyo
/\p[[:toon:] olive 30 @0,-0.8,0]/`,
  },
  {
    name: 'crate-pyramid',
    title: 'Crate pyramid',
    intent: 'A pyramid of wooden crates (texture repeat 2), gently bobbing.',
    src: String.raw`/^(?<pyramid>\b[[:wood:]{2}]{55})(?=bob:0.2)/igy`,
  },
  {
    name: 'uv-debug',
    title: 'UV debug',
    intent: 'Every primitive shape wearing the UV-debug texture, to see how each one is unwrapped.',
    src: String.raw`/(?<grid>.[[:uvgrid:]]{36})(?=spin:0.3)/iy`,
  },
];
