// RegThree parser — pure JS, zero dependencies, runs in Node and the browser.
// Source text  ->  AST.  See docs/SPEC.md for the grammar this implements.

export const SHAPES = {
  b: 'box', s: 'sphere', c: 'cylinder', v: 'cone', y: 'pyramid', t: 'torus',
  k: 'knot', i: 'ico', d: 'dodeca', a: 'octa', p: 'plane', h: 'heart', z: 'star',
  g: 'gear', e: 'capsule', r: 'ring', x: 'cross', m: 'teapot',
};
export const BACKDROPS = { w: 'water', n: 'terrain' }; // zero-width atoms
export const ANY_SHAPES = ['box', 'sphere', 'cylinder', 'cone', 'pyramid', 'torus', 'knot', 'ico', 'dodeca', 'octa', 'heart', 'star', 'gear', 'capsule', 'ring', 'cross', 'teapot'];
export const LAYOUTS = ['grid', 'line', 'tower', 'cube', 'wall', 'ring', 'spiral', 'helix', 'disc', 'sphere', 'dome', 'scatter',
  'galaxy', 'heart', 'pyramid', 'knot', 'snake', 'lissajous', 'sierpinski', 'tree', 'rose', 'tornado'];
export const LOCAL_MOTIONS = ['spin', 'tumble', 'pulse', 'jelly', 'twist', 'squash', 'blink', 'wobble', 'melt'];
export const WORLD_MOTIONS = ['bob', 'wave', 'orbit', 'bounce', 'fall', 'explode', 'swarm', 'shake', 'vortex', 'flee', 'chase', 'boom', 'rise'];
export const MACRO_MOTIONS = { dance: ['squash', 'bounce', 'spin'], party: ['dance', 'pulse', 'swarm'], panic: ['shake', 'flee', 'blink'], chill: ['bob:0.3', 'spin:0.2'] };
export const MOTIONS = [...LOCAL_MOTIONS, ...WORLD_MOTIONS, ...Object.keys(MACRO_MOTIONS)];

// --- fx/compute additions ---------------------------------------------------------------------------------------
// Motions: `beat`/`groove` react to audio, `morph` blends toward sphere/cube, compute motions live on the GPU.
export const FX_LOCAL_MOTIONS = ['beat', 'morph'];
export const COMPUTE_MOTIONS = ['boids', 'gravity', 'cloth']; // state lives in float textures (GPUComputationRenderer)
export const FX_WORLD_MOTIONS = ['groove', ...COMPUTE_MOTIONS];
LOCAL_MOTIONS.push(...FX_LOCAL_MOTIONS); WORLD_MOTIONS.push(...FX_WORLD_MOTIONS); MOTIONS.push(...FX_LOCAL_MOTIONS, ...FX_WORLD_MOTIONS);
MACRO_MOTIONS.rave = ['beat', 'groove', 'spin']; MOTIONS.push('rave');

// Verbs: PCRE `(*NAME)` / `(*NAME:arg)`. Zero-width, program-wide (like PCRE start-of-pattern options).
// arg: 'none' | 'num' (optional number) | 'word' (optional lowercase name from `words`). `alias` renames.
export const LUTS = ['noir', 'sepia', 'warm', 'cool', 'teal', 'vapor', 'matrix', 'blood', 'gameboy', 'invert'];
export const VERBS = {
  // post-processing, listed in composer order (see src/fx-plan.js for the pipeline + costs)
  PIXELATE: { arg: 'num', min: 1, max: 64, group: 'post', doc: 'RenderPixelatedPass (pixel size, default 6)' },
  SSAO: { arg: 'num', min: 0, max: 4, group: 'post', doc: 'depth-only screen-space AO, works with GPU motions (intensity, default 1)' },
  GTAO: { arg: 'num', min: 0, max: 4, group: 'post', doc: 'three GTAOPass (static geometry only; intensity)' },
  SAO: { arg: 'num', min: 0, max: 4, group: 'post', doc: 'three SAOPass (static geometry only; intensity)' },
  DOF: { arg: 'num', min: 0, max: 100, group: 'post', doc: 'depth of field from the real depth buffer (blur strength, default 6)' },
  BOKEH: { alias: 'DOF', arg: 'num', min: 0, max: 100, group: 'post', doc: 'alias of (*DOF)' },
  TILTSHIFT: { arg: 'num', min: 0, max: 100, group: 'post', doc: 'miniature-world blur by screen height (strength, default 6)' },
  OUTLINE: { arg: 'num', min: 0, max: 10, group: 'post', doc: 'three OutlinePass around motionless draws (thickness)' },
  BLOOM: { arg: 'num', min: 0, max: 5, group: 'post', doc: 'UnrealBloomPass (strength, default 0.9)' },
  AFTERIMAGE: { arg: 'num', min: 0, max: 0.999, group: 'post', doc: 'AfterimagePass motion trails (damp 0..0.999, default 0.92)' },
  TRAILS: { alias: 'AFTERIMAGE', arg: 'num', min: 0, max: 0.999, group: 'post', doc: 'alias of (*AFTERIMAGE)' },
  RGBSHIFT: { arg: 'num', min: 0, max: 0.1, group: 'post', doc: 'RGBShiftShader (amount, default 0.004)' },
  HALFTONE: { arg: 'num', min: 1, max: 64, group: 'post', doc: 'HalftonePass (dot radius px, default 4)' },
  DOTSCREEN: { arg: 'num', min: 0.1, max: 10, group: 'post', doc: 'DotScreenShader (scale, default 1.2)' },
  SOBEL: { arg: 'none', group: 'post', doc: 'luminosity + SobelOperatorShader edge render' },
  GLITCH: { arg: 'num', min: 0, max: 2, group: 'post', doc: 'GlitchPass (0 calm · 1 normal · 2 goWild)' },
  FILM: { arg: 'num', min: 0, max: 2, group: 'post', doc: 'FilmPass grain + scanlines (intensity, default 0.5)' },
  LUT: { arg: 'word', words: LUTS, group: 'post', doc: 'LUTPass with a procedural 3D LUT (default teal)' },
  FXAA: { arg: 'none', group: 'post', doc: 'FXAAShader antialiasing (cheap)' },
  SMAA: { arg: 'none', group: 'post', doc: 'SMAAPass antialiasing (better, 3 passes)' },
  // time
  SLOWMO: { arg: 'num', min: 0.01, max: 100, group: 'time', doc: 'time scale (default 0.25; >1 is fast-forward)' },
  REVERSE: { arg: 'none', group: 'time', doc: 'time runs backwards (GPU physics excepted — entropy)' },
  PAUSE: { arg: 'num', min: 0, max: 1e6, group: 'time', doc: 'freeze time at t seconds (photo mode, default 1)' },
  SKIP: { arg: 'num', min: 1, max: 10, group: 'time', doc: 'render every nth frame (battery saver, default 2)' },
  DOLLY: { arg: 'num', min: 1, max: 600, group: 'time', doc: 'AnimationMixer camera keyframe flythrough (seconds per loop, default 16)' },
  // audio (silent until the user clicks; the mic is only ever requested from a button)
  BEAT: { arg: 'num', min: 30, max: 300, group: 'audio', doc: 'synth drum machine + AnalyserNode -> (?=beat) (bpm, default 120)' },
  TONE: { arg: 'num', min: 20, max: 4000, group: 'audio', doc: 'PositionalAudio drone at the scene center (Hz, default 110)' },
  THEREMIN: { arg: 'none', group: 'audio', doc: 'PositionalAudio that follows the pointer; pitch = height' },
  MIC: { arg: 'none', group: 'audio', doc: 'adds a button; on click, the microphone drives (?=beat)' },
  // XR
  VR: { arg: 'none', group: 'xr', doc: 'WebXR VRButton; scene becomes a 1.5 m diorama' },
  AR: { arg: 'none', group: 'xr', doc: 'WebXR ARButton; diorama on your table, sky removed' },
  // perf
  BENCH: { arg: 'num', min: 1, max: 120, group: 'perf', doc: 'benchmark for n seconds (default 5), frame-time graph + report' },
  HUD: { arg: 'none', group: 'perf', doc: 'frame-time graph (also shown with flag d)' },
  LIMIT_MATCH: { arg: 'num', min: 1, max: 300000, group: 'perf', doc: 'PCRE match limit = instance budget for this program' },
  // real PCRE verbs, reinterpreted
  FAIL: { arg: 'none', group: 'post', doc: 'it renders, but it is having a bad day (glitch + blood LUT)' },
  F: { alias: 'FAIL', arg: 'none', group: 'post', doc: 'alias of (*FAIL)' },
  ACCEPT: { arg: 'none', group: 'post', doc: 'warm grade + gentle bloom: the scene accepts you as you are' },
  UTF: { arg: 'none', group: 'noop', doc: 'accepted and ignored (RegThree is always UTF)' },
  UCP: { arg: 'none', group: 'noop', doc: 'accepted and ignored' },
};
// --- end fx/compute additions ------------------------------------------------------------------------------------
export const SHADERS = ['toon', 'plasma', 'holo', 'lava', 'rainbow', 'ocean', 'terrain', 'xray', 'glitch', 'matrix',
  'zebra', 'chrome', 'sparkle', 'normals', 'cursed', 'fire'];
