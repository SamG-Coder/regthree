// RegThree runtime, lights/shadows/cameras/environment part. Turns plan.stage (pure data from compile-lights.js)
// into three.js objects. runtime.js calls these hooks:
//
//   stageSetup(rt, plan, scene)   after the rig lights/background/ground/fog exist, before the instanced meshes
//   stageMesh(rt, mesh, d)        for every InstancedMesh (shadow flags + motion-aware depth materials)
//   stageCamera(rt, plan)         after the default camera is fitted, before controls and post FX
//   stageControls(rt, plan)       after the default controls
//   stageAfter(rt, plan)          at the very end of build()
//   stageFrame(rt, dt)            every frame, before rendering
//   stageRender(rt) -> bool       every frame; true = "I rendered it" (fisheye, split views)
//   stageResize(rt, w, h)         on resize
//   stageDispose(rt)              at the start of clearScene()
//
// Lights are not instances: there are at most 8, so their motions are evaluated on the CPU here, with the same
// formulas as the GPU motions in glsl.js. Everything that IS an instance keeps moving on the GPU — including in the
// shadow pass, thanks to customDepthMaterial / customDistanceMaterial that get the same motion injection.

import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { RectAreaLightHelper } from 'three/addons/helpers/RectAreaLightHelper.js';
import { LightProbeGenerator } from 'three/addons/lights/LightProbeGenerator.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { Water } from 'three/addons/objects/Water.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { TrackballControls } from 'three/addons/controls/TrackballControls.js';
import { FlyControls } from 'three/addons/controls/FlyControls.js';
import { FirstPersonControls } from 'three/addons/controls/FirstPersonControls.js';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { COMMON, motionGLSL } from '../glsl.js';
import { BEAM, ENV_GRADIENT, PANO } from '../glsl-lights.js';

const SHADOW_TYPES = { soft: THREE.PCFSoftShadowMap, pcf: THREE.PCFShadowMap, vsm: THREE.VSMShadowMap, basic: THREE.BasicShadowMap };
const TONES = { aces: THREE.ACESFilmicToneMapping, agx: THREE.AgXToneMapping, neutral: THREE.NeutralToneMapping, cineon: THREE.CineonToneMapping,
  reinhard: THREE.ReinhardToneMapping, linear: THREE.LinearToneMapping, none: THREE.NoToneMapping };
const SKIES = { // Sky.js parameters + a tint (the Sky shader has no color knob, so we add one)
  clear: { turbidity: 10, rayleigh: 3, mie: 0.005, g: 0.7, tint: [1, 1, 1] },
  hazy: { turbidity: 20, rayleigh: 1.5, mie: 0.02, g: 0.9, tint: [1, 0.97, 0.92] },
  mars: { turbidity: 18, rayleigh: 0.4, mie: 0.03, g: 0.95, tint: [1.7, 0.85, 0.45] },
  alien: { turbidity: 6, rayleigh: 4, mie: 0.01, g: 0.85, tint: [0.55, 1.5, 0.95] },
};
const ENVS = { // [top, horizon, bottom] (HDR-ish multipliers) + emissive "lamps" [color, intensity, [x,y,z], [sx,sy,sz]]
  studio: { g: ['#3a3a40', '#26262a', '#101012'], lamps: [['#ffffff', 8, [0, 9, 0], [8, 0.2, 8]], ['#ffffff', 5, [-9, 3, 3], [0.2, 6, 6]], ['#fff2e0', 4, [9, 2, -3], [0.2, 4, 6]]] },
  sunset: { g: ['#1b1035', '#ff7a59', '#2a1a3a'], m: 1.6, lamps: [['#ffb070', 30, [12, 1.2, -6], [2, 2, 2]]] },
  night: { g: ['#02030a', '#13254f', '#000000'], lamps: [['#cfe0ff', 12, [-6, 10, 6], [1.2, 1.2, 1.2]]] },
  neon: { g: ['#050008', '#100018', '#000000'], lamps: [['#ff2bd6', 10, [-8, 2, 0], [0.3, 8, 14]], ['#32d6ff', 10, [8, 2, 0], [0.3, 8, 14]], ['#ffd60a', 6, [0, 8, 0], [14, 0.2, 0.4]]] },
  forest: { g: ['#8cc8ff', '#5b7d45', '#2a3a1a'], m: 1.2, lamps: [['#fff1c0', 20, [5, 12, 4], [1.5, 1.5, 1.5]]] },
  void: { g: ['#000000', '#000000', '#000000'], lamps: [] },
};

const v3 = a => new THREE.Vector3(a[0], a[1], a[2]);
const srgb = (c, k = 1) => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace).multiplyScalar(k);
const hash1 = n => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };

