// Minimal test runner: node test/run.mjs
import { parse } from '../src/parse.js';
import { compile, explain } from '../src/compile.js';
import { EXAMPLES } from '../src/examples.js';

let pass = 0, fail = 0;
const ok = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log(`FAIL ${name}\n  ${e.message.split('\n').join('\n  ')}`); } };
const assert = (c, m = 'assertion failed') => { if (!c) throw new Error(m); };
const throws = (src, re) => () => {
  try { compile(src); } catch (e) { assert(re.test(e.message), `wrong error for ${src}: ${e.message}`); return; }
  throw new Error(`expected error for ${src}`);
};

// --- valid programs
ok('single box', () => { const p = compile(String.raw`/\b/`); assert(p.stats.instances === 1 && p.draws[0].geom === 'box'); });
ok('quantifier', () => assert(compile(String.raw`/\s{100}/`).stats.instances === 100));
ok('star = 512', () => assert(compile(String.raw`/\b*/`).stats.instances === 512));
ok('plus = 64', () => assert(compile(String.raw`/\b+/`).stats.instances === 64));
ok('one draw per key', () => { const p = compile(String.raw`/\b{10}\b{10}\b{10}/`); assert(p.stats.draws === 1 && p.stats.instances === 30); });
ok('group repeat multiplies', () => assert(compile(String.raw`/(\b\s){5}/`).stats.instances === 10));
ok('nested layouts', () => assert(compile(String.raw`/(?<ring>(?<tower>\b{4}){12})/`).stats.instances === 48));
ok('backref', () => assert(compile(String.raw`/(\b{3})\1\1/`).stats.instances === 9));
ok('alternation picks per copy', () => { const p = compile(String.raw`/(\b|\s){200}/`); assert(p.stats.draws === 2 && p.stats.instances === 200); });
ok('dot = any shape', () => assert(compile(String.raw`/.{300}/`).stats.draws >= 8));
ok('gradient colors', () => { const p = compile(String.raw`/\b[#f00-#00f]{10}/`); const c = p.draws[0].colors; assert(c[0] > 0.9 && c[29] > 0.9 && c[2] < 0.1); });
ok('inner class wins', () => { const p = compile(String.raw`/(\b[red]\s)[blue]/`); const box = p.draws.find(d => d.geom === 'box'); assert(box.colors[0] > 0.9); });
ok('motions + lazy', () => { const p = compile(String.raw`/\b{4}?(?=spin:2)/`); assert(p.draws[0].motions[0].speed === 0.5); });
ok('possessive', () => { const p = compile(String.raw`/\b{4}+(?=bob)/`); assert(p.draws[0].motions[0].speed === 4); });
ok('negative lookahead', () => { const p = compile(String.raw`/(\b(?!spin)\s)(?=spin)/`); assert(p.stats.draws === 2 && p.draws.find(d => d.geom === 'box').motions.length === 0); });
ok('orbit is a GPU motion', () => { const p = compile(String.raw`/\b(?=orbit:2)/`); assert(p.draws[0].motions[0].name === 'orbit'); });
ok('macro motions expand', () => { const p = compile(String.raw`/\b(?=dance:2)/`); assert(p.draws[0].motions.map(m => m.name).join() === 'squash,bounce,spin' && p.draws[0].motions[0].speed === 2); });
ok('text \\Q..\\E', () => { const p = compile(String.raw`/\QHI\E/`); assert(p.stats.instances === 17 + 11, 'voxels ' + p.stats.instances); });
ok('text with slash and brackets', () => assert(compile(String.raw`/\Q[1/2]\E[red]/`).stats.instances > 0));
ok('emoji', () => { const p = compile(String.raw`/\u{1F438}{50}/`); assert(p.draws[0].geom === 'emoji:1f438' && p.stats.instances === 50); });
ok('particles', () => assert(compile(String.raw`/\.{10000}/`).draws[0].geom === 'dot'));
ok('recursion', () => { const p = compile(String.raw`/(?<ring>(\s(?R)){4})/`); assert(p.stats.instances > 4 && p.stats.instances < 2000, String(p.stats.instances)); });
ok('offset', () => { const p = compile(String.raw`/\b[@0,5,0]/`); assert(p.draws[0].matrices[13] === 5); });
ok('new shapes', () => assert(compile(String.raw`/\h\z\g\e\r\x\m/`).stats.draws === 7));
for (const L of ['wall', 'dome', 'heart', 'pyramid', 'knot', 'snake', 'lissajous', 'sierpinski', 'tree', 'rose', 'tornado'])
  ok(`layout ${L}`, () => { const p = compile(`/(?<${L}>\\s{120})/`); assert(p.stats.instances === 120 && p.bounds.radius > 2); });