export const FLAGS = {
  g: 'ground', i: 'interactive', m: 'mist', s: 'stars', y: 'sticky-camera',
  d: 'debug-hud', u: 'ultra-bloom', x: 'extended', v: 'vaporwave', k: 'kaleidoscope',
  p: 'pixel', t: 'trip', c: 'crt', o: 'outline', h: 'hyper-speed',
  // --- fx/compute additions (flags) ---
  b: 'beat', j: 'jank', n: 'noir', q: 'quality', r: 'rewind', w: 'whoosh', z: 'zzz',
};
// --- geometry additions --- (\N{…} geometries, extra layouts + _mods, (?>…) tubes, (?|…) lines, (?(…)…) conditionals)
import { NAMED_GEOMETRIES, resolveNamedGeometry, EXTRA_LAYOUTS, LAYOUT_MODS, checkLayoutName, CURVE_KINDS } from './geometry-table.js';
export { NAMED_GEOMETRIES, EXTRA_LAYOUTS, LAYOUT_MODS };
for (const l of Object.keys(EXTRA_LAYOUTS)) if (!LAYOUTS.includes(l)) LAYOUTS.push(l);
export const isLayoutName = name => !checkLayoutName(name, LAYOUTS);
// --- end geometry additions ---
export const QUANT_STAR = 512;
export const QUANT_PLUS = 64;

export const NAMED_COLORS = {
  red: '#ff3b30', green: '#34c759', blue: '#0a84ff', white: '#ffffff', black: '#111111',
  gray: '#8e8e93', grey: '#8e8e93', yellow: '#ffd60a', cyan: '#32d6ff', magenta: '#ff2bd6',
  orange: '#ff9f0a', purple: '#9b5de5', pink: '#ff6fa8', lime: '#a3ff12', teal: '#14b8a6',
  navy: '#1d2b64', gold: '#ffc94a', silver: '#c0c6cf', coral: '#ff7f50', salmon: '#fa8072',
  violet: '#8f5cff', indigo: '#4b3fd8', crimson: '#dc143c', mint: '#7dffc4', sky: '#7cc7ff',
  hotpink: '#ff1f8f', lavender: '#c7b8ff', brown: '#8b5a2b', maroon: '#7a1028', olive: '#808000',
  turquoise: '#40e0d0', chartreuse: '#7fff00', ivory: '#fffff0', tomato: '#ff6347',
  tan: '#d2b48c', sand: '#e6c88f', beige: '#f5f5dc', peach: '#ffb38a', rust: '#b7410e', slime: '#8cff3a',
  vapor: '#ff71ce', vaporblue: '#01cdfe', vaporgreen: '#05ffa1', vaporpurple: '#b967ff', banana: '#ffe135',
  blood: '#8a0303', void: '#000000', ghost: '#f8f8ff', shrek: '#9acd32', barbie: '#e0218a', cheeto: '#ff8c1a',
};

export class RegThreeError extends SyntaxError {
  constructor(message, src = '', pos = 0, kind = 'SyntaxError') {
    const { line, col, text } = locate(src, pos);
    const caret = text ? `\n  ${text}\n  ${' '.repeat(Math.max(0, col - 1))}^` : '';
    super(`Invalid RegThree (${line}:${col}): ${message}${caret}`);
    this.name = kind === 'SyntaxError' ? 'RegThreeSyntaxError' : kind;
    this.rawMessage = message;
    this.pos = pos; this.line = line; this.col = col;
  }
}