/* ================================================================== setup */
export function stageSetup(rt, plan, scene) {
  const st = plan.stage, F = plan.flags, U = rt.U, r = rt.renderer;
  const { center, radius, min } = plan.bounds;
  const S = rt.stage = { st, plan, lights: [], helpers: [], beams: [], disposables: [], overlays: [], t0: 0, cubeTick: 0 };
  const C = v3(center), R = radius;

  // renderer: shadows, tone mapping, exposure (the renderer outlives builds, so always reset)
  r.shadowMap.enabled = !!st.shadow;
  r.shadowMap.type = SHADOW_TYPES[st.shadow] ?? THREE.PCFSoftShadowMap;
  r.toneMapping = TONES[st.tone ?? 'aces'];
  const useSky = st.sky !== false && (st.sky || st.time !== null || st.cycle);
  r.toneMappingExposure = st.exposure ?? (useSky ? 0.55 : 1);

  const { sun, hemi } = rt.rigLights;
  const hasOwn = st.lights.some(l => !l.neg && l.kind !== 'ambient' && l.kind !== 'probe');
  S.sunScale = (hasOwn ? 0.35 : 1) * (F.l ? 0 : 1);
  if (hasOwn) { sun.intensity *= 0.35; hemi.intensity *= 0.5; scene.environmentIntensity *= 0.6; } // your lights take the stage
  if (F.l) { // lights out: only your \p{…} lights (and glowing things) remain
    sun.visible = false; hemi.visible = false; scene.environmentIntensity = 0.04;
    U.rtSunColor.value.setScalar(0); U.rtSkyColor.value.multiplyScalar(0.08); U.rtGroundColor.value.multiplyScalar(0.08);
  }
  if (st.explicitShadow && sun.visible) fitSunShadow(sun, C, R);

  // environment presets (PMREM) and the e flag (show the environment as a blurred backdrop)
  if (st.env) {
    if (!st.env.preset) scene.environment = null;
    else if (st.env.preset !== 'room') {
      const tex = bakeEnv(r, st.env.preset, st.env.color);
      S.disposables.push(tex); scene.environment = tex;
    }
    if (st.env.preset && !F.l) scene.environmentIntensity = st.env.preset === 'void' ? 0 : 1;
  }
  if (F.e && scene.environment) {
    scene.background = scene.environment; scene.backgroundBlurriness = st.blur ?? 0.35; scene.backgroundIntensity = 1;
    if (rt.rigSky) rt.rigSky.visible = false;
  } else if (st.blur !== null && scene.environment) { scene.background = scene.environment; scene.backgroundBlurriness = st.blur; if (rt.rigSky) rt.rigSky.visible = false; }

  // physical sky (Sky.js) + time of day
  if (useSky) {
    const p = SKIES[st.sky || 'clear'];
    const sky = new Sky();
    sky.material.fragmentShader = sky.material.fragmentShader.replace('void main()', 'uniform vec3 r3Tint;\nvoid main()')
      .replace(/gl_FragColor = vec4\(\s*(\w+)\s*,\s*1\.0\s*\);/, 'gl_FragColor = vec4( $1 * r3Tint, 1.0 );');
    const u = sky.material.uniforms;
    u.r3Tint = { value: new THREE.Vector3(...p.tint) };
    u.turbidity.value = p.turbidity; u.rayleigh.value = p.rayleigh; u.mieCoefficient.value = p.mie; u.mieDirectionalG.value = p.g;
    sky.scale.setScalar(10000); sky.frustumCulled = false;
    scene.add(sky); scene.background = null;
    if (rt.rigSky) rt.rigSky.visible = false;
    S.sky = sky;
    S.skyScene = new THREE.Scene(); S.skyScene.add(new THREE.Mesh(sky.geometry, sky.material));
  } else if (st.sky === false && rt.rigSky) { rt.rigSky.visible = false; scene.background = new THREE.Color('#0b0d12'); }
  if (st.time !== null || st.cycle || S.sky) setTimeOfDay(rt, st.cycle ? 7 : st.time ?? 15);

  // fog
  if (st.fog) {
    const col = st.fog.color ? srgb(st.fog.color) : new THREE.Color(rt.U.rtFogColor.value);
    const k = 1 / (st.fog.scale || 1);
    if (!st.fog.type) { scene.fog = null; U.rtFogDensity.value = 0; }
    else if (st.fog.type === 'linear') { scene.fog = new THREE.Fog(col, R * 1.4 * k, R * 5 * k); U.rtFogDensity.value = 0.6 / (R * 2.5) * k; }
    else if (st.fog.type === 'soup') { const c = st.fog.color ? col : new THREE.Color('#8f9a3a'); scene.fog = new THREE.FogExp2(c, 2.4 / (R * 2.5) * k); U.rtFogDensity.value = scene.fog.density; U.rtFogColor.value.copy(c); }
    else { scene.fog = new THREE.FogExp2(col, 0.9 / (R * 2.5) * k); U.rtFogDensity.value = scene.fog.density; }
    if (scene.fog && st.fog.type !== 'soup') U.rtFogColor.value.copy(col);
    if (scene.fog && !scene.background?.isTexture && !S.sky) { // a fog bank: the background becomes the fog
      scene.background = scene.fog.color.clone();
      if (rt.rigSky) rt.rigSky.visible = false;
    }
  }

  // the lights themselves
  const bulbGeo = new THREE.SphereGeometry(1, 16, 10); S.disposables.push(bulbGeo);
  st.lights.forEach((l, i) => addLight(rt, S, scene, l, i, C, R, bulbGeo));

  // floors: mirror (Reflector), water (Water.js), or an invisible shadow catcher
  const floorY = min[1] - 0.5, size = Math.max(40, R * 6);
  if (st.mirror) {
    const dpr = r.getPixelRatio();
    const m = new Reflector(new THREE.CircleGeometry(size / 2, 64), { clipBias: 0.003, textureWidth: 1024 * dpr, textureHeight: 1024 * dpr, color: 0xa0a8b0 });
    m.rotation.x = -Math.PI / 2; m.position.set(center[0], floorY + (F.g ? 0.02 : 0), center[2]);
    m.userData.ownGeometry = true; S.mirror = m; scene.add(m);
  } else if (st.water) {
    const w = new Water(new THREE.PlaneGeometry(size * 2, size * 2), {
      textureWidth: 512, textureHeight: 512, waterNormals: waterNormals(S), sunDirection: U.rtSunDir.value.clone(),
      sunColor: 0xffffff, waterColor: 0x00303a, distortionScale: 3.7, fog: !!scene.fog, alpha: 1,
    });
    w.rotation.x = -Math.PI / 2; w.position.set(center[0], floorY, center[2]);
    w.material.uniforms.size.value = 10 / Math.max(1, R / 6);
    w.userData.ownGeometry = true; S.water = w; scene.add(w);
  } else if (st.shadow && !F.g && !plan.draws.some(d => d.bg)) {
    const c = new THREE.Mesh(new THREE.CircleGeometry(size / 2, 64).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.4 }));
    c.position.set(center[0], floorY, center[2]); c.receiveShadow = true; c.userData.ownGeometry = true; scene.add(c);
  }

  // cube-camera reflections: metals reflect the actual scene, refreshed every 4th frame
  if (st.reflect) {
    const crt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    S.reflect = { crt, cam: new THREE.CubeCamera(0.05, R * 30 + 500, crt), base: scene.environment };
    S.reflect.cam.position.copy(st.target ? v3(st.target.center) : C);
    scene.environment = crt.texture; S.disposables.push(crt);
  }
}

