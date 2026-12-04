// Tests for [:posix:] material models, procedural textures/atlases and the extra &shader presets.
// Called from test/run.mjs with its ok/assert/throws helpers so pass/fail counts are shared.
import fs from 'fs';
import { compile, explain } from '../src/compile.js';
import { MATERIAL_MODELS, TEXTURES, MATERIAL_SHADERS, SHADERS } from '../src/parse.js';
import { materialPresetShaders, injectVertex, injectFragment, MATERIAL_PRESETS } from '../src/glsl-materials.js';
import { MATERIAL_EXAMPLES } from '../src/examples-materials.js';
import { EXAMPLES } from '../src/examples.js';

export default function materialsTests({ ok, assert, throws }) {
  // --- every model and texture compiles and lands in the plan
  for (const m of Object.keys(MATERIAL_MODELS))
    ok(`model [:${m}:]`, () => { const p = compile(`/\\k[[:${m}:]]{3}/`); assert(p.draws.length === 1 && p.draws[0].mat.model === m && !p.draws[0].atlas); });
  for (const t of TEXTURES)
    ok(`texture [:${t}:]`, () => { const d = compile(`/\\b[[:${t}:]]{4}/`).draws[0]; assert(d.atlas.join() === t && d.tex.length === 16); });
  for (const s of MATERIAL_SHADERS) {
    ok(`shader &${s} registered`, () => assert(SHADERS.includes(s) && MATERIAL_PRESETS[s]));
    ok(`shader &${s} compiles`, () => assert(compile(`/\\s[&${s}](?=spin)/`).draws[0].mat.shader === s));
  }

  // --- semantics
  ok('textures in one class share one atlas draw', () => {
    const p = compile(String.raw`/\b[[:wood:][:marble:][:bricks:]]{300}/`);
    assert(p.stats.draws === 1 && p.draws[0].atlas.join() === 'bricks,marble,wood', p.draws[0].atlas);
    const tiles = new Set(); for (let i = 0; i < 300; i++) tiles.add(p.draws[0].tex[i * 4]);
    assert(tiles.size === 3, 'every tile used');
  });
  ok('textured terms merge across the program (atlas union)', () => {
    const p = compile(String.raw`/\b[[:wood:]]{5}\b[[:checker:]]{5}/ /\b[[:^checker:]]{5}/`);
    assert(p.stats.draws === 1 && p.draws[0].atlas.join() === 'checker,checker^,wood' && p.draws[0].count === 15);
  });
  ok('textured and untextured do not merge', () => assert(compile(String.raw`/\b[[:wood:]]\b[red]/`).stats.draws === 2));
  ok('different models do not merge', () => assert(compile(String.raw`/\b[[:toon:]]\b[[:phong:]]/`).stats.draws === 2));
  ok('model + texture together', () => { const d = compile(String.raw`/\k[[:toon:] [:marble:]]/`).draws[0]; assert(d.mat.model === 'toon' && d.atlas[0] === 'marble'); });
  ok('repeat {u,v}', () => { const d = compile(String.raw`/\b[[:checker:]{4,2}]/`).draws[0]; assert(d.tex[1] === 4 && d.tex[2] === 2); });
  ok('repeat {u} = {u,u}', () => { const d = compile(String.raw`/\b[[:checker:]{3}]/`).draws[0]; assert(d.tex[1] === 3 && d.tex[2] === 3); });
  ok('textured defaults to white', () => { const d = compile(String.raw`/\b[[:wood:]]/`).draws[0]; assert(d.colors[0] === 1 && d.colors[1] === 1 && d.colors[2] === 1); });
  ok('textured + color tints', () => { const d = compile(String.raw`/\b[red [:wood:]]/`).draws[0]; assert(d.colors[0] > 0.9 && d.colors[1] < 0.5); });
  ok('inner class wins for textures', () => {
    const p = compile(String.raw`/(\b[[:wood:]]\s)[[:marble:]]/`);
    const box = p.draws.find(d => d.geom === 'box'), sph = p.draws.find(d => d.geom === 'sphere');
    assert(p.stats.draws === 2 && box.atlas.join() === 'wood' && sph.atlas.join() === 'marble');
  });
  ok('[^…] still inverts with a texture', () => { const d = compile(String.raw`/\b[^[:wood:] white]/`).draws[0]; assert(d.colors[0] === 0); });
  ok('flags combine with models', () => { const d = compile(String.raw`/\b[[:physical:] * ! ~]/`).draws[0]; assert(d.mat.model === 'physical' && d.mat.glow && d.mat.metal && d.mat.wire); });
  ok('texture pick is deterministic', () => { const s = String.raw`/\b[[:wood:][:dots:]]{50}/`; assert(compile(s).draws[0].tex.join() === compile(s).draws[0].tex.join()); });
  ok('explain shows model + atlas', () => { const e = explain(compile(String.raw`/\b[[:toon:][:wood:]]/`)); assert(e.includes('[:toon:]') && e.includes('tex:wood'), e); });
  ok('slash after a posix class still parses', () => assert(compile('/\\b[[:wood:]]/ /\\s[[:clay:]]/').stats.draws === 2));

  // --- lint
  ok('warn: transmission crowd', () => assert(compile(String.raw`/\a[[:diamond:]]{6000}/`).warnings.some(w => /transmissive/.test(w))));
  ok('warn: texture on sprites', () => assert(compile(String.raw`/\.[[:wood:]]{10}/`).warnings.some(w => /ignored/.test(w))));

  // --- errors (caret + suggestion)
  ok('err unknown posix', throws(String.raw`/\b[[:tooon:]]/`, /Did you mean \[:toon:\]/));
  ok('err real posix', throws(String.raw`/\b[[:alpha:]]/`, /real POSIX class/));
  ok('err unterminated posix', throws(String.raw`/\b[[:checker]/`, /Unterminated POSIX/));
  ok('err nested bracket', throws(String.raw`/\b[red [x]]/`, /Nested '\['/));
  ok('err two models', throws(String.raw`/\b[[:toon:][:phong:]]/`, /only have one material model/));
  ok('err model + shader', throws(String.raw`/\b[[:toon:] &plasma]/`, /Pick one/));
  ok('err negated model', throws(String.raw`/\b[[:^toon:]]/`, /cannot be negated/));
  ok('err repeat on model', throws(String.raw`/\b[[:toon:]{3}]/`, /only applies to textures/));
  ok('err repeat zero', throws(String.raw`/\b[[:wood:]{0}]/`, /must be > 0/));

  // --- GLSL assembly (string-level; the browser compiles it)
  for (const name of [...Object.keys(MATERIAL_PRESETS), 'plasma']) ok(`glsl preset ${name}`, () => {
    const a = materialPresetShaders(name, [{ name: 'spin', speed: 1 }], false), b = materialPresetShaders(name, [], true);
    assert(a.vertexShader.includes('rtMotion(p, n)') && !a.fragmentShader.includes('rtAtlas('));
    assert(b.vertexShader.includes('vRtTex = rtTex') && b.fragmentShader.includes('rtAtlas(rtMap, vUv)'));
  });
  ok('glsl vertex surgery is chunk-agnostic', () => {
    const v = injectVertex('#include <beginnormal_vertex>\nvoid main() {\n#include <beginnormal_vertex>\n#include <begin_vertex>\n}', [{ name: 'bob', speed: 1 }], true);
    assert(v.indexOf('rtMotion(rtP, rtN)') < v.indexOf('#define instanceMatrix rtIM') && v.includes('transformed = rtP') && v.includes('attribute vec4 rtTex'));
  });
  ok('glsl fragment surgery routes maps through the atlas', () => {
    const chunks = { map_fragment: 'x = texture2D( map, vMapUv );', normal_fragment_maps: 'y = texture2D( normalMap, vNormalMapUv );', roughnessmap_fragment: 'z;' };
    const f = injectFragment('void main() {\n#include <map_fragment>\n#include <normal_fragment_maps>\n#include <emissivemap_fragment>\n}', chunks, { textured: true, glow: true });
    assert(f.includes('rtAtlas( map, vMapUv )') && f.includes('rtAtlas( normalMap, vNormalMapUv )') && f.includes('totalEmissiveRadiance +='));
    assert(f.indexOf('vec4 rtAtlas') < f.indexOf('void main'));
  });

  // --- invariants
  ok('compiler half stays three-free', () => {
    for (const f of ['../src/compile-materials.js', '../src/glsl-materials.js']) assert(!/from ['"]three/.test(fs.readFileSync(new URL(f, import.meta.url), 'utf8')), f);
  });
  ok('material examples are wired into EXAMPLES', () => assert(MATERIAL_EXAMPLES.length >= 6 && MATERIAL_EXAMPLES.every(e => EXAMPLES.includes(e))));
  for (const ex of MATERIAL_EXAMPLES) ok(`materials example ${ex.name}`, () => assert(compile(ex.src).stats.instances > 0));

  // --- untagged ``` blocks in docs/MATERIALS_AND_SHADERS.md that start with '/' must compile
  let text = ''; try { text = fs.readFileSync(new URL('../docs/MATERIALS_AND_SHADERS.md', import.meta.url), 'utf8'); } catch { }
  const blocks = []; let cur = null;
  for (const line of text.split('\n')) {
    const fence = /^\s*```(\w*)\s*$/.exec(line);
    if (fence && cur === null) cur = { lang: fence[1], lines: [] };
    else if (fence) { if (!cur.lang) blocks.push(cur.lines.join('\n').trim()); cur = null; }
    else if (cur) cur.lines.push(line.replace(/^ {2}/, ''));
  }
  blocks.filter(b => b.startsWith('/')).forEach((b, i) => ok(`docs/MATERIALS_AND_SHADERS.md block ${i + 1}`, () => compile(b)));
  ok('materials doc exists and has blocks', () => assert(blocks.filter(b => b.startsWith('/')).length >= 5));
}
