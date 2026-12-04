// Tests for the fx/compute/audio/xr additions: (*VERBS), flags b j n q r w z, new motions, the fx plan.
// Called from test/run.mjs with its ok/assert/throws helpers.
import fs from 'fs';
import { compile, explain } from '../src/compile.js';
import { VERBS, MOTIONS, FLAGS, LUTS } from '../src/parse.js';
import { PASS_ORDER, PASSES, planFx } from '../src/fx-plan.js';
import { motionGLSL } from '../src/glsl.js';
import { EXAMPLES_FX } from '../src/examples-fx.js';

export default function fxTests(ok, assert, throws) {
  const passNames = src => compile(src).fx.passes.map(p => p.name).join(',');

  // --- verbs parse as zero-width atoms anywhere in a pattern
  ok('verb is zero-width', () => { const p = compile(String.raw`/\b(*SSAO)\b/`); assert(p.stats.instances === 2 && p.fx.verbs.SSAO === 1); });
  ok('verb with numeric arg', () => assert(compile(String.raw`/\b(*DOF:12)/`).fx.verbs.DOF === 12));
  ok('verb with = arg (PCRE style)', () => assert(compile(String.raw`/\b{5}(*LIMIT_MATCH=10)/`).stats.instances === 5));
  ok('verb with word arg', () => assert(compile(String.raw`/\b(*LUT:noir)/`).fx.verbs.LUT === 'noir'));
  ok('verb defaults', () => { const v = compile(String.raw`/\b(*BLOOM)(*SLOWMO)(*BEAT)/`).fx.verbs; assert(v.BLOOM === 0.9 && v.SLOWMO === 0.25 && v.BEAT === 120); });
  ok('verb alias', () => { const v = compile(String.raw`/\b(*BOKEH:3)(*TRAILS)/`).fx.verbs; assert(v.DOF === 3 && v.AFTERIMAGE === 0.92); });
  ok('verb inside group', () => assert(compile(String.raw`/(\b(*GLITCH)){3}/`).fx.verbs.GLITCH === 1));
  ok('verb only once under (?R)', () => assert(compile(String.raw`/(?<ring>(\s(*FILM)(?R)){4})/`).fx.passes.filter(p => p.name === 'FILM').length === 1));
  ok('verb in x mode', () => assert(compile('/ \\b  (*SSAO)  # ao\n /x').fx.verbs.SSAO === 1));
  ok('every verb compiles', () => { for (const [k, s] of Object.entries(VERBS)) compile(`/\\b(*${k}${s.arg === 'word' ? ':' + (s.words?.[0] ?? 'x') : ''})/`); });
  ok('every LUT compiles', () => { for (const l of LUTS) compile(`/\\b(*LUT:${l})/`); });
  ok('noop verbs', () => assert(compile(String.raw`/\b(*UTF)(*UCP)/`).fx.passes.length === 0));
  ok('real PCRE verbs: FAIL', () => assert(passNames(String.raw`/\b(*F)/`) === 'RGBSHIFT,GLITCH,OUTPUT,LUT'));
  ok('real PCRE verbs: ACCEPT', () => assert(passNames(String.raw`/\b(*ACCEPT)/`) === 'BLOOM,OUTPUT,LUT'));

  // --- pipeline order + output placement
  ok('pass order follows PASS_ORDER', () => {
    const names = passNames(String.raw`/\b(*SMAA)(*LUT)(*FILM)(*BLOOM)(*DOF)(*SSAO)(*AFTERIMAGE)/`);
    assert(names === 'SSAO,DOF,BLOOM,AFTERIMAGE,FILM,OUTPUT,LUT,SMAA', names);
  });
  ok('every pass has a cost entry', () => { for (const p of PASS_ORDER) assert(PASSES[p] && PASSES[p].ms > 0, p); });
  ok('no verbs = no composer', () => assert(compile(String.raw`/\b/i`).fx.passes.length === 0));
  ok('old flags still build passes', () => assert(passNames(String.raw`/\b/uvk`) === 'BLOOM,FLAGS,OUTPUT'));
  ok('cost totals', () => { const c = compile(String.raw`/\b(*SSAO)(*SMAA)/`).fx.cost; assert(Math.abs(c.ms - (PASSES.SSAO.ms + PASSES.OUTPUT.ms + PASSES.SMAA.ms)) < 1e-6); });
  ok('explain shows the pipeline', () => { const e = explain(compile(String.raw`/\b(?=boids)(*DOF)(*BEAT)/`)); assert(/post: DOF:6 -> OUTPUT/.test(e) && /audio: beat:120/.test(e) && /gpu compute/.test(e), e); });

  // --- flags b j n q r w z
  ok('new flags exist', () => { for (const f of 'bjnqrwz') assert(FLAGS[f], f); });
  ok('flag b = beat', () => assert(compile(String.raw`/\b/b`).fx.audio.beat === 120));
  ok('flag j = glitch', () => assert(passNames(String.raw`/\b/j`).startsWith('GLITCH')));
  ok('flag n = noir', () => assert(passNames(String.raw`/\b/n`) === 'FILM,OUTPUT,LUT'));
  ok('flag q = quality', () => assert(passNames(String.raw`/\b/q`) === 'SSAO,OUTPUT,SMAA'));
  ok('flag r = rewind', () => assert(compile(String.raw`/\b/r`).fx.time.reverse === true));
  ok('flag w = whoosh', () => assert(passNames(String.raw`/\b/w`) === 'AFTERIMAGE,OUTPUT'));
  ok('flag z = zzz', () => assert(compile(String.raw`/\b/z`).fx.time.slowmo === 0.3));
  ok('verb arg beats flag', () => assert(compile(String.raw`/\b(*SLOWMO:2)/z`).fx.time.slowmo === 2));

  // --- motions
  ok('new motions registered', () => { for (const m of ['beat', 'groove', 'morph', 'boids', 'gravity', 'cloth', 'rave']) assert(MOTIONS.includes(m), m); });
  ok('rave macro', () => assert(compile(String.raw`/\b(?=rave)/`).draws[0].motions.map(m => m.name).join() === 'beat,groove,spin'));
  ok('compute plan', () => { const c = compile(String.raw`/\s{1000}(?=boids:2)/`).fx.compute[0]; assert(c.motion === 'boids' && c.tex[0] === 32 && c.tex[1] === 32 && c.speed === 2); });
  ok('compute separates draws', () => assert(compile(String.raw`/\s{10}(?=boids)\s{10}/`).stats.draws === 2));
  ok('compute + possessive', () => assert(compile(String.raw`/\s{10}+(?=gravity)/`).fx.compute[0].speed === 4));
  ok('motion GLSL never leaks capital S', () => {
    const g = motionGLSL([{ name: 'beat', speed: 1 }, { name: 'groove', speed: 1 }, { name: 'morph', speed: 1 }, { name: 'boids', speed: 1 }]);
    const body = g.slice(g.indexOf('void rtMotion'));
    assert(!/[^.\w]S\b/.test(body.replace(/\bSS\w*/g, '')), 'stray speed placeholder'); assert(/rtfxBeatU/.test(g) && /rtfxPosT/.test(g));
  });
  ok('beat prelude only when needed', () => assert(!/rtfxBeatU/.test(motionGLSL([{ name: 'spin', speed: 1 }]))));

  // --- lint
  const warns = src => compile(src).warnings.join('\n');
  ok('lint: beat without audio', () => assert(/imaginary 120 bpm/.test(warns(String.raw`/\b(?=beat)/`))));
  ok('lint: no beat warning with b', () => assert(!/imaginary/.test(warns(String.raw`/\b(?=beat)/b`))));
  ok('lint: GTAO + motion', () => assert(/rest pose/.test(warns(String.raw`/\b(?=spin)(*GTAO)/`))));
  ok('lint: FXAA + SMAA', () => assert(/pick one/.test(warns(String.raw`/\b(*FXAA)(*SMAA)/`))));
  ok('lint: heavy post', () => assert(/Mobile budget/.test(warns(String.raw`/\b(*GTAO)(*SAO)(*DOF)(*BLOOM)/`))));
  ok('lint: reverse + physics', () => assert(/entropy/.test(warns(String.raw`/\b{9}(?=cloth)(*REVERSE)/`))));
  ok('lint: two sims in one draw', () => assert(/one GPU simulation per draw/.test(warns(String.raw`/\b{9}(?=boids,cloth)/`))));
  ok('lint: sad string', () => assert(/sad string/.test(warns(String.raw`/\b{4}(?=cloth)/`))));
  ok('planFx is pure data', () => { const fx = planFx([], { u: true }, [], []); assert(JSON.stringify(fx).includes('BLOOM')); });

  // --- errors
  ok('err unknown verb', throws(String.raw`/\b(*SSOA)/`, /Did you mean \(\*SSAO\)/));
  ok('err lowercase verb', throws(String.raw`/\b(*ssao)/`, /UPPERCASE/));
  ok('err unterminated verb', throws(String.raw`/\b(*SSAO/`, /Unterminated verb/));
  ok('err empty verb', throws(String.raw`/\b(*)/`, /Empty verb/));
  ok('err quantified verb', throws(String.raw`/\b(*SSAO){3}/`, /Nothing to repeat: the verb/));
  ok('err painted verb', throws(String.raw`/\b(*SSAO)[red]/`, /Nothing to paint: the verb/));
  ok('err animated verb', throws(String.raw`/\b(*SSAO)(?=spin)/`, /Nothing to animate: the verb/));
  ok('err verb arg type', throws(String.raw`/\b(*DOF:lots)/`, /takes a number/));
  ok('err verb no arg', throws(String.raw`/\b(*SOBEL:2)/`, /takes no argument/));
  ok('err verb missing arg', throws(String.raw`/\b(*DOF:)/`, /needs an argument/));
  ok('err verb range', throws(String.raw`/\b(*BEAT:9000)/`, /above the maximum/));
  ok('err LUT typo', throws(String.raw`/\b(*LUT:noire)/`, /Did you mean 'noir'/));
  ok('err LIMIT_MATCH', throws(String.raw`/\b{50}(*LIMIT_MATCH=10)/`, /LIMIT_MATCH/));
  ok('err compute budget', throws(String.raw`/\.{270000}(?=gravity)/`, /at most 262,144/));
  ok('err uppercase flag', throws(String.raw`/\b/B`, /Invalid flag/));

  // --- examples + docs
  ok('at least 6 fx examples', () => assert(EXAMPLES_FX.length >= 6));
  for (const ex of EXAMPLES_FX) ok(`fx example ${ex.name} uses a verb`, () => { const p = compile(ex.src); assert(p.fx.passes.length || p.fx.compute.length || Object.keys(p.fx.time).length || Object.keys(p.fx.audio).length || Object.keys(p.fx.perf).length); });
  let text = ''; try { text = fs.readFileSync(new URL('../docs/POSTFX_COMPUTE_AUDIO_XR.md', import.meta.url), 'utf8'); } catch { /* checked below */ }
  ok('fx doc exists', () => assert(text.length > 1000));
  const blocks = []; let cur = null;
  for (const line of text.split('\n')) {
    const fence = /^\s*```(\w*)\s*$/.exec(line);
    if (fence && cur === null) cur = { lang: fence[1], lines: [] };
    else if (fence) { if (!cur.lang) blocks.push(cur.lines.join('\n').trim()); cur = null; }
    else if (cur) cur.lines.push(line);
  }
  blocks.filter(b => b.startsWith('/')).forEach((b, i) => ok(`POSTFX doc block ${i + 1}`, () => compile(b)));
  ok('every verb is documented', () => { for (const k of Object.keys(VERBS)) assert(text.includes(`(*${k}`), k); });
}
