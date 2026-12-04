// Syntax highlighter for RegThree source -> HTML. Used by the playground; handy for docs too.
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function highlight(src) {
  let out = '', i = 0, inside = false;
  const span = (cls, text) => { out += `<span class="${cls}">${esc(text)}</span>`; };
  const rules = [
    [/\(\?#[^)]*\)?/y, 't-cmt'],
    [/\(\*[A-Za-z_]*(?:[:=][^)\s]*)?\)?/y, 't-verb'], // --- fx/compute additions: (*VERB) ---
    [/\\Q[\s\S]*?(?:\\E|$)/y, 't-txt'],
    [/\\u\{[0-9a-fA-F]*\}?/y, 't-esc'],
    [/\\N\{[^}]*\}?/y, 't-esc'], // --- geometry additions: \N{klein}
    [/\(\?[>|]|\(\?\((?:\d+|R\d*|DEFINE)\)?/y, 't-grp'], // --- geometry additions: (?>…) (?|…) (?(1)…)
    [/\\[1-9][0-9]*/y, 't-grp'],
    [/\\[pP]\{[^}]*\}?/y, 't-esc'], // lights/cameras: \p{Spot} \p{Camera=Iso}
    [/\\./y, 't-esc'],
    [/\[(?:\[:\^?[a-z]*:\]|[^\]])*\]?/y, 't-cls'], // [:posix:] items nest inside a class (materials additions)
    [/\{\d*(?:,[\d.]*)?\}?[?+]?|[*+?][?+]?/y, 't-q'],
    [/\(\?[=!][^)]*\)?/y, 't-look'],
    [/\(\?R\)|\(\?0\)/y, 't-rec'],
    [/\(\?\^?[a-z]*(?:-[a-z]*)?[:)]/y, 't-grp'], // lights/cameras: (?-c:…) (?t)
    [/\(\?<[A-Za-z_]*>?|\(\?:|\(|\)/y, 't-grp'],
    [/\|/y, 't-alt'],
    [/[\^$]/y, 't-anc'],
    [/\./y, 't-esc'],
  ];
  while (i < src.length) {
    if (!inside) {
      if (src[i] === '/') { span('t-slash', '/'); inside = true; i++; continue; }
      if (src[i] === '#') { const e = src.indexOf('\n', i); const j = e < 0 ? src.length : e; span('t-cmt', src.slice(i, j)); i = j; continue; }
      out += esc(src[i++]); continue;
    }
    if (src[i] === '/') {
      const m = /\/[a-z]*/y; m.lastIndex = i; const f = m.exec(src)[0];
      span('t-slash', '/'); if (f.length > 1) span('t-flag', f.slice(1));
      i += f.length; inside = false; continue;
    }
    let hit = false;
    for (const [re, cls] of rules) {
      re.lastIndex = i;
      const m = re.exec(src);
      if (m && m[0].length) { span(cls, m[0]); i += m[0].length; hit = true; break; }
    }
    if (!hit) out += esc(src[i++]);
  }
  return out;
}