function locate(src, pos) {
  let line = 1, start = 0;
  for (let i = 0; i < pos && i < src.length; i++) if (src[i] === '\n') { line++; start = i + 1; }
  let end = src.indexOf('\n', start); if (end < 0) end = src.length;
  return { line, col: pos - start + 1, text: src.slice(start, end) };
}

export function parseColor(str) {
  let hex = str.startsWith('#') ? str : NAMED_COLORS[str];
  if (!hex) return null;
  hex = hex.slice(1);
  if (hex.length === 3) hex = hex.split('').map(ch => ch + ch).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;
  const n = parseInt(hex, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function closest(word, list) {
  const lev = (a, b) => {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  };
  let best = null, bd = Infinity;
  for (const w of list) { const x = lev(word, w); if (x < bd) { bd = x; best = w; } }
  return bd <= 3 ? best : null;
}

/** Parse a whole RegThree program (one or more /pattern/flags literals). */
export function parse(src) {
  const literals = [];
  let i = 0;
  let groupIndex = 0; // capture groups are numbered across the whole program, like one long regex
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '#') { while (i < src.length && src[i] !== '\n') i++; continue; } // comment line between literals
    if (ch !== '/') throw new RegThreeError(`Expected '/' to start a pattern, got '${ch}'. A RegThree program is a list of /pattern/flags literals.`, src, i);
    // pre-scan to find the closing slash (so we know the flags before parsing the body)
    const start = i + 1;
    let j = start, inClass = false;
    for (; j < src.length; j++) {
      const c = src[j];
      if (c === '\\' && src[j + 1] === 'Q') { const k = src.indexOf('\\E', j + 2); j = k < 0 ? src.length : k + 1; continue; }
      if (c === '\\') { j++; continue; }
      if (!inClass && src.startsWith('(?#', j)) { const k = src.indexOf(')', j); if (k < 0) break; j = k; continue; }
      if (inClass && src.startsWith('[:', j)) { const k = src.indexOf(':]', j + 2); if (k > 0) { j = k + 1; continue; } } // materials additions
      if (c === '[') inClass = true;
      else if (c === ']') inClass = false;
      else if (c === '/' && !inClass) break;
    }
    if (j >= src.length) throw new RegThreeError('Unterminated pattern: missing closing /', src, i);
    const end = j;
    let k = end + 1;
    const flags = {};
    while (k < src.length && /[a-zA-Z]/.test(src[k])) {
      const f = src[k];
      if (!FLAGS[f]) throw new RegThreeError(`Invalid flag '${f}'. Valid flags: ${Object.keys(FLAGS).join('')}`, src, k);
      if (flags[f]) throw new RegThreeError(`Duplicate flag '${f}'`, src, k);
      flags[f] = true; k++;
    }
    const p = new PatternParser(src, start, end, !!flags.x, () => ++groupIndex);
    const pattern = p.parseAlt();
    if (p.i < end) {
      if (src[p.i] === ')') throw new RegThreeError("Unmatched ')'", src, p.i);
      throw new RegThreeError(`Unexpected '${src[p.i]}'`, src, p.i);
    }
    literals.push({ type: 'literal', pattern, flags, pos: i, source: src.slice(i, k) });
    i = k;
  }
  if (!literals.length) throw new RegThreeError('Empty program. Try /\\b/', src, 0);
  return { type: 'program', literals, groupCount: groupIndex };
}

class PatternParser {
  constructor(src, start, end, extended, nextGroup) {
    this.src = src; this.i = start; this.end = end; this.x = extended; this.nextGroup = nextGroup;
  }
  err(msg, pos = this.i) { return new RegThreeError(msg, this.src, pos); }
  peek(o = 0) { return this.i + o < this.end ? this.src[this.i + o] : undefined; }
  starts(s) { return this.src.startsWith(s, this.i) && this.i + s.length <= this.end; }
  skipX() {
    if (!this.x) return;
    for (;;) {
      const c = this.peek();
      if (c !== undefined && /\s/.test(c)) { this.i++; continue; }
      if (c === '#') { while (this.i < this.end && this.src[this.i] !== '\n') this.i++; continue; }
      break;
    }
  }

  parseAlt() {
    const pos = this.i;
    const options = [this.parseSeq()];
    while (this.peek() === '|') { this.i++; options.push(this.parseSeq()); }
    return options.length === 1 ? options[0] : { type: 'alt', options, pos };
  }

  parseSeq() {
    const pos = this.i;
    const terms = [];
    for (;;) {
      this.skipX();
      const c = this.peek();
      if (c === undefined || c === ')' || c === '|') break;
      const t = this.parseTerm();
      if (t) terms.push(t);
    }
    return { type: 'seq', terms, pos };
  }

  parseTerm() {
    const pos = this.i;
    const atom = this.parseAtom();
    if (!atom) return null; // comment
    const term = { type: 'term', atom, cls: null, quant: null, looks: [], pos };
    if (this.mods) term.mods = { ...this.mods }; // lights/cameras: inline modifier state
    if (atom.type === 'verb') { // --- fx/compute additions: verbs are zero-width, nothing may modify them ---
      this.skipX();
      const c = this.peek(), what = c === '[' ? 'paint' : '{*+?'.includes(c ?? 'x') ? 'repeat' : this.starts('(?=') || this.starts('(?!') ? 'animate' : null;
      if (what) throw this.err(`Nothing to ${what}: the verb (*${atom.name}) is zero-width and applies to the whole program`);
      return term;
    }
    for (;;) {
      this.skipX();
      const c = this.peek();
      if (c === '[') {
        if (term.cls) throw this.err('A term can only have one character class (material)');
        term.cls = this.parseClass();
      } else if (c === '{' || c === '*' || c === '+' || c === '?') {
        if (term.quant) throw this.err('Nothing to repeat (quantifier already applied)');
        if (atom.type === 'stage') throw this.err(`Nothing to repeat: \\p{${atom.key}} is a zero-width stage setting (lights like \\p{Point} can be quantified)`);
        if (atom.type === 'anchor' || atom.type === 'space' || atom.type === 'backdrop' || atom.type === 'recurse')
          throw this.err(`Nothing to repeat: ${atom.type === 'space' ? 'a space' : atom.type === 'anchor' ? 'an anchor (lights)' : atom.type === 'recurse' ? 'recursion (?R) — wrap it in a group: ((?R)){3}' : 'a zero-width backdrop'} cannot be quantified`);
        term.quant = this.parseQuant();
      } else if (this.starts('(?=') || this.starts('(?!')) {
        if (atom.type === 'stage') throw this.err(`Nothing to animate: \\p{${atom.key}} is a stage setting. Put motions on lights or shapes.`);
        term.looks.push(this.parseLook());
      } else if (this.starts('(?#')) {
        this.skipComment();
      } else break;
    }
    return term;
  }

