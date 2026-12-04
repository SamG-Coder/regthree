// Tests for lights, shadows, cameras and environments (\p{…}, \P{…}, (?c-r-t:…), flags a e f l).
// Imported at the end of test/run.mjs; uses the same ok/assert/throws helpers.
import { compile, explain } from '../src/compile.js';
import { parse, LIGHT_KINDS, STAGE } from '../src/parse.js';
import { LIGHT_EXAMPLES } from '../src/examples-lights.js';
import { MAX_LIGHTS } from '../src/compile-lights.js';
import fs from 'fs';

export function lightTests(ok, assert, throws) {
  const st = src => compile(src).stage;
  // --- bare \p and \P still mean plane / wire plane
  ok('lights: bare \\p is still a plane', () => { const p = compile(String.raw`/\p\P/`); assert(p.draws.length === 2 && p.draws.every(d => d.geom === 'plane')); });
  ok('lights: \\p{ opens a property, not a plane', () => assert(compile(String.raw`/\p{Point}\b/`).stats.instances === 1));

  // --- light atoms
  for (const k of LIGHT_KINDS) ok(`lights: \\p{${k}}`, () => { const s = st(`/\\b\\p{${k}}/`); assert(s.lights.length === 1 && s.lights[0].kind === k, JSON.stringify(s.lights)); });
  ok('lights: loose matching (case, _ - space)', () => { assert(st(String.raw`/\b\p{rect_area}\p{Point Light}\p{SPOT-light}/`).lights.map(l => l.kind).join() === 'area,point,spot'); });
  ok('lights: \\P{…} is an anti-light', () => { const l = st(String.raw`/\b\P{Point}/`).lights[0]; assert(l.neg === true); });
  ok('lights: quantified + layout', () => { const s = st(String.raw`/(?<ring>\p{Spot}{6,3})\b/`); assert(s.lights.length === 6); assert(new Set(s.lights.map(l => l.pos[0].toFixed(2))).size > 2, 'lights should be spread by the ring'); });
  ok('lights: class color + scale = intensity', () => { const l = st(String.raw`/\b\p{Point}[red 3]/`).lights[0]; assert(l.color[0] > 0.9 && l.color[2] < 0.3 && Math.abs(l.scale - 3) < 1e-9); });
  ok('lights: offset places the light', () => assert(st(String.raw`/\b\p{Point}[@0,7,0]/`).lights[0].pos[1] === 7));
  ok('lights: zero-width (do not widen the sequence)', () => { const a = compile(String.raw`/\b\b/`).bounds.radius, b = compile(String.raw`/\b\p{Point}\p{Spot}\b/`).bounds.radius; assert(a === b); });
  ok('lights: motions are kept (CPU twins)', () => assert(st(String.raw`/\b\p{Point}(?=orbit:2)/`).lights[0].motions[0].speed === 2));
  ok('lights: never become instances', () => { const p = compile(String.raw`/\b(?<ring>\p{Point}{4})/`); assert(p.stats.instances === 1 && p.draws.length === 1); });
  ok('lights: cap at 8, rest become glowing particles', () => {
    const p = compile(String.raw`/\b(?<ring>\p{Point}{20})/`);
    assert(p.stage.lights.length === MAX_LIGHTS);
    assert(p.draws.find(d => d.geom === 'dot').count === 12);
    assert(p.warnings.some(w => /only 8 are real/.test(w)));
  });
  ok('lights: only 4 cast shadows', () => { const s = st(String.raw`/\b(?<ring>\p{Spot}{6})/`); assert(s.lights.filter(l => l.cast).length === 4); });
  ok('lights: area/hemi/ambient never cast', () => assert(st(String.raw`/\b\p{Area}\p{Hemi}\p{Ambient}\p{Shadow}/`).lights.every(l => !l.cast)));
  ok('lights: light-only program compiles', () => assert(compile(String.raw`/\p{Point}/`).stats.instances === 0));

  // --- shadows
  ok('shadows: off by default', () => assert(st(String.raw`/\b/`).shadow === null));
  ok('shadows: on with a casting light', () => assert(st(String.raw`/\b\p{Spot}/`).shadow === 'soft'));
  ok('shadows: not with only an ambient light', () => assert(st(String.raw`/\b\p{Ambient}/`).shadow === null));
  ok('shadows: \\p{Shadow=VSM}', () => { const s = st(String.raw`/\b\p{Shadow=VSM}/`); assert(s.shadow === 'vsm' && s.explicitShadow); });
  ok('shadows: \\P{Shadow} turns them off', () => { const s = st(String.raw`/\b\p{Spot}\P{Shadow}/`); assert(s.shadow === null && !s.lights[0].cast); });

  // --- inline modifiers
  ok('mods: (?-c:…) stops casting, own draw', () => { const p = compile(String.raw`/(?-c:\b{3})\b{3}\p{Shadow}/`); assert(p.draws.length === 2 && p.draws.some(d => d.shadow.cast === false)); });
  ok('mods: (?-r) applies to the rest of the group', () => { const p = compile(String.raw`/(\b(?-r)\s)\c/`); const g = Object.fromEntries(p.draws.map(d => [d.geom, d.shadow.receive])); assert(g.box && !g.sphere && g.cylinder, JSON.stringify(g)); });
  ok('mods: inner wins', () => { const p = compile(String.raw`/(?-c:\b(?c:\s))/`); const g = Object.fromEntries(p.draws.map(d => [d.geom, d.shadow.cast])); assert(!g.box && g.sphere); });
  ok('mods: (?^) resets', () => { const p = compile(String.raw`/(?-c:\b(?^:\s))/`); assert(p.draws.find(d => d.geom === 'sphere').shadow.cast); });
  ok('mods: (?t:…) is the camera target', () => { const p = compile(String.raw`/(?<grid>\b{400}) (?t:\m)/`); const s = p.stage; assert(s.target && s.target.radius < 1 && s.target.center[0] > p.bounds.center[0] + 5, JSON.stringify(s.target)); });
  ok('mods: (?-c:\\p{Spot}) light does not cast', () => assert(!st(String.raw`/\b(?-c:\p{Spot})/`).lights[0].cast));
  ok('mods: (?x) scoped extended mode', () => { const a = compile('/(?x: \\b   \\b ) \\b/'); assert(a.stats.instances === 3); });
  ok('mods: no mods = no key change', () => assert(!compile(String.raw`/\b/`).draws[0].key.includes('nocast')));

  // --- stage settings
  const cases = [
    [String.raw`\p{Camera=Ortho}`, s => s.camera === 'ortho'], [String.raw`\p{Camera=iso}`, s => s.camera === 'iso'],
    [String.raw`\p{Fov=20}`, s => s.fov === 20], [String.raw`\p{Zoom=2}`, s => s.zoom === 2],
    [String.raw`\p{Controls=Fly}`, s => s.controls === 'fly'], [String.raw`\p{View=Quad}`, s => s.view === 'quad'],
    [String.raw`\p{Env=Neon}`, s => s.env.preset === 'neon'], [String.raw`\p{Env}`, s => s.env.preset === 'room'], [String.raw`\P{Env}`, s => s.env.preset === null],
    [String.raw`\p{Blur=0.5}`, s => s.blur === 0.5], [String.raw`\p{Sky}`, s => s.sky === 'clear'], [String.raw`\P{Sky}`, s => s.sky === false],
    [String.raw`\p{Time=7.5}`, s => s.time === 7.5], [String.raw`\p{Time=Cycle}`, s => s.cycle], [String.raw`\p{Time=Dusk}`, s => s.time > 18],
    [String.raw`\p{Fog=Linear}[pink]`, s => s.fog.type === 'linear' && s.fog.color[0] === 1], [String.raw`\P{Fog}`, s => s.fog.type === null],
    [String.raw`\p{Exposure=1.5}`, s => s.exposure === 1.5], [String.raw`\p{Tone=AgX}`, s => s.tone === 'agx'],
    [String.raw`\p{Mirror}`, s => s.mirror], [String.raw`\p{Water}`, s => s.water], [String.raw`\p{Reflect}`, s => s.reflect],
    [String.raw`\p{Shadows=pcf}`, s => s.shadow === 'pcf'], [String.raw`\p{Cam=Top}`, s => s.camera === 'top'],
  ];
  for (const [tok, check] of cases) ok(`stage: ${tok}`, () => assert(check(st(`/\\b${tok}/`)), JSON.stringify(st(`/\\b${tok}/`))));
  ok('stage: every light and STAGE key is documented in SPEC', () => {
    const spec = fs.readFileSync(new URL('../docs/SPEC.md', import.meta.url), 'utf8').toLowerCase();
    for (const k of [...LIGHT_KINDS, ...Object.keys(STAGE)]) assert(spec.includes(`\\p{${k}`), `docs/SPEC.md lacks \\p{${k}…}`);
  });
  ok('stage: flag f = fly controls', () => assert(st(String.raw`/\b/f`).controls === 'fly'));
  ok('stage: last setting wins', () => assert(st(String.raw`/\b\p{Camera=Ortho}\p{Camera=Top}/`).camera === 'top'));
  ok('stage: flags a e f l are valid', () => assert(Object.keys(compile(String.raw`/\b/aefl`).flags).join('') === 'aefl'));
  ok('stage: explain mentions lights and stage', () => { const e = explain(compile(String.raw`/\b\p{Spot}[red]\p{Camera=Iso}/`)); assert(/lights/.test(e) && /camera iso/.test(e) && /spot/.test(e)); });
  ok('stage: settings are zero-width', () => assert(compile(String.raw`/\b\p{Mirror}\p{Sky}\b/`).bounds.radius === compile(String.raw`/\b\b/`).bounds.radius));
  ok('stage: plan is plain data (JSON round trip)', () => { const s = st(String.raw`/\b(?<ring>\p{Disco}{3})(?=orbit)\p{Fog=Soup}[green]/`); assert(JSON.stringify(JSON.parse(JSON.stringify(s))) === JSON.stringify(s)); });
  ok('stage: lint fisheye + post FX', () => assert(compile(String.raw`/\b\p{Camera=Fisheye}/v`).warnings.some(w => /bypasses post-FX/.test(w))));

  // --- errors (caret-pointed, with suggestions)
  ok('err: unknown property suggests', throws(String.raw`/\b\p{Spto}/`, /Did you mean '\\p\{Spot\}'/));
  ok('err: unknown value suggests', throws(String.raw`/\b\p{Camera=orthoo}/`, /Did you mean 'ortho'/));
  ok('err: unterminated property', throws(String.raw`/\b\p{Spot/`, /Unterminated property/));
  ok('err: empty property', throws(String.raw`/\b\p{}/`, /Empty property/));
  ok('err: value out of range', throws(String.raw`/\b\p{Fov=500}/`, /out of range/));
  ok('err: needs a value', throws(String.raw`/\b\p{Camera}/`, /needs a value/));
  ok('err: takes no value', throws(String.raw`/\b\p{Mirror=yes}/`, /takes no value/));
  ok('err: light with value', throws(String.raw`/\b\p{Spot=red}/`, /takes no value/));
  ok('err: negating a value', throws(String.raw`/\b\P{Shadow=VSM}/`, /cannot take a value/));
  ok('err: negating a non-negatable', throws(String.raw`/\b\P{Camera}/`, /means nothing/));
  ok('err: quantified setting', throws(String.raw`/\b\p{Mirror}{3}/`, /Nothing to repeat: \\p\{mirror\}/));
  ok('err: motion on a setting', throws(String.raw`/\b\p{Sky}(?=spin)/`, /Nothing to animate/));
  ok('err: unknown modifier', throws(String.raw`/(?q:\b)/`, /Unknown inline modifier 'q'/));
  ok('err: unterminated modifier group', throws(String.raw`/(?c:\b/`, /Unterminated/));
  ok('err: caret points at the property', () => { try { compile(String.raw`/\b\p{Nope}/`); } catch (e) { assert(e.col === 4, 'col ' + e.col); return; } throw new Error('no error'); });

  // --- docs/LIGHTS_AND_CAMERAS.md code blocks are tests too (same rule as test/run.mjs: untagged + starts with '/')
  {
    const text = fs.readFileSync(new URL('../docs/LIGHTS_AND_CAMERAS.md', import.meta.url), 'utf8');
    const blocks = []; let cur = null;
    for (const line of text.split('\n')) {
      const fence = /^\s*```(\w*)\s*$/.exec(line);
      if (fence && cur === null) cur = { lang: fence[1], lines: [] };
      else if (fence) { if (!cur.lang) blocks.push(cur.lines.join('\n').trim()); cur = null; }
      else if (cur) cur.lines.push(line);
    }
    const code = blocks.filter(b => b.startsWith('/'));
    ok('docs/LIGHTS_AND_CAMERAS.md has code blocks', () => assert(code.length >= 6));
    code.forEach((b, i) => ok(`docs/LIGHTS_AND_CAMERAS.md block ${i + 1}`, () => compile(b)));
  }

  // --- examples
  ok('lights: at least 6 light examples', () => assert(LIGHT_EXAMPLES.length >= 6));
  for (const ex of LIGHT_EXAMPLES) ok(`light example ${ex.name} has stage features`, () => {
    const p = compile(ex.src);
    const s = p.stage;
    assert(s.lights.length || s.camera !== 'perspective' || s.view !== 'single' || s.env || s.sky !== null || s.mirror || s.water || s.time !== null || s.cycle, ex.name);
  });
  ok('lights: AST has light/stage nodes', () => { const t = parse(String.raw`/\p{Spot}\p{Mirror}/`).literals[0].pattern.terms; assert(t[0].atom.type === 'light' && t[1].atom.type === 'stage'); });
  ok('lights: STAGE table non-empty', () => assert(Object.keys(STAGE).length >= 15));
}