function fitSunShadow(light, C, R) {
  light.castShadow = true;
  const dir = light.position.clone().sub(light.target.position).normalize();
  light.position.copy(C).addScaledVector(dir, R * 3); light.target.position.copy(C);
  light.target.updateMatrixWorld();
  const cam = light.shadow.camera;
  cam.left = -R * 1.3; cam.right = R * 1.3; cam.top = R * 1.3; cam.bottom = -R * 1.3; cam.near = R * 0.5; cam.far = R * 6;
  cam.updateProjectionMatrix();
  light.shadow.mapSize.set(2048, 2048); light.shadow.bias = -0.0004; light.shadow.normalBias = 0.02 * Math.max(1, R / 10);
  light.shadow.radius = 4; light.shadow.blurSamples = 12;
  if (!light.target.parent) light.parent?.add(light.target);
}

function addLight(rt, S, scene, l, i, C, R, bulbGeo) {
  const sign = l.neg ? -1 : 1, s = l.scale, col = srgb(l.color), pos = v3(l.pos);
  const far = pos.distanceTo(C) < 0.5;
  let light;
  switch (l.kind) {
    case 'point': case 'candle':
      light = new THREE.PointLight(col, sign * (l.kind === 'candle' ? 1.6 : 3) * R * R * s, 0, 2);
      light.shadow.camera.near = 0.1; light.shadow.camera.far = R * 8; light.shadow.bias = -0.002; light.shadow.normalBias = 0.03;
      light.shadow.mapSize.set(1024, 1024);
      break;
    case 'spot': case 'disco': {
      if (far) pos.copy(C).add(new THREE.Vector3(R * 0.5, R * 1.6, R * 0.7));
      light = new THREE.SpotLight(col, sign * 7 * R * R * s, 0, l.kind === 'disco' ? Math.PI / 11 : Math.PI / 7, l.kind === 'disco' ? 0.25 : 0.5, 2);
      light.shadow.camera.near = 0.1; light.shadow.camera.far = R * 10; light.shadow.bias = -0.0005; light.shadow.normalBias = 0.02;
      light.shadow.mapSize.set(1024, 1024);
      light.target.position.copy(C); scene.add(light.target);
      if (l.glow || l.kind === 'disco') addBeam(S, scene, light, col);
      break;
    }
    case 'area': {
      RectAreaLightUniformsLib.init();
      const size = Math.max(1, R * 0.35) * s;
      if (far) pos.copy(C).add(new THREE.Vector3(-R * 0.8, R * 1.2, R * 0.8));
      light = new THREE.RectAreaLight(col, sign * 6, size, size * 0.6);
      break;
    }
    case 'hemi': light = new THREE.HemisphereLight(col, rt.U.rtGroundColor.value.clone(), sign * 1.2 * s); break;
    case 'ambient': light = new THREE.AmbientLight(col, sign * 0.6 * s); break;
    case 'probe': light = new THREE.LightProbe(undefined, sign * s); S.probe = light; break;
    case 'sun': case 'lightning': {
      const dir = far ? (l.kind === 'lightning' ? new THREE.Vector3(-0.3, 1, 0.2) : rt.rigLights.sun.position.clone()).normalize() : pos.clone().sub(C).normalize();
      light = new THREE.DirectionalLight(col, l.kind === 'lightning' ? 0 : sign * 2.5 * s);
      light.position.copy(dir); light.target.position.set(0, 0, 0);
      scene.add(light.target);
      if (l.cast) fitSunShadow(light, C, R); else { light.position.copy(C).addScaledVector(dir, R * 3); light.target.position.copy(C); }
      pos.copy(light.position);
      break;
    }
  }
  light.castShadow = !!l.cast && 'shadow' in light && !!light.shadow;
  if (light.isLight && 'position' in light && !['hemi', 'ambient', 'probe'].includes(l.kind)) light.position.copy(pos);
  if (l.kind === 'area') light.lookAt(C);
  scene.add(light);

  // something to look at: a bulb, a panel, a helper
  if (['point', 'candle', 'spot', 'disco'].includes(l.kind)) {
    const bulb = new THREE.Mesh(bulbGeo, new THREE.MeshBasicMaterial({ color: l.neg ? new THREE.Color(0) : col.clone().multiplyScalar(4), fog: false }));
    bulb.scale.setScalar(Math.max(0.1, R * 0.018) * Math.sqrt(s)); bulb.castShadow = false;
    light.add(bulb);
  }
  if (l.kind === 'area') { const h = new RectAreaLightHelper(light); light.add(h); }
  if (l.wire) {
    const H = { point: THREE.PointLightHelper, candle: THREE.PointLightHelper, spot: THREE.SpotLightHelper, disco: THREE.SpotLightHelper,
      sun: THREE.DirectionalLightHelper, lightning: THREE.DirectionalLightHelper, hemi: THREE.HemisphereLightHelper }[l.kind];
    if (H) { const h = H === THREE.SpotLightHelper ? new H(light) : new H(light, Math.max(0.5, R * 0.06)); scene.add(h); S.helpers.push(h); }
  }
  S.lights.push({ l, light, base: pos.clone(), intensity: light.intensity, color: col.clone(), id: i });
}