  skipComment() {
    const k = this.src.indexOf(')', this.i);
    if (k < 0 || k >= this.end) throw this.err('Unterminated comment (?#...');
    this.i = k + 1;
  }

  parseAtom() {
    const pos = this.i;
    const c = this.peek();
    if (c === '\\') {
      this.i++;
      const e = this.peek();
      if (e === undefined) throw this.err('\\ at end of pattern');
      if (/[1-9]/.test(e)) {
        let num = '';
        while (/[0-9]/.test(this.peek() ?? '')) num += this.src[this.i++];
        return { type: 'backref', index: +num, pos };
      }
      if (e === '.') { this.i++; return { type: 'shape', shape: 'dot', wire: false, pos }; }
      if (e === 'Q') {
        const k = this.src.indexOf('\\E', this.i);
        const stop = k < 0 || k >= this.end ? this.end : k;
        const text = this.src.slice(this.i + 1, stop);
        if (!text.length) throw this.err('Empty \\Q...\\E text', pos);
        this.i = stop < this.end ? stop + 2 : stop;
        return { type: 'text', text, pos };
      }
      if (e === 'u') {
        const m = /^u(?:\{([0-9a-fA-F]{1,6})\}|([0-9a-fA-F]{4}))/.exec(this.src.slice(this.i, this.end));
        if (!m) throw this.err('Expected \\u{HEX} (an emoji code point, e.g. \\u{1F438})', pos);
        const cp = parseInt(m[1] ?? m[2], 16);
        if (cp > 0x10FFFF) throw this.err('Code point out of range', pos);
        this.i += m[0].length;
        return { type: 'shape', shape: 'emoji:' + cp.toString(16), wire: false, pos };
      }
      // --- geometry additions: \N{name} / \N{name:variant} (bare \N stays wire terrain)
      if (e === 'N' && this.src[this.i + 1] === '{') {
        const k = this.src.indexOf('}', this.i);
        if (k < 0 || k >= this.end) throw this.err("Unterminated \\N{…}: missing '}'", pos);
        const name = this.src.slice(this.i + 2, k);
        const shape = resolveNamedGeometry(name);
        if (!shape) {
          const names = Object.keys(NAMED_GEOMETRIES);
          const s = closest(name.trim().toLowerCase(), names);
          throw this.err(`Unknown named geometry \\N{${name}}.${s ? ` Did you mean \\N{${s}}?` : ''} Named geometries: ${names.join(' ')}`, pos);
        }
        this.i = k + 1;
        return { type: 'shape', shape, wire: false, pos };
      }
      // --- end geometry additions
      if ((e === 'p' || e === 'P') && this.src[this.i + 1] === '{') return parseProperty(this, pos); // lights/cameras
      this.i++;
      const lower = e.toLowerCase();
      const wire = e !== lower;
      if (SHAPES[lower]) return { type: 'shape', shape: SHAPES[lower], wire, pos };
      if (BACKDROPS[lower]) return { type: 'backdrop', shape: BACKDROPS[lower], wire, pos };
      throw this.err(`Invalid escape \\${e}. Shapes: ${Object.entries({ ...SHAPES, ...BACKDROPS }).map(([k, v]) => `\\${k}=${v}`).join(' ')}`, pos);
    }
    if (c === '.') { this.i++; return { type: 'any', pos }; }
    if (c === '^') { this.i++; return { type: 'anchor', which: 'start', pos }; }
    if (c === '$') { this.i++; return { type: 'anchor', which: 'end', pos }; }
    if (/\s/.test(c)) { this.i++; return { type: 'space', pos }; }
    if (c === '(') {
      if (this.starts('(*')) return this.parseVerb(); // --- fx/compute additions: (*VERB) ---
      if (this.starts('(?#')) { this.skipComment(); return null; }
      if (this.starts('(?R)') || this.starts('(?0)')) { this.i += 4; return { type: 'recurse', pos }; }
      if (this.starts('(?=') || this.starts('(?!')) throw this.err('Nothing to animate: a lookahead (motion) must follow an atom');
      if (this.starts('(?<=') || this.starts('(?<!')) throw this.err('Lookbehind is not supported. RegThree only looks ahead (into the future, where the animations are)');
      this.i++;
      let capture = true, name = null;
      if (this.peek() === '?') {
        if (this.starts('?:')) { this.i += 2; capture = false; }
        else if (this.peek(1) === '<') {
          this.i += 2;
          const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(this.src.slice(this.i, this.end));
          if (!m) throw this.err('Invalid group name');
          name = m[0];
          const bad = checkLayoutName(name, LAYOUTS); // --- geometry additions: layout_mod_mod
          if (bad && bad.what === 'modifier') {
            const s = closest(bad.bad, [...Object.keys(LAYOUT_MODS).filter(x => x !== 'sym'), 'sym6']);
            throw this.err(`Unknown layout modifier '_${bad.bad}' in '${name}'.${s ? ` Did you mean '_${s}'?` : ''} Modifiers: ${Object.keys(LAYOUT_MODS).map(x => '_' + x + (x === 'sym' ? 'N' : '')).join(' ')}`);
          }
          if (bad) {
            const s = closest(name, LAYOUTS);
            throw this.err(`Unknown layout '${name}'.${s ? ` Did you mean '${s}'?` : ''} Group names must be layouts: ${LAYOUTS.join(', ')}`);
          }
          this.i += name.length;
          if (this.peek() !== '>') throw this.err("Expected '>' after group name");
          this.i++;
        } else if (this.peek(1) === '>' || this.peek(1) === '|') { // --- geometry additions: (?>…) tube, (?|…) line
          const connect = CURVE_KINDS[this.peek(1)];
          this.i += 2;
          const body = this.parseAlt();
          if (this.peek() !== ')') throw this.err("Unterminated group: missing ')'", pos);
          this.i++;
          return { type: 'group', capture: false, index: null, layout: null, connect, body, pos };
        } else if (this.peek(1) === '(') { // --- geometry additions: (?(1)yes|no) (?(R)yes|no) (?(DEFINE)…)
          return this.parseConditional(pos);
        } else if (/[a-z^-]/.test(this.peek(1) ?? '')) return parseModifiers(this, pos); // lights/cameras: (?c-r:…)
        else throw this.err(`Invalid group modifier '(?${this.peek(1) ?? ''}'`);
      }
      const index = capture ? this.nextGroup() : null;
      const savedMods = saveModifiers(this); // (?-c) inside a group ends with the group
      const body = this.parseAlt();
      restoreModifiers(this, savedMods);
      if (this.peek() !== ')') throw this.err("Unterminated group: missing ')'", pos);
      this.i++;
      return { type: 'group', capture, index, layout: name, body, pos };
    }
    if (c === '[') throw this.err('Nothing to paint: a character class (material) must follow an atom, e.g. \\b[red]');
    if (c === '{' || c === '*' || c === '+' || c === '?') throw this.err('Nothing to repeat');
    if (c === ']') throw this.err("Unmatched ']'");
    if (c === '}') throw this.err("Unmatched '}'");
    if (/[A-Za-z0-9]/.test(c)) {
      const hint = SHAPES[c.toLowerCase()] || BACKDROPS[c.toLowerCase()] ? ` Did you mean \\${c}?` : '';
      throw this.err(`Literal '${c}': RegThree matches geometry, not text.${hint}`);
    }
    throw this.err(`Unexpected '${c}'`);
  }

