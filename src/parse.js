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
        if (atom.type === 'anchor' || atom.type === 'space' || atom.type === 'backdrop' || atom.type === 'recurse')
          throw this.err(`Nothing to repeat: ${atom.type === 'space' ? 'a space' : atom.type === 'anchor' ? 'an anchor (lights)' : atom.type === 'recurse' ? 'recursion (?R) — wrap it in a group: ((?R)){3}' : 'a zero-width backdrop'} cannot be quantified`);
        term.quant = this.parseQuant();
      } else if (this.starts('(?=') || this.starts('(?!')) {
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
          if (!LAYOUTS.includes(name)) {
            const s = closest(name, LAYOUTS);
            throw this.err(`Unknown layout '${name}'.${s ? ` Did you mean '${s}'?` : ''} Group names must be layouts: ${LAYOUTS.join(', ')}`);
          }
          this.i += name.length;
          if (this.peek() !== '>') throw this.err("Expected '>' after group name");
          this.i++;
        } else throw this.err(`Invalid group modifier '(?${this.peek(1) ?? ''}'`);
      }
      const index = capture ? this.nextGroup() : null;
      const body = this.parseAlt();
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
    const cls = { negate: false, colors: [], mode: null, glow: false, metal: false, glass: false, wire: false, flat: false, shader: null, scale: 1, offset: null, pos };
    if (this.peek() === '^') { this.i++; cls.negate = true; }
    let sawRange = false, sawAdjacent = false, lastWasColor = false, pendingRange = false;
    for (;;) {
      const c = this.peek();
      if (c === undefined) throw this.err("Unterminated character class: missing ']'", pos);
      if (c === ']') { this.i++; break; }
      if (/\s/.test(c)) { this.i++; continue; }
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
      throw this.err(`Unexpected '${c}' in character class. Allowed: colors, ranges (a-b), * ! % ~ =, &shader, scale number, @x,y,z offset`);
    }
    if (pendingRange) throw this.err('Range must end with a color');
    if (sawRange && sawAdjacent) throw this.err('Cannot mix a palette (adjacent colors) and a gradient (a-b) in one class', pos);
    cls.mode = cls.colors.length === 0 ? null : cls.colors.length === 1 ? 'solid' : sawRange ? 'gradient' : 'palette';
    return cls;
  }
}