function addBeam(S, scene, light, col) {
  const geo = new THREE.ConeGeometry(1, 1, 32, 1, true).translate(0, -0.5, 0);
  const mat = new THREE.ShaderMaterial({ ...BEAM, uniforms: { color: { value: col.clone() }, strength: { value: 0.35 } },
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const beam = new THREE.Mesh(geo, mat); beam.frustumCulled = false; beam.userData.ownGeometry = true;
  scene.add(beam); S.beams.push({ beam, light });
}

function waterNormals(S) { // tileable procedural normal map, so Water.js needs no texture download
  const n = 256, data = new Uint8Array(n * n * 4), T = Math.PI * 2 / n;
  const h = (x, y) => Math.sin(x * T * 3 + Math.sin(y * T * 2) * 2) * 0.5 + Math.sin(y * T * 5 + x * T * 2) * 0.3 + Math.sin((x * 7 - y * 4) * T) * 0.2 + Math.sin((x * 13 + y * 11) * T) * 0.08;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = (h(x + 1, y) - h(x - 1, y)) * 4, dy = (h(x, y + 1) - h(x, y - 1)) * 4, l = Math.hypot(dx, dy, 1);
    data.set([(-dx / l * 0.5 + 0.5) * 255, (-dy / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255, 255], (y * n + x) * 4);
  }
  const t = new THREE.DataTexture(data, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true;
  S.disposables.push(t);
  return t;
}

function bakeEnv(renderer, preset, tint) {
  const P = ENVS[preset], k = tint ? srgb(tint) : new THREE.Color(1, 1, 1), m = P.m ?? 1;
  const scene = new THREE.Scene();
  const g = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({ ...ENV_GRADIENT, side: THREE.BackSide, depthWrite: false,
    uniforms: Object.fromEntries(['top', 'horizon', 'bottom'].map((n, i) => [n, { value: new THREE.Color(P.g[i]).multiply(k).multiplyScalar(m) }])) }));
  scene.add(g);
  for (const [c, I, p, sz] of P.lamps) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(...sz), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiply(k).multiplyScalar(I) }));
    lamp.position.set(...p); scene.add(lamp);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(scene, 0.02).texture;
  pm.dispose();
  scene.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  return tex;
}

/** Hour 0–24 -> sun direction, color, intensity. Night is moonlight. Drives the rig sun, Sky.js and shader uniforms. */
function setTimeOfDay(rt, hour) {
  const S = rt.stage, U = rt.U, sun = rt.rigLights.sun, hemi = rt.rigLights.hemi;
  const a = (hour - 6) / 12 * Math.PI, el = Math.sin(a);
  const sunDir = new THREE.Vector3(Math.cos(a) * 0.85, el, 0.45).normalize();
  const day = THREE.MathUtils.smoothstep(el, -0.08, 0.25);
  const moonDir = sunDir.clone().multiplyScalar(-1); moonDir.y = Math.abs(moonDir.y) + 0.3; moonDir.normalize();
  const dir = day > 0.02 ? sunDir : moonDir;
  const warm = new THREE.Color('#ff7a3a').lerp(new THREE.Color('#fff4e0'), THREE.MathUtils.smoothstep(el, 0, 0.5));
  const color = day > 0.02 ? warm : new THREE.Color('#8fa8ff');
  const intensity = (day > 0.02 ? 3 * day : 0.35) * S.sunScale;
  const C = sun.target.position, dist = sun.position.distanceTo(C) || 50;
  sun.position.copy(C).addScaledVector(dir, dist); sun.color.copy(color);
  sun.intensity = intensity;
  hemi.color.copy(new THREE.Color('#0d1530').lerp(new THREE.Color('#bfe0ff'), day));
  U.rtSunDir.value.copy(dir); U.rtSunColor.value.copy(color).multiplyScalar(intensity * 0.35);
  U.rtSkyColor.value.copy(hemi.color);
  if (rt.rigSky) rt.rigSky.material.uniforms.sunDir.value.copy(dir);
  if (S.sky) S.sky.material.uniforms.sunPosition.value.copy(sunDir);
  if (S.water) S.water.material.uniforms.sunDirection.value.copy(dir);
  S.hour = hour;
}