ok('err emoji', throws(String.raw`/\u{zz}/`, /Expected \\u\{HEX\}/));
ok('err quantify recursion', throws(String.raw`/(?R){3}/`, /recursion/));
ok('err bad offset', throws(String.raw`/\b[@1,2]/`, /Offset/));
ok('rigs', () => {
  assert(compile(String.raw`/^\b/`).rig === 'day'); assert(compile(String.raw`/\b$/`).rig === 'dusk');
  assert(compile(String.raw`/^\b$/`).rig === 'night'); assert(compile(String.raw`/\b/`).rig === 'studio');
});
ok('x flag ignores whitespace', () => assert(compile('/ \\b  \\s   # comment\n \\t /x').stats.instances === 3));
ok('space without x is a gap', () => { const a = compile(String.raw`/\b\b/`).bounds.radius, b = compile(String.raw`/\b   \b/`).bounds.radius; assert(b > a); });
ok('backdrops', () => { const p = compile(String.raw`/\w\n\b/`); assert(p.draws.find(d => d.geom === 'water').mat.shader === 'ocean'); });
ok('deterministic', () => { const s = String.raw`/(?<scatter>.{50})/`; assert(compile(s).draws[0].matrices[12] === compile(s).draws[0].matrices[12]); });
ok('LOD', () => assert(compile(String.raw`/\s{5000}/`).draws[0].detail === 'lo'));
ok('multi literal', () => assert(compile(String.raw`/\b/ /\s/g`).stats.instances === 2));
ok('comments', () => assert(compile('# hello\n/\\b(?#a box)/').stats.instances === 1));

// --- errors (the error messages are part of the AI feedback loop, so they are tested)
ok('err literal', throws(String.raw`/b/`, /Did you mean \\b/));
ok('err nothing to repeat', throws(String.raw`/*/`, /Nothing to repeat/));
ok('err bad escape', throws(String.raw`/\q/`, /Invalid escape/));
ok('err layout typo', throws(String.raw`/(?<rign>\b{3})/`, /Did you mean 'ring'/));
ok('err motion typo', throws(String.raw`/\b(?=spn)/`, /Did you mean 'spin'/));
ok('err shader typo', throws(String.raw`/\b[&plsma]/`, /Did you mean '&plasma'/));
ok('err color', throws(String.raw`/\b[redd]/`, /Did you mean 'red'/));
ok('err mix palette gradient', throws(String.raw`/\b[red blue-green]/`, /Cannot mix/));
ok('err unmatched paren', throws(String.raw`/\b)/`, /Unmatched/));
ok('err unterminated', throws(String.raw`/\b`, /Unterminated/));
ok('err flag', throws(String.raw`/\b/Q`, /Invalid flag/)); // every lowercase letter is a flag now
ok('err dup flag', throws(String.raw`/\b/gg`, /Duplicate flag/));
ok('err lookbehind', throws(String.raw`/\b(?<=spin)/`, /Lookbehind/));
ok('err backref', throws(String.raw`/\1(\b)/`, /Backreference/));
ok('err recursive backref', throws(String.raw`/(\b\1)/`, /Backreference/));
ok('err budget', throws(String.raw`/(\b{1000}){1000}/`, /Catastrophic backtracking/));
ok('err quantify anchor', throws(String.raw`/^{3}/`, /Nothing to repeat/));
ok('err bare class', throws(String.raw`/[red]/`, /Nothing to paint/));

// --- every act of the demo (demo.html) must compile, within budget, in whole bars
{ const { ACTS } = await import('../src/demo-acts.js');
  for (const a of ACTS) ok(`demo act ${a.id}`, () => { const p = compile(a.src); assert(p.stats.instances > 0 && Number.isInteger(a.bars) && a.bars > 0); }); }

// --- every shipped example must compile
for (const ex of EXAMPLES) ok(`example ${ex.name}`, () => { const p = compile(ex.src); assert(p.stats.instances > 0); });

// --- every untagged ``` block in the docs that starts with '/' must compile (```text marks deliberate mistakes)
import fs from 'fs';
for (const file of ['README.md', 'docs/SPEC.md', 'docs/LLM_TRAINING_MANUAL.md', 'docs/PERFORMANCE.md', 'docs/SHADERS.md', 'AGENTS.md']) {
  let text; try { text = fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8'); } catch { continue; }
  const blocks = []; let cur = null;
  for (const line of text.split('\n')) {
    const fence = /^\s*```(\w*)\s*$/.exec(line);
    if (fence && cur === null) cur = { lang: fence[1], lines: [] };
    else if (fence) { if (!cur.lang) blocks.push(cur.lines.join('\n').trim()); cur = null; }
    else if (cur) cur.lines.push(line.replace(/^ {2}/, ''));
  }
  for (let i = blocks.length - 1; i >= 0; i--) if (!blocks[i].startsWith('/')) blocks.splice(i, 1);
  blocks.forEach((b, i) => ok(`${file} block ${i + 1}`, () => compile(b)));
}

(await import('./geometry.mjs')).default(ok, assert, throws); // --- geometry additions: test/geometry.mjs
await (await import('./materials.mjs')).default({ ok, assert, throws }); // materials additions
lightTests(ok, assert, throws); // lights/cameras (test/lights.mjs)
(await import('./fx.mjs')).default(ok, assert, throws); // --- fx/compute additions ---

console.log(`\n${pass} passed, ${fail} failed`);
if (process.argv.includes('--explain')) for (const ex of EXAMPLES) console.log(`\n== ${ex.name}\n${ex.src}\n${explain(compile(ex.src))}`);
process.exit(fail ? 1 : 0);
import { lightTests } from './lights.mjs'; // hoisted: lights, shadows, cameras, environment
