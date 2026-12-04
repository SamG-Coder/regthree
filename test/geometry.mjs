// Tests for named geometries (\N{…}), extra layouts + _mods, curves through copies, and conditionals.
// Called from the end of test/run.mjs with its tiny harness: (ok, assert, throws).
import fs from 'fs';
import { parse, LAYOUTS } from '../src/parse.js';
import { compile } from '../src/compile.js';
import { NAMED_GEOMETRIES, EXTRA_LAYOUTS } from '../src/geometry-table.js';
import { GEOMETRY_EXAMPLES } from '../src/examples-geometry.js';

export default function geometryTests(ok, assert, throws) {
  const R = String.raw;
  const draw = (p, g) => p.draws.find(d => d.geom === g);

  // ---- named geometries
  for (const name of Object.keys(NAMED_GEOMETRIES))
    ok(`\\N{${name}}`, () => { const p = compile(`/\\N{${name}}{3}/`); assert(p.draws[0].geom === name && p.stats.instances === 3 && p.stats.triangles > 0); });
  ok('\\N{lathe} defaults to vase', () => assert(compile(R`/\N{lathe}/`).draws[0].geom === 'lathe:vase'));
  ok('\\N{tube} / \\N{edges} defaults', () => { const p = compile(R`/\N{tube}\N{edges}/`); assert(draw(p, 'tube:trefoil') && draw(p, 'edges:box')); });
  ok('\\N{…} is case-insensitive', () => assert(compile(R`/\N{Klein}/`).draws[0].geom === 'klein'));
  ok('\\N{…} takes classes, quantifiers, motions', () => { const p = compile(R`/(?<ring>\N{d20}[red* 2]{20})(?=tumble)/`); assert(p.draws[0].mat.glow && p.draws[0].motions[0].name === 'tumble'); });
  ok('LOD for named geometries', () => assert(compile(R`/\N{klein}{4000}/`).draws[0].detail === 'lo'));
  ok('bare \\N is still wire terrain, \\n terrain', () => {
    const a = compile(R`/\N\b/`), b = compile(R`/\n\b/`);
    assert(draw(a, 'terrain').mat.wire && !draw(b, 'terrain').mat.wire);
  });
  ok('uppercase shape escapes untouched (\\z \\Z \\K \\G \\A)', () => {
    const p = compile(R`/\z\Z\K\G\A/`);
    assert(draw(p, 'star') && p.draws.filter(d => d.mat.wire).map(d => d.geom).sort().join() === 'gear,knot,octa,star');
  });
  ok('err unknown named geometry', throws(R`/\N{klien}/`, /Did you mean \\N\{klein\}/));
  ok('err unknown variant', throws(R`/\N{lathe:vace}/`, /Did you mean \\N\{lathe:vase\}/));
  ok('err unterminated \\N{', throws(R`/\N{klein/`, /Unterminated \\N\{/));

  // ---- extra layouts
  for (const L of Object.keys(EXTRA_LAYOUTS)) ok(`layout ${L}`, () => {
    const p = compile(`/(?<${L}>\\s{120})/`);
    const m = p.draws[0].matrices;
    assert(p.stats.instances > 0 && p.stats.instances <= 120, `${L}: ${p.stats.instances}`);
    assert(m.every(Number.isFinite), `${L}: non-finite matrix`);
    assert(p.bounds.radius >= 2, `${L}: radius ${p.bounds.radius}`);
  });
  for (const L of Object.keys(EXTRA_LAYOUTS)) ok(`layout ${L} deterministic + big`, () => {
    const s = `/(?<${L}>\\b{3000})/`, a = compile(s).draws[0].matrices, b = compile(s).draws[0].matrices;
    assert(a.length === b.length && a.every((v, i) => v === b[i]));
  });
  ok('magic counts', () => {
    assert(compile(R`/(?<menger>\b{8000})/`).stats.instances === 8000);
    assert(compile(R`/(?<menger>\b{400})/`).stats.instances === 400);
    assert(compile(R`/(?<hexgrid>\b{37})/`).stats.instances === 37);
    assert(compile(R`/(?<hilbert>\b{512})/`).stats.instances === 512);
  });
  ok('hexgrid neighbours are equidistant', () => {
    const m = compile(R`/(?<hexgrid>\b{7})/`).draws[0].matrices;
    const d = i => Math.hypot(m[i * 16 + 12] - m[12], m[i * 16 + 14] - m[14]);
    for (let i = 2; i < 7; i++) assert(Math.abs(d(i) - d(1)) < 1e-6);
  });
  ok('poisson: nothing overlaps', () => {
    const m = compile(R`/(?<poisson>\b{200})/`).draws[0].matrices, n = m.length / 16;
    let min = Infinity;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) min = Math.min(min, Math.hypot(m[i * 16 + 12] - m[j * 16 + 12], m[i * 16 + 14] - m[j * 16 + 14]));
    assert(min >= 1.6 - 1e-6, 'min spacing ' + min);
  });
  ok('city uses non-uniform scale', () => {
    const m = compile(R`/(?<city>\b{100})/`).draws[0].matrices;
    let tall = 0; for (let i = 0; i < 100; i++) if (m[i * 16 + 5] > m[i * 16] * 1.5) tall++;
    assert(tall > 5, 'tall buildings ' + tall);
  });
  ok('extra layouts are in LAYOUTS (roll/vocab/errors see them)', () => { assert(LAYOUTS.includes('lorenz') && LAYOUTS.includes('menger')); });

  // ---- layout modifiers
  ok('_jitter keeps the count', () => assert(compile(R`/(?<grid_jitter>\b{50})/`).stats.instances === 50));
  ok('_sym6 = six rotated sectors', () => {
    const m = compile(R`/(?<line_sym6>\b{60})/`).draws[0].matrices;
    const r = i => Math.hypot(m[i * 16 + 12], m[i * 16 + 14]);
    assert(m.length / 16 === 60 && Math.abs(r(0) - r(10)) < 1e-6 && Math.abs(r(0) - r(50)) < 1e-6);
  });
  ok('_mirror is symmetric across x = 0', () => {
    const m = compile(R`/(?<scatter_mirror>\b{40})/`).draws[0].matrices;
    let sx = 0; for (let i = 0; i < 40; i++) sx += m[i * 16 + 12];
    assert(Math.abs(sx) < 1e-6, 'sum x ' + sx);
    assert(Math.abs(m[12] + m[39 * 16 + 12]) < 1e-9 && Math.abs(m[13] - m[39 * 16 + 13]) < 1e-9, 'first/last are twins');
  });
  ok('_grow scales up', () => { const m = compile(R`/(?<line_grow>\b{10})/`).draws[0].matrices; assert(m[9 * 16] > m[0] * 3); });
  ok('_flat flattens', () => { const m = compile(R`/(?<helix_flat>\b{20})/`).draws[0].matrices; for (let i = 0; i < 20; i++) assert(m[i * 16 + 13] === 0); });
  ok('_upright removes rotation', () => { const m = compile(R`/(?<ring_upright>\b{8})/`).draws[0].matrices; for (let i = 0; i < 8; i++) assert(Math.abs(m[i * 16 + 2]) < 1e-12); });
  ok('chained mods', () => assert(compile(R`/(?<galaxy_sym3_wild_grow>\.{300})/`).stats.instances === 300));
  ok('err bad modifier', throws(R`/(?<grid_jiter>\b{3})/`, /Did you mean '_jitter'/));
  ok('err sym13', throws(R`/(?<grid_sym13>\b{3})/`, /Unknown layout modifier/));
  ok('err bad base layout with mods', throws(R`/(?<rign_jitter>\b{3})/`, /Unknown layout/));

  // ---- curves through copies
  ok('(?>…) makes one tube draw', () => {
    const p = compile(R`/(?<ring>(?>\s{24}))/`), d = draw(p, 'curve:tube');
    assert(d && d.count === 1 && d.curves.length === 1 && d.curves[0].pts.length === 24 * 3 && d.curves[0].closed);
  });
  ok('(?|…) makes a fat line draw', () => { const d = draw(compile(R`/(?|\s{10})/`), 'curve:line'); assert(d && !d.curves[0].closed); });
  ok('separate curves merge into one draw', () => {
    const p = compile(R`/(?<grid>(?:(?<helix>(?>\s{10}))){9})/`), d = draw(p, 'curve:tube');
    assert(d.curves.length === 9 && p.draws.filter(x => x.geom === 'curve:tube').length === 1);
  });
  ok('quantifier on the atomic group connects all copies', () => {
    const d = draw(compile(R`/(?<ring>(?>\s){12})/`), 'curve:tube'); assert(d.curves.length === 1 && d.curves[0].pts.length === 36);
  });
  ok('one point = no curve', () => assert(!draw(compile(R`/(?>\s)/`), 'curve:tube')));
  ok('empty match () is invisible but anchors a curve', () => {
    const p = compile(R`/(?<lorenz>(?>(){300}))/`);
    assert(p.draws.length === 1 && p.draws[0].geom === 'curve:tube' && p.bounds.radius > 5);
  });
  ok('(\\b|) = sometimes nothing', () => { const p = compile(R`/(\b|){100}/`); assert(p.stats.instances > 20 && p.stats.instances < 80); });
  ok('curve class: color, material, gradient', () => {
    const solid = draw(compile(R`/(?>\s{5})[red!]/`), 'curve:tube');
    assert(solid.mat.metal && solid.curves[0].colors[0] > 0.9 && solid.curves[0].colors[1] < 0.3);
    const grad = draw(compile(R`/(?>\s{5})[#f00-#00f]/`), 'curve:tube').curves[0].colors;
    assert(grad[0] > 0.9 && grad[12 + 2] > 0.9, 'gradient runs along the tube');
  });
  ok('inner color stays on beads, curve takes outer class', () => {
    const p = compile(R`/(?>\s[red]{5})[gold]/`);
    assert(draw(p, 'sphere').colors[0] > 0.9 && draw(p, 'sphere').colors[1] < 0.3 && draw(p, 'curve:tube').curves[0].colors[1] > 0.7);
  });
  ok('curves take motions', () => assert(draw(compile(R`/(?>\s{5})(?=orbit)/`), 'curve:tube').motions[0].name === 'orbit'));
  ok('curves follow outer layouts and sequences', () => {
    const p = compile(R`/\b{3} (?>\s{4})/`), d = draw(p, 'curve:tube'), s = draw(p, 'sphere');
    assert(Math.abs(d.curves[0].pts[0] - s.matrices[12]) < 1e-5, 'curve starts at the first bead');
  });
  ok('curve radius follows bead scale', () => {
    const a = draw(compile(R`/(?>\s{5})/`), 'curve:tube').curves[0].radius, b = draw(compile(R`/(?>\s[0.3]{5})/`), 'curve:tube').curves[0].radius;
    assert(b < a);
  });

  // ---- conditionals
  ok('(?(1)yes|no) yes', () => assert(draw(compile(R`/(\b)(?(1)\s|\t)/`), 'sphere')));
  ok('(?(1)yes|no) no (group quantified away)', () => assert(draw(compile(R`/(\b){0}(?(1)\s|\t)/`), 'torus')));
  ok('(?(1)yes) without no-branch', () => assert(compile(R`/(\b){0}(?(1)\s)/`).stats.instances === 0));
  ok('(?(R)…) inside recursion', () => {
    const p = compile(R`/(?<ring>((?(R)\b|\s(?R))){4})/`);
    assert(draw(p, 'sphere').count === 4 && draw(p, 'box').count === 16);
  });
  ok('(?(DEFINE)…) renders nothing but defines groups', () => {
    const p = compile(R`/(?(DEFINE)(\k[gold]))\1{3}/`);
    assert(p.stats.instances === 3 && p.draws[0].geom === 'knot');
    assert(compile(R`/(?(DEFINE)\b{100})/`).stats.instances === 0);
  });
  ok('conditional AST', () => { const a = parse(R`/(?(2)\b|\s)/`).literals[0].pattern.terms[0].atom; assert(a.type === 'cond' && a.cond.index === 2); });
  ok('err 3 branches', throws(R`/(\b)(?(1)\s|\t|\b)/`, /more than two branches/));
  ok('err nonexistent group', throws(R`/(?(4)\s)/`, /only has 0 capture/));
  ok('err named condition', throws(R`/(?(ring)\s)/`, /Named conditions/));
  ok('err bad condition', throws(R`/(?(!)\s)/`, /Invalid condition/));
  ok('err DEFINE branch', throws(R`/(?(DEFINE)\s|\b)/`, /DEFINE/));

  // ---- examples + docs
  ok('at least 8 geometry examples', () => assert(GEOMETRY_EXAMPLES.length >= 8));
  for (const ex of GEOMETRY_EXAMPLES) ok(`geometry example ${ex.name} has ≤ 64 draws and no warnings`, () => {
    const p = compile(ex.src); assert(p.stats.draws <= 64 && p.warnings.length === 0, p.warnings.join('; '));
  });
  ok('compiler-side geometry modules never import three or use Math.random', () => {
    for (const f of ['src/geometry-table.js', 'src/layouts-extra.js', 'src/curves.js', 'src/examples-geometry.js']) {
      const t = fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
      assert(!/from 'three/.test(t) && !/Math\.random/.test(t), f);
    }
  });
  let text = ''; try { text = fs.readFileSync(new URL('../docs/GEOMETRY_AND_LAYOUTS.md', import.meta.url), 'utf8'); } catch { /* no doc yet */ }
  const blocks = []; let cur = null;
  for (const line of text.split('\n')) {
    const fence = /^\s*```(\w*)\s*$/.exec(line);
    if (fence && cur === null) cur = { lang: fence[1], lines: [] };
    else if (fence) { if (!cur.lang) blocks.push(cur.lines.join('\n').trim()); cur = null; }
    else if (cur) cur.lines.push(line.replace(/^ {2}/, ''));
  }
  blocks.filter(b => b.startsWith('/')).forEach((b, i) => ok(`docs/GEOMETRY_AND_LAYOUTS.md block ${i + 1}`, () => compile(b)));
}