  // --- geometry additions: conditionals, PCRE style
  parseConditional(pos) {
    this.i += 2; // "?(" (the "(" is already consumed)
    const m = /^(?:(\d+)|(R)(\d*)|(DEFINE)|<([A-Za-z_]\w*)>|'([A-Za-z_]\w*)'|([A-Za-z_]\w*))\)/.exec(this.src.slice(this.i, this.end));
    if (!m) throw this.err('Invalid condition. Use (?(1)yes|no), (?(R)yes|no) or (?(DEFINE)…)');
    if (m[5] || m[6] || m[7]) throw this.err('Named conditions are not supported (group names are layouts here). Use a group number: (?(1)yes|no)');
    let cond;
    if (m[1]) { cond = { kind: 'group', index: +m[1] }; if (cond.index === 0) throw this.err('Group 0 is the whole pattern; did you mean (?(R)…)?'); }
    else if (m[2]) cond = { kind: 'recursion', depth: m[3] ? +m[3] : null };
    else cond = { kind: 'define' };
    this.i += m[0].length;
    const body = this.parseAlt();
    if (this.peek() !== ')') throw this.err("Unterminated conditional: missing ')'", pos);
    this.i++;
    const branches = body.type === 'alt' ? body.options : [body];
    if (branches.length > 2) throw this.err('Conditional group contains more than two branches', pos);
    if (cond.kind === 'define' && branches.length > 1) throw this.err('(?(DEFINE)…) must not contain a branch (|)', pos);
    return { type: 'cond', cond, yes: branches[0], no: branches[1] ?? null, pos };
  }
  // --- end geometry additions
  // --- fx/compute additions: (*VERB) / (*VERB:arg) / (*VERB=arg) — PCRE verbs, zero-width, program-wide ---
  parseVerb() {
    const pos = this.i;
    const m = /^\(\*([A-Za-z_]*)(?:([:=])([^)\s]*))?(\))?/.exec(this.src.slice(this.i, this.end));
    if (!m[4]) throw this.err("Unterminated verb: expected (*NAME) or (*NAME:arg)", pos);
    const name = m[1];
    if (!name) throw this.err(`Empty verb (*). Verbs: ${Object.keys(VERBS).map(v => `(*${v})`).join(' ')}`, pos);
    if (name !== name.toUpperCase()) throw this.err(`Verbs are UPPERCASE, like in PCRE: (*${name.toUpperCase()})`, pos);
    const spec = VERBS[name];
    if (!spec) {
      const s = closest(name, Object.keys(VERBS));
      throw this.err(`Unknown verb (*${name}).${s ? ` Did you mean (*${s})?` : ''} Verbs: ${Object.keys(VERBS).map(v => `(*${v})`).join(' ')}`, pos);
    }
    let arg = null;
    if (m[2]) {
      const raw = m[3];
      if (!raw.length) throw this.err(`(*${name}${m[2]}) needs an argument after '${m[2]}'`, pos);
      if (spec.arg === 'none') throw this.err(`(*${name}) takes no argument`, pos);
      if (spec.arg === 'word') {
        if (!/^[a-z][a-z0-9_]*$/.test(raw)) throw this.err(`(*${name}:…) takes a lowercase name, got '${raw}'`, pos);
        if (spec.words && !spec.words.includes(raw)) {
          const s = closest(raw, spec.words);
          throw this.err(`Unknown (*${name}:${raw}).${s ? ` Did you mean '${s}'?` : ''} Options: ${spec.words.join(', ')}`, pos);
        }
        arg = raw;
      } else {
        if (!/^-?\d*\.?\d+$/.test(raw)) throw this.err(`(*${name}:…) takes a number, got '${raw}'`, pos);
        arg = +raw;
        if (spec.min !== undefined && arg < spec.min) throw this.err(`(*${name}:${raw}) is below the minimum ${spec.min}`, pos);
        if (spec.max !== undefined && arg > spec.max) throw this.err(`(*${name}:${raw}) is above the maximum ${spec.max}`, pos);
      }
    }
    this.i += m[0].length;
    return { type: 'verb', name: spec.alias ?? name, arg, pos };
  }

  parseQuant() {
    const pos = this.i;
    const c = this.src[this.i++];
    let q;
    if (c === '*') q = { kind: '*', n: QUANT_STAR, spread: 1 };
    else if (c === '+') q = { kind: '+', n: QUANT_PLUS, spread: 1 };
    else if (c === '?') q = { kind: '?', n: 1, spread: 1 };
    else {
      const m = /^(\d+)(?:,(\d*\.?\d+))?\}/.exec(this.src.slice(this.i, this.end));
      if (!m) throw this.err('Invalid quantifier. Use {n} or {n,spread}', pos);
      this.i += m[0].length;
      q = { kind: '{}', n: +m[1], spread: m[2] !== undefined ? +m[2] : 1 };
      if (q.spread <= 0) throw this.err('Spread must be > 0', pos);
    }
    q.lazy = false; q.possessive = false; q.pos = pos;
    if (this.peek() === '?') { this.i++; q.lazy = true; }
    else if (this.peek() === '+') { this.i++; q.possessive = true; }
    return q;
  }

  parseLook() {
    const pos = this.i;
    const neg = this.src[this.i + 2] === '!';
    this.i += 3;
    const motions = [];
    for (;;) {
      while (this.peek() === ' ') this.i++;
      const m = /^([a-z]+)(?::(\d*\.?\d+))?/.exec(this.src.slice(this.i, this.end));
      if (!m) throw this.err('Expected a motion name inside (?=...)');
      if (!MOTIONS.includes(m[1])) {
        const s = closest(m[1], MOTIONS);
        throw this.err(`Unknown motion '${m[1]}'.${s ? ` Did you mean '${s}'?` : ''} Motions: ${MOTIONS.join(', ')}`);
      }
      const expand = (name, speed) => {
        if (!MACRO_MOTIONS[name]) return motions.push({ name, speed });
        for (const part of MACRO_MOTIONS[name]) { const [n2, s2] = part.split(':'); expand(n2, speed * (s2 ? +s2 : 1)); }
      };
      expand(m[1], m[2] !== undefined ? +m[2] : 1);
      this.i += m[0].length;
      while (this.peek() === ' ') this.i++;
      if (this.peek() === ',') { this.i++; continue; }
      if (this.peek() === ')') { this.i++; break; }
      throw this.err("Expected ',' or ')' in lookahead");
    }
    return { neg, motions, pos };
  }

  parseClass() {
    const pos = this.i;
    this.i++; // [
    const cls = { negate: false, colors: [], mode: null, glow: false, metal: false, glass: false, wire: false, flat: false, shader: null, scale: 1, offset: null, pos, model: null, tex: null }; // model/tex: materials additions
    if (this.peek() === '^') { this.i++; cls.negate = true; }
    let sawRange = false, sawAdjacent = false, lastWasColor = false, pendingRange = false;
    for (;;) {
      const c = this.peek();
      if (c === undefined) throw this.err("Unterminated character class: missing ']'", pos);
      if (c === ']') { this.i++; break; }
      if (/\s/.test(c)) { this.i++; continue; }
      if (c === '[') { this.parsePosixItem(cls); lastWasColor = false; continue; } // materials additions: [:name:]
      const rest = this.src.slice(this.i, this.end);
      let m;
      if ((m = /^#[0-9a-fA-F]+/.exec(rest)) || (m = /^[a-z]+/.exec(rest))) {
        const rgb = parseColor(m[0]);
        if (!rgb) {
          const s = m[0].startsWith('#') ? null : closest(m[0], Object.keys(NAMED_COLORS));
          throw this.err(`Invalid color '${m[0]}'.${s ? ` Did you mean '${s}'?` : ' Use #rgb, #rrggbb or a named color.'}`);
        }
        if (lastWasColor && !pendingRange) sawAdjacent = true;
        cls.colors.push(rgb);
        lastWasColor = true; pendingRange = false;
        this.i += m[0].length;
        continue;
      }
      if (c === '-') {
        if (!lastWasColor) throw this.err('Range must start with a color, e.g. [red-blue]');
        sawRange = true; pendingRange = true; lastWasColor = false; this.i++; continue;
      }
      if (pendingRange) throw this.err('Range must end with a color');
      lastWasColor = false;
      if ((m = /^\d*\.?\d+/.exec(rest))) { cls.scale = +m[0]; if (cls.scale <= 0) throw this.err('Scale must be > 0'); this.i += m[0].length; continue; }
      if (c === '@') {
        m = /^@(-?\d*\.?\d+),(-?\d*\.?\d+),(-?\d*\.?\d+)/.exec(rest);
        if (!m) throw this.err('Offset must be @x,y,z, e.g. @0,3,0');
        cls.offset = [+m[1], +m[2], +m[3]]; this.i += m[0].length; continue;
      }
      if (c === '&') {
        m = /^&([a-z]+)/.exec(rest);
        if (!m) throw this.err('Expected shader name after &');
        if (!SHADERS.includes(m[1])) {
          const s = closest(m[1], SHADERS);
          throw this.err(`Unknown shader '&${m[1]}'.${s ? ` Did you mean '&${s}'?` : ''} Shaders: ${SHADERS.map(x => '&' + x).join(' ')}`);
        }
        cls.shader = m[1]; this.i += m[0].length; continue;
      }
      const flag = { '*': 'glow', '!': 'metal', '%': 'glass', '~': 'wire', '=': 'flat' }[c];
      if (flag) { cls[flag] = true; this.i++; continue; }
      throw this.err(`Unexpected '${c}' in character class. Allowed: colors, ranges (a-b), * ! % ~ =, &shader, [:model:] / [:texture:], scale number, @x,y,z offset`);
    }
    if (pendingRange) throw this.err('Range must end with a color');
    if (cls.model && cls.shader) throw this.err(`Pick one: [:${cls.model}:] (a material model) or &${cls.shader} (a custom shader), not both`, pos); // materials additions
    if (sawRange && sawAdjacent) throw this.err('Cannot mix a palette (adjacent colors) and a gradient (a-b) in one class', pos);
    cls.mode = cls.colors.length === 0 ? null : cls.colors.length === 1 ? 'solid' : sawRange ? 'gradient' : 'palette';
    return cls;
  }
}

