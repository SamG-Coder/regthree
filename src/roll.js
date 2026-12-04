// Random valid program generator — fuzzing, demos, synthetic training data.
import { SHAPES, LAYOUTS, LOCAL_MOTIONS, WORLD_MOTIONS, MACRO_MOTIONS, SHADERS, NAMED_COLORS } from './parse.js';
import { compile } from './compile.js';

function rollOnce(rng = Math.random) {
  // Generate a random *valid* program. Great for fuzzing, demos and synthetic training data.
  const pick = a => a[Math.floor(rng() * a.length)];
  const colors = Object.keys(NAMED_COLORS);
  const atom = () => rng() < 0.08 ? '\\.' : rng() < 0.06 ? pick(['\\u{1F438}', '\\u{1F525}', '\\u{1F984}', '\\u{1F47E}', '\\u{1F355}']) : '\\' + pick(Object.keys(SHAPES));
  const cls = () => {
    const parts = [];
    const r = rng();
    if (r < 0.45) parts.push(`${pick(colors)}-${pick(colors)}`);
    else if (r < 0.7) parts.push(`${pick(colors)} ${pick(colors)} ${pick(colors)}`);
    else parts.push(pick(colors));
    if (rng() < 0.4) parts.push(pick(['*', '!', '~', '=']));
    if (rng() < 0.2) parts.push('&' + pick(SHADERS.filter(s => s !== 'terrain')));
    if (rng() < 0.3) parts.push((0.4 + rng() * 1.2).toFixed(1));
    return `[${parts.join(' ')}]`;
  };
  const motions = () => {
    const all = [...LOCAL_MOTIONS, ...WORLD_MOTIONS, ...Object.keys(MACRO_MOTIONS)];
    const ms = Array.from({ length: 1 + Math.floor(rng() * 2) }, () => pick(all) + (rng() < 0.3 ? ':' + (0.2 + rng() * 2).toFixed(1) : ''));
    return `(?=${[...new Set(ms)].join(',')})`;
  };
  const a = atom();
  const n = a === '\\.' ? 5000 + Math.floor(rng() * 40000) : 20 + Math.floor(rng() * 600);
  let body = `(?<${pick(LAYOUTS)}>${rng() < 0.3 ? `(${a}|${atom()})` : a}${cls()}{${n}})${motions()}`;
  if (rng() < 0.15) body = `(?<ring>(${atom()}${cls()}(?R)){${3 + Math.floor(rng() * 4)}})`;
  const pre = rng() < 0.25 ? pick(['\\w', '\\n']) : '';
  const anchors = pick(['', '^', '$', '^$']);
  const start = anchors.includes('^') ? '^' : '', end = anchors.includes('$') ? '$' : '';
  const flags = 'iy' + ['g', 'm', 's', 'u', 'v', 'k', 'p', 't', 'c', 'o', 'h'].filter(() => rng() < 0.15).join('');
  return `/${start}${pre}${body}${end}/${flags}`;
}

/** A random program that is guaranteed to compile. */
export function roll(rng = Math.random) {
  for (;;) { const s = rollOnce(rng); try { compile(s); return s; } catch { /* reroll */ } }
}
