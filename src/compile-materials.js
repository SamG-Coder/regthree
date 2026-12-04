// Materials/textures half of the compiler. Pure data, no three.js (invariant 1).
// compile.js calls these hooks; everything about [:model:] / [:texture:] lives here so the core stays small.
import { MATERIAL_MODELS } from './parse.js';

export const TRANSMISSIVE = new Set(['soap', 'crystal', 'diamond', 'gummy']);
export const MATCAPS = new Set(['matcap', 'clay', 'jade', 'pearl', 'obsidian']);
export const PHYSICAL = new Set(['physical', 'clearcoat', 'carpaint', 'sheen', 'velvet', 'iridescent', 'soap', 'anisotropic', 'brushed', 'crystal', 'diamond', 'gummy']);
export const ATLAS_LIMIT = 36; // 6×6 tiles of 256 px = one 1536² texture

/** Extra material fields a class contributes (merged into the per-term `mat` object). */
export const classMaterialFields = cls => ({ model: cls.model ?? null });

/** Does this class set a material at all (beyond color)? */
export const classHasMaterial = cls => !!(cls.model || cls.tex);

/** Pick a texture for one instance (palette semantics, seeded). */
export function pickTexture(cls, rng) {
  if (!cls.tex) return null;
  const t = cls.tex.length === 1 ? cls.tex[0] : cls.tex[Math.floor(rng() * cls.tex.length)];
  return { key: t.name + (t.inv ? '^' : ''), rep: t.rep, seed: rng() };
}

/** Draw-key fragment: textured instances of every texture merge into ONE draw (they share an atlas). */
export const drawKeyPart = (it, m) => `${m.model ?? ''}|${it.tx ? 'tex' : ''}`;

/** Called once per draw after merging: builds the atlas tile list and the per-instance rtTex attribute. */
export function finalizeDraw(d) {
  if (!d.list.some(it => it.tx)) return {};
  const atlas = [...new Set(d.list.filter(it => it.tx).map(it => it.tx.key))].sort();
  const tex = new Float32Array(d.list.length * 4);
  d.list.forEach((it, i) => {
    const t = it.tx ?? { key: atlas[0], rep: [1, 1], seed: 0 };
    tex.set([atlas.indexOf(t.key), t.rep[0], t.rep[1], t.seed], i * 4);
  });
  return { atlas, tex };
}

/** Lint warnings about materials. */
export function materialWarnings(draws, W) {
  const trans = draws.filter(d => TRANSMISSIVE.has(d.mat.model));
  if (trans.length) {
    const n = trans.reduce((a, d) => a + d.count, 0);
    if (n > 5000) W.push(`${n} transmissive instances ([:${trans[0].mat.model}:]): transmission renders the scene an extra time and every instance refracts it. Consider [:pearl:] or % glass for crowds.`);
  }
  for (const d of draws) {
    if (d.atlas && (d.geom === 'dot' || d.geom.startsWith('emoji:'))) W.push(`Textures on ${d.geom === 'dot' ? '\. particles' : 'emoji'} are ignored (sprites draw their own pixels).`);
    if (d.atlas && d.atlas.length > ATLAS_LIMIT) W.push(`${d.atlas.length} textures in one atlas (limit ${ATLAS_LIMIT}); extra tiles wrap around.`);
    if (d.mat.model && d.mat.shader) W.push(`&${d.mat.shader} overrides [:${d.mat.model}:] on ${d.geom}.`);
  }
}

/** Fragment of `explain()` material description. */
export const explainMaterial = d => [d.mat.model && `[:${d.mat.model}:]`, d.atlas && `tex:${d.atlas.join('+')}`].filter(Boolean);

export { MATERIAL_MODELS };
