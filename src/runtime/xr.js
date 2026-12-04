// WebXR: (*VR) and (*AR). Uses three's VRButton / ARButton, which already degrade gracefully ("VR NOT SUPPORTED",
// "WEBXR NOT AVAILABLE"). While a session runs, the whole scene is shrunk into a 1.5 m diorama in front of you,
// the post-processing composer is bypassed (it cannot render stereo), and in AR the sky is removed.
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { ARButton } from 'three/addons/webxr/ARButton.js';

export function startXR(rt, xr, scene, plan) {
  const r = rt.renderer;
  r.xr.enabled = true;
  const holders = [];
  const kinds = ['vr', 'ar'].filter(k => xr[k] !== undefined);
  kinds.forEach((k, i) => {
    const holder = document.createElement('div'); // the buttons position themselves absolutely inside this box
    Object.assign(holder.style, { position: 'absolute', bottom: '0', height: '70px', left: `${(i * 100) / kinds.length}%`, width: `${100 / kinds.length}%`, zIndex: 2 });
    holder.appendChild(k === 'vr' ? VRButton.createButton(r) : ARButton.createButton(r));
    if (getComputedStyle(rt.container).position === 'static') rt.container.style.position = 'relative';
    rt.container.appendChild(holder); holders.push(holder);
  });

  let saved = null;
  const start = () => {
    const session = r.xr.getSession();
    const ar = session?.environmentBlendMode && session.environmentBlendMode !== 'opaque';
    const { center: c, radius } = plan.bounds, s = 1.5 / radius;
    saved = { bg: scene.background, hidden: [] };
    scene.scale.setScalar(s);
    scene.position.set(-c[0] * s, (ar ? -0.4 : 1.0) - c[1] * s, (ar ? -1.2 : -1.5) - c[2] * s);
    scene.traverse(o => { if (o !== scene && (o.isPoints || o.renderOrder === -1) && o.visible) { o.visible = false; saved.hidden.push(o); } }); // sky dome + stars follow the camera: not in a diorama
    scene.background = ar ? null : saved.bg ?? null;
  };
  const end = () => {
    if (!saved) return;
    scene.scale.setScalar(1); scene.position.set(0, 0, 0);
    for (const o of saved.hidden) o.visible = true;
    scene.background = saved.bg; saved = null;
  };
  r.xr.addEventListener('sessionstart', start);
  r.xr.addEventListener('sessionend', end);
  return {
    dispose() {
      r.xr.removeEventListener('sessionstart', start); r.xr.removeEventListener('sessionend', end);
      r.xr.getSession()?.end().catch(() => {});
      end(); for (const h of holders) h.remove();
      r.xr.enabled = false;
    },
  };
}