// --- materials additions ---------------------------------------------------------------------------------------
// POSIX bracket expressions inside a class pick a material model or a procedural texture:
//   [[:physical:]]  [[:toon:]]  [red [:marble:] !]  [[:checker:]{8}]  [[:^wood:]]  [[:wood:][:marble:][:bricks:]]
// They are real POSIX syntax (`[[:alpha:]]`, PCRE's negated `[[:^alpha:]]`); `{u,v}` after a texture is texture
// repeat (inside a regex class `{8}` is just three literal characters, so it still parses as regex).
export const MATERIAL_MODELS = {
  basic: 'MeshBasicMaterial (unlit)', lambert: 'MeshLambertMaterial (matte, cheap)', phong: 'MeshPhongMaterial (plastic shine)',
  toon: 'MeshToonMaterial, 3-step gradient map', normal: 'MeshNormalMaterial (normals as RGB)', depth: 'linear depth, white = near',
  standard: 'MeshStandardMaterial (the default, explicit)', physical: 'MeshPhysicalMaterial, light clearcoat',
  matcap: 'MeshMatcapMaterial, procedural studio matcap', clay: 'matcap: warm sculpting clay', jade: 'matcap: green stone with a rim',
  pearl: 'matcap: pink-blue iridescent pearl', obsidian: 'matcap: black glass, hard highlights',
  clearcoat: 'physical: clearcoat 1', carpaint: 'physical: metallic base + mirror clearcoat', sheen: 'physical: sheen 1 (fabric)',
  velvet: 'physical: rough velvet sheen', iridescent: 'physical: thin-film iridescence', soap: 'physical: soap bubble (transmission + iridescence)',
  anisotropic: 'physical: anisotropy 1', brushed: 'physical: brushed metal (anisotropic)', crystal: 'physical: transmission, ior 1.5',
  diamond: 'physical: transmission, ior 2.42, dispersion 5', gummy: 'physical: soft transmissive candy',
};
export const TEXTURES = ['checker', 'stripes', 'dots', 'noise', 'bricks', 'wood', 'marble', 'uvgrid', 'emoji', 'camo', 'tiles', 'circuit', 'scales'];
export const MATERIAL_SHADERS = ['dissolve', 'voronoi', 'rim', 'hologram', 'mercury', 'cosmos', 'haze', 'ink', 'scanline', 'disco'];
SHADERS.push(...MATERIAL_SHADERS);
export const POSIX_REAL = ['alpha', 'digit', 'alnum', 'upper', 'lower', 'space', 'punct', 'print', 'graph', 'cntrl', 'xdigit', 'blank', 'word', 'ascii'];