/* ================================================================== meshes */
const depthCache = new Map();
export function stageMesh(rt, mesh, d) {
  const st = rt.plan.stage;
  if (!st.shadow) return;
  const sprite = d.geom === 'dot' || d.geom.startsWith('emoji:');
  const additive = mesh.material.blending === THREE.AdditiveBlending;
  mesh.castShadow = !sprite && !additive && !d.bg && !d.mat.glass && d.shadow?.cast !== false;
  mesh.receiveShadow = !sprite && !mesh.material.isShaderMaterial && d.shadow?.receive !== false;
  if (mesh.castShadow && d.motions.length) { // the shadow must move exactly like the mesh: same GLSL in the depth pass
    mesh.customDepthMaterial = depthMaterial(rt, d.motions, false);
    mesh.customDistanceMaterial = depthMaterial(rt, d.motions, true);
  }
}
function depthMaterial(rt, motions, distance) {
  const motion = motionGLSL(motions);
  const key = (distance ? 'dist|' : 'depth|') + motion;
  if (depthCache.has(key) && depthCache.get(key).rt === rt) return depthCache.get(key).m;
  const m = distance ? new THREE.MeshDistanceMaterial() : new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, rt.U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${COMMON}\n${motion}`)
      .replace('#include <begin_vertex>', 'vec3 transformed = position;\n{ vec3 rtN = vec3(0.0, 1.0, 0.0); rtMotion(transformed, rtN); }\n#define instanceMatrix rtIM');
  };
  m.customProgramCacheKey = () => 'r3' + key;
  m.userData.r3shared = true;
  depthCache.set(key, { rt, m });
  return m;
}

/* ================================================================== cameras */
const ORTHO_DIRS = { ortho: null, iso: [1, 1, 1], top: [0, 1, 0.0001], front: [0, 0.0001, 1], side: [1, 0.0001, 0] };
export function stageCamera(rt, plan) {
  const st = plan.stage, F = plan.flags, S = rt.stage;
  const w = rt.container.clientWidth || 1, h = rt.container.clientHeight || 1;
  let C = rt.target.clone(), R = plan.bounds.radius;
  if (st.target) { C = v3(st.target.center); R = st.target.radius; }
  const persp = rt.camera;
  const dir = persp.position.clone().sub(rt.target).normalize();
  if (F.a && !st.fov) persp.fov = 32; // anamorphic: long lens
  if (st.fov) persp.fov = st.fov;
  const vh = THREE.MathUtils.degToRad(persp.fov / 2), hh = Math.atan(Math.tan(vh) * (w / h));
  const dist = R / Math.sin(Math.min(vh, hh)) * 1.08 / st.zoom;
  persp.position.copy(C).addScaledVector(dir, dist); persp.lookAt(C);
  persp.near = Math.max(0.02, dist / 300); persp.far = dist * 20 + R * 40 + 2000; persp.updateProjectionMatrix();
  rt.target = C; rt.camDist = dist;
  S.dir = dir; S.R = R; S.C = C; S.dist = dist; S.fov0 = persp.fov;

  if (st.camera in ORTHO_DIRS) {
    const half = R * 1.12 / st.zoom, d = ORTHO_DIRS[st.camera] ? v3(ORTHO_DIRS[st.camera]).normalize() : dir;
    const cam = new THREE.OrthographicCamera(-half * w / h, half * w / h, half, -half, 0.01, R * 40 + 2000);
    cam.userData.half = half;
    if (st.camera === 'top') cam.up.set(0, 0, -1);
    cam.position.copy(C).addScaledVector(d, Math.max(dist, R * 4)); cam.lookAt(C);
    rt.camera = cam; rt.camDist = Math.max(dist, R * 4);
  }
  if (['fisheye', 'panorama', 'planet'].includes(st.camera)) {
    const crt = new THREE.WebGLCubeRenderTarget(1024, { type: THREE.HalfFloatType });
    const cube = new THREE.CubeCamera(0.05, persp.far, crt);
    const mode = { fisheye: 0, panorama: 1, planet: 2 }[st.camera];
    const mat = new THREE.ShaderMaterial({ ...PANO, defines: { MODE: mode }, depthTest: false, depthWrite: false,
      uniforms: { cube: { value: crt.texture }, basis: { value: new THREE.Matrix3() }, aspect: { value: w / h }, fov: { value: THREE.MathUtils.degToRad(st.fov ?? 200) } } });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false;
    const qs = new THREE.Scene(); qs.add(quad);
    S.pano = { crt, cube, quad, qs, qc: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), mode };
    S.disposables.push(crt, quad.geometry, mat);
    if (mode === 2) { // tiny planet: stand in the middle of the scene, a little above the floor
      const { min, max } = plan.bounds;
      persp.position.set(C.x, min[1] + Math.max(R * 0.1, (max[1] - min[1]) * 1.5), C.z);
      rt.target = C.clone().setY(persp.position.y); rt.target.x += 0.01;
    }
  }
  if (st.view !== 'single') {
    const half = R * 1.15;
    const mk = (d, up) => { const c = new THREE.OrthographicCamera(-half, half, half, -half, 0.01, R * 40 + 2000); if (up) c.up.set(...up); c.position.copy(C).addScaledVector(v3(d).normalize(), R * 4); c.lookAt(C); c.userData.half = half; return c; };
    S.views = st.view === 'split'
      ? [{ cam: null, label: 'PERSP' }, { cam: mk([0, 1, 0.0001], [0, 0, -1]), label: 'TOP' }]
      : [{ cam: null, label: 'PERSP' }, { cam: mk([0, 1, 0.0001], [0, 0, -1]), label: 'TOP' }, { cam: mk([0, 0.0001, 1]), label: 'FRONT' }, { cam: mk([1, 0.0001, 0]), label: 'SIDE' }];
    for (const v of S.views) v.el = overlay(rt, S, { font: '11px ui-monospace,monospace', color: '#8fa', background: 'rgba(0,0,0,.45)', padding: '2px 6px', borderRadius: '4px' }, v.label);
  }
  if (F.a) { S.bars = [overlay(rt, S, { left: '0', right: '0', top: '0', background: '#000' }), overlay(rt, S, { left: '0', right: '0', bottom: '0', background: '#000' })]; }
  stageResize(rt, w, h);
}

function overlay(rt, S, style, text = '') {
  const el = document.createElement('div');
  Object.assign(el.style, { position: 'absolute', pointerEvents: 'none', zIndex: 2 }, style);
  el.textContent = text;
  if (getComputedStyle(rt.container).position === 'static') rt.container.style.position = 'relative';
  rt.container.appendChild(el); S.overlays.push(el);
  return el;
}

const ANIMATED = ['dolly', 'rail', 'drone'];
export function stageControls(rt, plan) {
  const st = plan.stage, S = rt.stage, dom = rt.renderer.domElement, cam = rt.camera;
  if (rt.controls) rt.controls.target.copy(rt.target);
  S.animated = ANIMATED.includes(st.camera) && !st.controls;
  if (S.animated && rt.controls) { rt.controls.dispose(); rt.controls = null; }
  if (!st.controls || st.controls === 'orbit' && rt.controls) return;
  rt.controls?.dispose(); rt.controls = null;
  const R = S.R, k = st.controls;
  let c;
  if (k === 'orbit' || k === 'map') { c = new (k === 'map' ? MapControls : OrbitControls)(cam, dom); c.target.copy(rt.target); c.enableDamping = true; c.autoRotate = !!plan.flags.y; }
  else if (k === 'trackball') { c = new TrackballControls(cam, dom); c.target.copy(rt.target); c.rotateSpeed = 3; c.handleResize?.(); }
  else if (k === 'fly') { c = new FlyControls(cam, dom); c.movementSpeed = R * 0.6; c.rollSpeed = 0.6; c.dragToLook = true; }
  else if (k === 'firstperson') { c = new FirstPersonControls(cam, dom); c.movementSpeed = R * 0.5; c.lookSpeed = 0.06; c.lookAt(rt.target); }
  else if (k === 'pointerlock') c = pointerLock(cam, dom, R);
  rt.controls = c;
}

function pointerLock(cam, dom, R) { // PointerLockControls + WASD (space/shift = up/down). Click the view to lock.
  const c = new PointerLockControls(cam, dom), keys = new Set();
  const down = e => { if (c.isLocked) keys.add(e.code); }, up = e => keys.delete(e.code), click = () => c.lock();
  window.addEventListener('keydown', down); window.addEventListener('keyup', up); dom.addEventListener('click', click);
  return {
    target: new THREE.Vector3(),
    update(dt) {
      const v = R * 0.6 * dt;
      if (keys.has('KeyW') || keys.has('ArrowUp')) c.moveForward(v);
      if (keys.has('KeyS') || keys.has('ArrowDown')) c.moveForward(-v);
      if (keys.has('KeyD') || keys.has('ArrowRight')) c.moveRight(v);
      if (keys.has('KeyA') || keys.has('ArrowLeft')) c.moveRight(-v);
      if (keys.has('Space')) cam.position.y += v;
      if (keys.has('ShiftLeft')) cam.position.y -= v;
    },
    dispose() { c.unlock?.(); c.dispose(); window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); dom.removeEventListener('click', click); },
  };
}

/* ================================================================== after build */
export function stageAfter(rt, plan) {
  const S = rt.stage, st = plan.stage;
  if (rt.groundMesh && st.shadow) rt.groundMesh.receiveShadow = true;
  if (rt.groundMesh && S.sky) rt.groundMesh.material.color.set('#8a8f80'); // daylight ground, so shadows show
  if (S.probe) { // bake a light probe from what the scene looks like right now, from its center
    const crt = new THREE.WebGLCubeRenderTarget(64);
    const cube = new THREE.CubeCamera(0.05, S.R * 30 + 500, crt);
    cube.position.copy(S.C); S.probe.visible = false;
    cube.update(rt.renderer, rt.scene);
    const L = S.lights.find(x => x.light === S.probe);
    const apply = p => { S.probe.sh.copy(p.sh); S.probe.intensity = L.intensity; S.probe.visible = true; crt.dispose(); };
    const res = LightProbeGenerator.fromCubeRenderTarget(rt.renderer, crt);
    if (res?.then) res.then(apply, () => crt.dispose()); else apply(res);
  }
}

/* ================================================================== per frame */
export function stageFrame(rt, dt) {
  const S = rt.stage; if (!S) return;
  const st = S.st, U = rt.U, t = U.rtTime.value;
  // lights: CPU twins of the GPU motions (≤ 8 lights, so this is ~free)
  for (const L of S.lights) animateLight(rt, L, t);
  for (const h of S.helpers) h.update?.();
  for (const { beam, light } of S.beams) {
    const from = light.getWorldPosition(new THREE.Vector3()), to = light.target.position, len = from.distanceTo(to) * 1.15;
    beam.position.copy(from);
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), to.clone().sub(from).normalize());
    beam.scale.set(Math.tan(light.angle) * len, len, Math.tan(light.angle) * len);
    beam.material.uniforms.color.value.copy(light.color);
    beam.material.uniforms.strength.value = 0.35 * Math.sign(light.intensity);
  }
  if (st.cycle) { // 24 hours in 60 seconds
    setTimeOfDay(rt, (7 + t * 0.4) % 24);
    if (S.sky && rt.scene.environment === S.skyEnv && t - (S.envT ?? -9) > 1.5) refreshSkyEnv(rt);
  }
  if (S.sky && !S.skyEnv && !st.env && !st.reflect) refreshSkyEnv(rt);
  if (S.water) S.water.material.uniforms.time.value = t * 0.6;
  if (S.reflect && (S.cubeTick++ % 4 === 0)) {
    const sc = rt.scene; sc.environment = S.reflect.base;
    S.reflect.cam.update(rt.renderer, sc);
    S.reflect.crt.texture.needsPMREMUpdate = true;
    sc.environment = S.reflect.crt.texture;
  }
  animateCamera(rt, t);
}

function refreshSkyEnv(rt) {
  const S = rt.stage;
  const pm = new THREE.PMREMGenerator(rt.renderer);
  const tex = pm.fromScene(S.skyScene, 0, 0.1, 20000).texture;
  pm.dispose();
  if (S.skyEnv) S.skyEnv.dispose();
  S.skyEnv = tex; rt.scene.environment = tex; rt.scene.environmentIntensity = rt.plan.flags.l ? 0.04 : 0.18; // the sun disc is in there: keep it gentle
  S.envT = rt.U.rtTime.value;
}

const LIGHT_LOCAL = new Set(['spin', 'tumble', 'pulse', 'blink', 'wobble']);
function animateLight(rt, L, t) {
  const { l, light, base, intensity, id } = L, U = rt.U, C = U.rtCenter.value, R = U.rtRadius.value;
  let off = new THREE.Vector3(), orb = 0, k = 1, aim = 0, tilt = 0;
  for (const m of l.motions) {
    const S = m.speed, o = base;
    switch (m.name) {
      case 'bob': off.y += Math.sin(t * S * 2 + id * 0.7 + o.x * 0.3) * 0.4 * Math.max(1, R / 8); break;
      case 'wave': off.y += Math.sin(o.x * 0.45 + t * S * 2) * Math.cos(o.z * 0.45 + t * S * 1.6) * 1.2; break;
      case 'orbit': orb += t * S * 0.3; break;
      case 'bounce': off.y += Math.abs(Math.sin(t * S * 3 + id * 0.9)) * 2; break;
      case 'fall': { const h = R * 2; off.y += h * 0.5 - ((t * S * 4 + hash1(id) * h) % h); break; }
      case 'rise': { const h = R * 2; off.y -= h * 0.5 - ((t * S * 4 + hash1(id) * h) % h); break; }
      case 'swarm': off.add(new THREE.Vector3(Math.sin(t * S * 1.3 + id * 1.7 + o.y), Math.sin(t * S * 1.7 + id * 2.3 + o.z), Math.cos(t * S * 1.1 + id * 1.1 + o.x)).multiplyScalar(1.5)); break;
      case 'shake': { const f = Math.floor(t * S * 30); off.add(new THREE.Vector3(hash1(id + f) - 0.5, hash1(id * 1.3 + f + 7) - 0.5, hash1(id * 1.7 + f + 3) - 0.5).multiplyScalar(0.3)); break; }
      case 'vortex': orb += t * S * 1.5 / (0.3 + Math.hypot(o.x - C.x, o.z - C.z) / R); break;
      case 'explode': { const q = (t * S * 0.25 + hash1(id) * 0.3) % 1; off.add(o.clone().sub(C).normalize().multiplyScalar(q * R * 1.2)); break; }
      case 'chase': { const d = U.rtMouse.value.clone().sub(o.clone().add(off)); off.addScaledVector(d, THREE.MathUtils.smoothstep(-d.length(), -U.rtMouseR.value * 3, 0) * 0.8 * Math.min(S, 1)); break; }
      case 'flee': { const d = o.clone().add(off).sub(U.rtMouse.value); d.y = 0; const Ln = d.length(); if (Ln > 1e-3) off.addScaledVector(d, Math.max(0, U.rtMouseR.value - Ln) * 1.5 * S / Ln); break; }
      case 'pulse': k *= 1 + 0.25 * Math.sin(t * S * 3 + id * 0.5); break;
      case 'blink': k *= 0.05 + 0.95 * THREE.MathUtils.smoothstep(Math.sin(t * S * 2 + id * 1.3), -0.3, 0.3); break;
      case 'spin': aim += t * S + id * 0.618; break;
      case 'tumble': aim += t * S * 1.3 + id; tilt += Math.sin(t * S * 1.1 + id) * 0.5; break;
      case 'wobble': aim += Math.sin(t * S * 4 + id) * 0.35; break;
    }
  }
  if (!light.isAmbientLight && !light.isHemisphereLight && !light.isLightProbe) {
    const p = base.clone().add(off).sub(C), c = Math.cos(orb), s = Math.sin(orb);
    light.position.set(c * p.x + s * p.z + C.x, p.y + C.y, -s * p.x + c * p.z + C.z);
    if (light.isDirectionalLight && light.castShadow) light.target.position.copy(C);
  }
  // spot aiming: spin/tumble/wobble sweep the target around the scene center; disco always sweeps
  if (light.isSpotLight) {
    if (l.kind === 'disco') { aim += t * 1.1 + id * 2.1; tilt += Math.sin(t * 0.7 + id) * 0.4; }
    const hasAim = l.motions.some(m => LIGHT_LOCAL.has(m.name) && m.name !== 'pulse' && m.name !== 'blink') || l.kind === 'disco';
    const rr = hasAim ? R * 0.55 : 0;
    light.target.position.set(C.x + Math.cos(aim) * rr, C.y + tilt * R * 0.3, C.z + Math.sin(aim) * rr);
  }
  if (light.isRectAreaLight && orb) light.lookAt(C);
  // personalities
  if (l.kind === 'candle') k *= 0.78 + 0.12 * Math.sin(t * 9 + id) + 0.1 * Math.sin(t * 23.7 + id * 3) * Math.sin(t * 5.3);
  if (l.kind === 'disco') light.color.setHSL((t * 0.15 + id * 0.27) % 1, 1, 0.55);
  if (l.kind === 'lightning') {
    const f = Math.floor(t * 14), strike = hash1(Math.floor(t * 0.7) + id * 13) > 0.55 && hash1(f + id) > 0.6 && (t * 0.7 % 1) < 0.25;
    k = strike ? 1 : 0; light.intensity = (l.neg ? -1 : 1) * 9 * l.scale * k;
    rt.scene.environmentIntensity = (rt.stage.envI ??= rt.scene.environmentIntensity) * (strike ? 3 : 1);
    return;
  }
  light.intensity = intensity * k;
}

function animateCamera(rt, t) {
  const S = rt.stage, st = S.st, cam = rt.camera, C = S.C, R = S.R;
  if (S.animated) {
    if (st.camera === 'dolly') { // the Vertigo shot: move in and out while the FOV keeps the subject the same size
      const W = 2 * S.dist * Math.tan(THREE.MathUtils.degToRad(S.fov0) / 2);
      const d = S.dist * Math.pow(2.2, Math.sin(t * 0.35));
      cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(W / (2 * d)));
      cam.position.copy(C).addScaledVector(S.dir, d); cam.near = Math.max(0.02, d / 300); cam.lookAt(C); cam.updateProjectionMatrix();
    } else if (st.camera === 'rail') { // a closed Catmull-Rom roller coaster around and through the scene
      if (!S.rail) S.rail = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => {
        const a = i / 9 * Math.PI * 2, r = R * (1.3 + 0.55 * Math.sin(i * 1.7));
        return new THREE.Vector3(C.x + Math.cos(a) * r, C.y + R * (0.15 + 0.45 * (0.5 + 0.5 * Math.sin(i * 2.3))), C.z + Math.sin(a) * r);
      }), true, 'centripetal');
      const u = (t / 40) % 1;
      cam.position.copy(S.rail.getPointAt(u));
      cam.lookAt(S.rail.getPointAt((u + 0.03) % 1).lerp(C, 0.6));
    } else if (st.camera === 'drone') {
      const a = t * 0.09, d = S.dist;
      cam.position.set(C.x + Math.sin(a) * d * 0.8, C.y + d * (0.3 + 0.25 * Math.sin(t * 0.13)) + Math.sin(t * 1.3) * R * 0.01, C.z + Math.cos(a) * d * 0.8);
      cam.lookAt(C.x, C.y + Math.sin(t * 0.21) * R * 0.1, C.z);
    }
  } else if (rt.plan.flags.a && !rt.controls && !rt.plan.flags.y && cam.isPerspectiveCamera && !S.pano) {
    // anamorphic: slow cinematic push-in with a little lateral drift
    const k = 0.5 - 0.5 * Math.cos(t * Math.PI * 2 / 30), yaw = 0.18 * Math.sin(t * 0.05);
    const dir = S.dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    cam.position.copy(C).addScaledVector(dir, S.dist * (1.12 - 0.2 * k)); cam.lookAt(C);
  }
  if (S.pano?.mode === 2 && !rt.controls) { // tiny planet slowly turns
    rt.target.set(cam.position.x + Math.cos(t * 0.1), cam.position.y, cam.position.z + Math.sin(t * 0.1));
    cam.lookAt(rt.target);
  }
}

/* ================================================================== rendering */
export function stageRender(rt) {
  const S = rt.stage; if (!S) return false;
  const r = rt.renderer, scene = rt.scene;
  if (S.pano) {
    const P = S.pano, cam = rt.camera;
    cam.updateMatrixWorld();
    P.cube.position.copy(cam.position);
    P.cube.update(r, scene);
    const basis = P.quad.material.uniforms.basis.value;
    if (P.mode === 0) basis.setFromMatrix4(cam.matrixWorld);
    else { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); const yaw = Math.atan2(-f.x, -f.z); basis.setFromMatrix4(new THREE.Matrix4().makeRotationY(yaw)); }
    r.render(P.qs, P.qc);
    return true;
  }
  if (S.views) {
    const w = rt.container.clientWidth || 1, h = rt.container.clientHeight || 1;
    r.setScissorTest(false); r.setClearColor(0x000000, 1); r.clear();
    r.setScissorTest(true);
    for (const v of S.views) {
      const [x, y, vw, vh] = v.rect;
      r.setViewport(x, y, vw, vh); r.setScissor(x, y, vw, vh);
      r.render(scene, v.cam ?? rt.camera);
    }
    r.setScissorTest(false); r.setViewport(0, 0, w, h);
    return true;
  }
  return false;
}

export function stageResize(rt, w, h) {
  const S = rt.stage; if (!S) return;
  const cam = rt.camera;
  let mainAspect = w / h;
  if (S.views) {
    const quad = S.views.length === 4, g = 2, cw = quad ? (w - g) / 2 : (w - g) / 2, ch = quad ? (h - g) / 2 : h;
    S.views.forEach((v, i) => {
      const col = i % 2, row = quad ? (i < 2 ? 1 : 0) : 0;
      v.rect = [col * (cw + g), row * (ch + g), cw, ch];
      Object.assign(v.el.style, { left: `${col * (cw + g) + 6}px`, top: `${(quad ? 1 - row : 0) * (ch + g) + 6}px` });
      if (v.cam) { const a = cw / ch, half = v.cam.userData.half; Object.assign(v.cam, { left: -half * a, right: half * a, top: half, bottom: -half }); v.cam.updateProjectionMatrix(); }
    });
    mainAspect = cw / ch;
  }
  if (cam.isOrthographicCamera && cam.userData.half) { const half = cam.userData.half; Object.assign(cam, { left: -half * mainAspect, right: half * mainAspect, top: half, bottom: -half }); }
  else cam.aspect = mainAspect;
  cam.updateProjectionMatrix();
  if (S.pano) S.pano.quad.material.uniforms.aspect.value = w / h;
  if (S.bars) { const bh = Math.max(0, (h - w / 2.39) / 2); for (const b of S.bars) b.style.height = `${bh}px`; }
  rt.controls?.handleResize?.();
}

export function stageDispose(rt) {
  const S = rt.stage; if (!S) return;
  for (const el of S.overlays) el.remove();
  for (const d of S.disposables) d.dispose?.();
  S.skyEnv?.dispose(); S.mirror?.dispose?.(); S.water?.material.uniforms.mirrorSampler?.value?.dispose?.();
  for (const h of S.helpers) h.dispose?.();
  rt.scene?.traverse(o => { if (o.isLight) o.dispose?.(); });
  if (rt.renderer) { rt.renderer.setScissorTest(false); }
  for (const [k, v] of depthCache) if (v.rt === rt) { v.m.dispose(); depthCache.delete(k); }
  rt.stage = null;
}
