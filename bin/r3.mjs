#!/usr/bin/env node
// r3 — the RegThree command line.  `node bin/r3.mjs help`
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parse, SHAPES, LAYOUTS, LOCAL_MOTIONS, WORLD_MOTIONS, MACRO_MOTIONS, SHADERS, NAMED_COLORS } from '../src/parse.js';
import { NAMED_GEOMETRIES, LAYOUT_MODS } from '../src/geometry-table.js'; // --- geometry additions
import { MATERIAL_MODELS, TEXTURES } from '../src/parse.js'; // materials additions
import { LIGHTS, STAGE, MODIFIERS } from '../src/parse.js'; // lights/cameras
import { VERBS, LUTS } from '../src/parse.js'; // --- fx/compute additions ---
import { compile, explain } from '../src/compile.js';
import { EXAMPLES } from '../src/examples.js';
import { roll } from '../src/roll.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [cmd, ...args] = process.argv.slice(2);

function readSource(a) {
  if (!a.length) { console.error('give a file, or -e "/pattern/flags"'); process.exit(2); }
  if (a[0] === '-e') return a.slice(1).join(' ');
  if (a[0] === '-') return fs.readFileSync(0, 'utf8');
  return fs.readFileSync(a[0], 'utf8');
}

const help = `r3 — RegThree CLI

  r3 explain <file | -e "/src/" | ->   compile and print the draw plan (draw calls, instances, triangles, warnings)
  r3 check   <file | -e "/src/" | ->   exit 0 if valid, 1 with a caret-pointed error otherwise
  r3 ast     <file | -e "/src/" | ->   print the AST as JSON
  r3 plan    <file | -e "/src/" | ->   print the plan as JSON (matrices elided)
  r3 roll    [n]                       print n random valid programs (default 1)
  r3 examples                          write src/examples.js to examples/*.r3
  r3 vocab                             print every token the language knows, one per line (for grammar-constrained decoding)
`;

try {
  switch (cmd) {
    case 'explain': console.log(explain(compile(readSource(args)))); break;
    case 'check': compile(readSource(args)); console.log('ok'); break;
    case 'ast': console.log(JSON.stringify(parse(readSource(args)), null, 2)); break;
    case 'plan': {
      const p = compile(readSource(args));
      console.log(JSON.stringify({ ...p, draws: p.draws.map(({ matrices, colors, ...d }) => d) }, null, 2));
      break;
    }
    case 'roll': {
      const n = +(args[0] ?? 1);
      for (let i = 0; i < n; i++) console.log(roll());
      break;
    }
    case 'examples': {
      const dir = path.join(root, 'examples'); fs.mkdirSync(dir, { recursive: true });
      for (const ex of EXAMPLES) fs.writeFileSync(path.join(dir, ex.name + '.r3'), `# ${ex.title}\n# ${ex.intent}\n${ex.src.trim()}\n`);
      console.log(`wrote ${EXAMPLES.length} files to examples/`);
      break;
    }
    case 'vocab': {
      const v = [...Object.keys(SHAPES).flatMap(k => ['\\' + k, '\\' + k.toUpperCase()]), '\\w', '\\n', '\\.', '\\u{', '\\Q', '\\E', '.', '^', '$',
        '(', ')', '(?:', '(?R)', '(?#', '|', '*', '+', '?', '{', '}', '[', ']', '[^', '-', '*', '!', '%', '~', '=', '@',
        ...LAYOUTS.map(l => `(?<${l}>`), '(?=', '(?!', ...[...LOCAL_MOTIONS, ...WORLD_MOTIONS, ...Object.keys(MACRO_MOTIONS)],
        ...SHADERS.map(s => '&' + s), ...Object.keys(NAMED_COLORS), 'gimsyduxvkptcoh'];
      v.push(...Object.keys(NAMED_GEOMETRIES).map(g => `\\N{${g}}`), '(?>', '(?|', '(?(', '(?(DEFINE)', '(?(R)', ...Object.keys(LAYOUT_MODS).map(m => '_' + m)); // --- geometry additions
      v.push(...[...Object.keys(MATERIAL_MODELS), ...TEXTURES].map(n => `[:${n}:]`), ...TEXTURES.map(n => `[:^${n}:]`)); // materials additions
      v.push( // lights/cameras: \p{…} \P{…} (?c-r-t:…) and flags a e f l
        ...Object.keys(LIGHTS).flatMap(k => [`\\p{${k}}`, `\\P{${k}}`]),
        ...Object.entries(STAGE).flatMap(([k, v]) => [`\\p{${k}}`, ...(v.values ?? []).map(x => `\\p{${k}=${x}}`), ...(v.negate ? [`\\P{${k}}`] : [])]),
        ...Object.keys(MODIFIERS).flatMap(m => [`(?${m}:`, `(?-${m}:`, `(?${m})`, `(?-${m})`]), '(?^:', 'aefl');
      v.push(...Object.keys(VERBS).map(v => `(*${v}`), ':', '=', ...LUTS, 'bjnqrwz'); // --- fx/compute additions ---
      console.log(v.join('\n'));
      break;
    }
    default: console.log(help);
  }
} catch (e) {
  console.error(`${e.name}: ${e.message}`);
  process.exit(1);
}