/** Parse one `[:name:]` / `[:^name:]` (+ optional `{u}` / `{u,v}` repeat) inside a class. Mutates cls. */
function parsePosixItem(p, cls) {
  const pos = p.i;
  const m = /^\[:(\^?)([a-z]*):\](?:\{(\d*\.?\d+)(?:,(\d*\.?\d+))?\})?/.exec(p.src.slice(p.i, p.end));
  if (!m) throw p.err(/^\[:/.test(p.src.slice(p.i, p.end)) ? "Unterminated POSIX class: expected [:name:]" : "Nested '[' in a class: only POSIX items like [:toon:] or [:checker:] may appear here");
  const [all, neg, name, ru, rv] = m;
  if (MATERIAL_MODELS[name]) {
    if (neg) throw p.err(`[:^${name}:] — a material model cannot be negated (only textures can: [:^checker:]). Use [^…] to invert colors.`, pos);
    if (ru) throw p.err(`Repeat {…} only applies to textures, not to the material model [:${name}:]`, pos);
    if (cls.model) throw p.err(`A class can only have one material model (already [:${cls.model}:])`, pos);
    cls.model = name;
  } else if (TEXTURES.includes(name)) {
    const rep = [ru ? +ru : 1, rv ? +rv : ru ? +ru : 1];
    if (rep[0] <= 0 || rep[1] <= 0) throw p.err('Texture repeat must be > 0', pos);
    (cls.tex ??= []).push({ name, inv: !!neg, rep });
  } else {
    const all2 = [...Object.keys(MATERIAL_MODELS), ...TEXTURES];
    const s = closest(name, all2);
    const real = POSIX_REAL.includes(name) ? `[:${name}:] is a real POSIX class, but RegThree has no alphabet. ` : '';
    throw p.err(`${real}Unknown material/texture [:${name}:].${s ? ` Did you mean [:${s}:]?` : ''} Models: ${Object.keys(MATERIAL_MODELS).join(' ')}. Textures: ${TEXTURES.join(' ')}`, pos);
  }
  p.i += all.length;
}
PatternParser.prototype.parsePosixItem = function (cls) { parsePosixItem(this, cls); };
// --- end materials additions -----------------------------------------------------------------------------------
// --- lights/cameras additions ---------------------------------------------------------------------------------
// Owned by the lights/shadows/cameras/environment work. Syntax: Unicode property escapes \p{…} / \P{…},
// inline modifier groups (?c-r:…) / (?t), and the flags a e f l. Kept in one block to make merges boring.
// Bare \p (plane) and \P (wire plane) still work: only \p{ / \P{ open a property.

Object.assign(FLAGS, { a: 'anamorphic', e: 'environment-backdrop', f: 'fly-camera', l: 'lights-out' });

/** \p{Name} light atoms. Values are the canonical light kind. Names use Unicode "loose matching". */
export const LIGHTS = {
  point: 'point', bulb: 'point', lamp: 'point', pointlight: 'point',
  spot: 'spot', spotlight: 'spot',
  area: 'area', rectarea: 'area', rectarealight: 'area', panel: 'area', softbox: 'area',
  hemi: 'hemi', hemisphere: 'hemi', hemispherelight: 'hemi',
  sun: 'sun', directional: 'sun', directionallight: 'sun',
  ambient: 'ambient', ambientlight: 'ambient',
  probe: 'probe', lightprobe: 'probe',
  candle: 'candle', disco: 'disco', lightning: 'lightning',
};
export const LIGHT_KINDS = ['point', 'spot', 'area', 'hemi', 'sun', 'ambient', 'probe', 'candle', 'disco', 'lightning'];

/** \p{Key=Value} stage settings: zero-width, one per program (last one wins). */
export const STAGE = {
  shadow: { values: ['soft', 'pcf', 'vsm', 'basic'], bare: 'soft', negate: true },
  camera: { values: ['perspective', 'ortho', 'iso', 'top', 'front', 'side', 'fisheye', 'panorama', 'planet', 'dolly', 'rail', 'drone'] },
  fov: { number: [1, 179] },
  zoom: { number: [0.05, 20] },
  controls: { values: ['orbit', 'map', 'trackball', 'fly', 'firstperson', 'pointerlock'] },
  view: { values: ['single', 'split', 'quad'] },
  env: { values: ['room', 'studio', 'sunset', 'night', 'neon', 'forest', 'void'], bare: 'room', negate: true },
  blur: { number: [0, 1] },
  sky: { values: ['clear', 'hazy', 'mars', 'alien'], bare: 'clear', negate: true },
  time: { number: [0, 24], values: ['cycle', 'dawn', 'noon', 'dusk', 'midnight'] },
  fog: { values: ['linear', 'exp2', 'soup'], bare: 'exp2', negate: true },
  exposure: { number: [0, 20] },
  tone: { values: ['aces', 'agx', 'neutral', 'cineon', 'reinhard', 'linear', 'none'] },
  mirror: { bare: true },
  water: { bare: true },
  reflect: { bare: true },
};
const STAGE_ALIASES = { shadows: 'shadow', cam: 'camera', projection: 'camera', environment: 'env', envmap: 'env', fieldofview: 'fov',
  control: 'controls', viewport: 'view', viewports: 'view', toneMapping: 'tone', tonemapping: 'tone', timeofday: 'time', reflector: 'mirror', cubecamera: 'reflect' };
export const TIME_NAMES = { dawn: 6.2, noon: 12, dusk: 18.6, midnight: 0 };

/** Inline modifiers (?c-r:…). Defaults: c on, r on, t off. x is PCRE extended mode, scoped like in PCRE. */
export const MODIFIERS = { c: 'casts shadows', r: 'receives shadows', t: 'camera target', x: 'extended (ignore whitespace)' };
const MOD_DEFAULTS = { c: true, r: true, t: false };

// Unicode loose matching (UAX #44 LM3): ignore case, whitespace, '_' and '-'.
const loose = s => s.toLowerCase().replace(/[\s_-]/g, '');

/** Called by PatternParser.parseAtom at "\p{" / "\P{" (p.i points at the 'p'/'P'). */
function parseProperty(p, pos) {
  const neg = p.src[p.i] === 'P';
  const close = p.src.indexOf('}', p.i);
  if (close < 0 || close >= p.end) throw p.err(`Unterminated property escape: missing '}'. Example: \\p{Spot}`, pos);
  const body = p.src.slice(p.i + 2, close);
  p.i = close + 1;
  const m = /^\s*([^=:]*?)\s*(?:[=:]\s*(.*?)\s*)?$/.exec(body);
  const rawName = m[1], rawValue = m[2];
  if (!rawName) throw p.err('Empty property escape \\p{}. Try \\p{Point}, \\p{Spot} or \\p{Shadow=VSM}', pos);
  const name = loose(rawName);
  if (LIGHTS[name]) {
    if (rawValue !== undefined) throw p.err(`Light \\p{${rawName}} takes no value. Color it with a class (\\p{${rawName}}[red 2]) and place it with a layout.`, pos);
    return { type: 'light', kind: LIGHTS[name], neg, pos };
  }
  const key = STAGE[name] ? name : STAGE_ALIASES[name] ?? STAGE_ALIASES[rawName];
  if (!key) {
    const s = closest(name, [...Object.keys(LIGHTS), ...Object.keys(STAGE)]);
    throw p.err(`Unknown property '\\p{${rawName}}'.${s ? ` Did you mean '\\p{${s[0].toUpperCase() + s.slice(1)}}'?` : ''} Lights: ${LIGHT_KINDS.map(k => `\\p{${k}}`).join(' ')}. Settings: ${Object.keys(STAGE).join(' ')}`, pos);
  }
  const spec = STAGE[key];
  const label = key[0].toUpperCase() + key.slice(1);
  if (neg) {
    if (!spec.negate) throw p.err(`\\P{${rawName}} means nothing (only Shadow, Env, Sky and Fog can be negated, and lights become anti-lights). Did you mean \\p{${label}…}?`, pos);
    if (rawValue !== undefined) throw p.err(`\\P{${label}} cannot take a value: negation turns the setting off`, pos);
    return { type: 'stage', key, value: false, neg: true, pos };
  }
  if (rawValue === undefined || rawValue === '') {
    if (spec.bare === undefined) throw p.err(`\\p{${label}} needs a value: \\p{${label}=${spec.values ? spec.values[0] : spec.number[0]}}${spec.values ? `. Values: ${spec.values.join(' ')}` : ''}`, pos);
    return { type: 'stage', key, value: spec.bare, neg: false, pos };
  }
  if (spec.bare === true) throw p.err(`\\p{${label}} takes no value`, pos);
  const v = loose(rawValue);
  if (spec.values?.includes(v)) return { type: 'stage', key, value: v, neg: false, pos };
  if (spec.number && /^-?\d*\.?\d+$/.test(rawValue)) {
    const x = +rawValue, [lo, hi] = spec.number;
    if (x < lo || x > hi) throw p.err(`\\p{${label}=${rawValue}} is out of range (${lo}…${hi})`, pos);
    return { type: 'stage', key, value: x, neg: false, pos };
  }
  const s = spec.values ? closest(v, spec.values) : null;
  throw p.err(`Invalid value '${rawValue}' for \\p{${label}}.${s ? ` Did you mean '${s}'?` : ''} ${spec.values ? `Values: ${spec.values.join(' ')}` : ''}${spec.number ? `${spec.values ? ' or a' : 'Expected a'} number ${spec.number[0]}…${spec.number[1]}` : ''}`, pos);
}

/** Called by PatternParser.parseAtom at "(?" followed by a modifier letter, '-' or '^' (p.i points at the '?'). */
function parseModifiers(p, pos) {
  const m = /^\?(\^)?([a-z]*)(?:-([a-z]*))?([:)])/.exec(p.src.slice(p.i, p.end));
  if (!m) throw p.err(`Invalid inline modifier group. Use (?c-r:…) or (?-c). Modifiers: ${Object.entries(MODIFIERS).map(([k, v]) => `${k} = ${v}`).join(', ')}`, pos);
  const [all, reset, on, off = '', kind] = m;
  for (const [i, ch] of [...on, ...off].entries()) if (!MODIFIERS[ch]) {
    throw p.err(`Unknown inline modifier '${ch}'. RegThree modifiers: ${Object.entries(MODIFIERS).map(([k, v]) => `${k} (${v})`).join(', ')}`, p.i + 1 + (reset ? 1 : 0) + (i < on.length ? i : i + 1));
  }
  const saved = saveModifiers(p);
  const mods = { ...(reset ? MOD_DEFAULTS : p.mods ?? MOD_DEFAULTS) };
  if (reset) p.x = false;
  for (const ch of on) if (ch === 'x') p.x = true; else mods[ch] = true;
  for (const ch of off) if (ch === 'x') p.x = false; else mods[ch] = false;
  p.mods = mods;
  p.i += all.length;
  if (kind === ')') return null; // (?-c) applies to the rest of the enclosing group, like PCRE
  const body = p.parseAlt();
  if (p.peek() !== ')') throw p.err("Unterminated modifier group: missing ')'", pos);
  p.i++;
  restoreModifiers(p, saved);
  return { type: 'group', capture: false, index: null, layout: null, body, pos };
}
function saveModifiers(p) { return { mods: p.mods, x: p.x }; }
function restoreModifiers(p, s) { p.mods = s.mods; p.x = s.x; }
// --- end lights/cameras additions ---
