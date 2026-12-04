// RegThree runtime — turns a compiled plan into a live three.js scene.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { TeapotGeometry } from 'three/addons/geometries/TeapotGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { compile } from './compile.js';
import { COMMON, motionGLSL, presetShaders, spriteShaders, SKY, POST } from './glsl.js';
import { EXTRA_GEOMS, buildCurveObject } from './runtime/geometry.js'; // --- geometry additions
import * as MATS from './runtime/materials.js'; // materials additions
import * as Stage from './runtime/lights.js'; // lights, shadows, cameras, environment

const RIGS = {
  studio: { bg: '#0b0d12', sky: '#bcd0ff', ground: '#25252e', sun: '#ffffff', sunI: 2.2, dir: [5, 10, 7], env: 0.5, fog: '#0b0d12' },
  day: { dome: ['#2f6fd6', '#cfe8ff', '#9fb6c9'], sky: '#bfe0ff', ground: '#6b6255', sun: '#fff1d6', sunI: 3.0, dir: [0.4, 1, 0.3], env: 0.8, fog: '#cfe8ff' },
  dusk: { dome: ['#1b1035', '#ff7a59', '#2a1a3a'], sky: '#ff9f80', ground: '#2a1a3a', sun: '#ff9a5a', sunI: 2.6, dir: [1, 0.18, -0.6], env: 0.5, fog: '#c0607a' },
  night: { dome: ['#02030a', '#13254f', '#02030a'], sky: '#3050a0', ground: '#05060a', sun: '#9fb7ff', sunI: 1.0, dir: [-0.4, 0.8, 0.3], env: 0.25, fog: '#0d1b3a', stars: true },
};

/* ------------------------------------------------------------ geometry factory (cached: one per shape+detail) */
function normalizeGeo(g) {
  g.center(); g.computeBoundingBox();
  const b = g.boundingBox, m = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
  g.scale(1 / m, 1 / m, 1 / m); g.computeVertexNormals();
  return g;
}
function extrude(shape, hi, depth = 0.35) {
  return normalizeGeo(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: hi ? 3 : 1, curveSegments: hi ? 16 : 5 }));
}
function polyShape(pts) { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s; }
const GEOMS = {
  box: () => new THREE.BoxGeometry(1, 1, 1),
  sphere: hi => new THREE.SphereGeometry(0.5, hi ? 32 : 10, hi ? 20 : 6),
  cylinder: hi => new THREE.CylinderGeometry(0.4, 0.4, 1, hi ? 32 : 8),
  cone: hi => new THREE.ConeGeometry(0.5, 1, hi ? 32 : 8),
  pyramid: () => new THREE.ConeGeometry(0.6, 1, 4),
  torus: hi => new THREE.TorusGeometry(0.38, 0.14, hi ? 16 : 8, hi ? 48 : 12),
  knot: hi => new THREE.TorusKnotGeometry(0.32, 0.1, hi ? 128 : 48, hi ? 16 : 6),
  ico: () => new THREE.IcosahedronGeometry(0.55, 0),
  dodeca: () => new THREE.DodecahedronGeometry(0.55, 0),
  octa: () => new THREE.OctahedronGeometry(0.6, 0),
  plane: () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
  capsule: hi => new THREE.CapsuleGeometry(0.28, 0.44, hi ? 8 : 3, hi ? 16 : 8),
  teapot: hi => normalizeGeo(new TeapotGeometry(0.5, hi ? 8 : 3)),
  heart: hi => {
    const s = new THREE.Shape();
    s.moveTo(5, 5); s.bezierCurveTo(5, 5, 4, 0, 0, 0); s.bezierCurveTo(-6, 0, -6, 7, -6, 7);
    s.bezierCurveTo(-6, 11, -3, 15.4, 5, 19); s.bezierCurveTo(12, 15.4, 16, 11, 16, 7);
    s.bezierCurveTo(16, 7, 16, 0, 10, 0); s.bezierCurveTo(7, 0, 5, 5, 5, 5);
    return extrude(s, hi, 6).rotateZ(Math.PI);
  },
  star: hi => extrude(polyShape(Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 0.45 : 1, a = i / 10 * Math.PI * 2 + Math.PI / 2; return [Math.cos(a) * r, Math.sin(a) * r]; })), hi),
  gear: hi => {
    const pts = [];
    for (let i = 0; i < 12; i++) for (let k = 0; k < 4; k++) {
      const a = (i + k / 4) / 12 * Math.PI * 2, r = k === 1 || k === 2 ? 1 : 0.8; pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    const s = polyShape(pts); const h = new THREE.Path(); h.absarc(0, 0, 0.3, 0, Math.PI * 2, true); s.holes.push(h);
    return extrude(s, hi, 0.3);
  },
  ring: hi => { const s = new THREE.Shape(); s.absarc(0, 0, 1, 0, Math.PI * 2); const h = new THREE.Path(); h.absarc(0, 0, 0.7, 0, Math.PI * 2, true); s.holes.push(h); return extrude(s, hi, 0.25).rotateX(-Math.PI / 2); },
  cross: hi => extrude(polyShape([[-0.3, 1], [0.3, 1], [0.3, 0.3], [1, 0.3], [1, -0.3], [0.3, -0.3], [0.3, -1], [-0.3, -1], [-0.3, -0.3], [-1, -0.3], [-1, 0.3], [-0.3, 0.3]]), hi),
  water: () => new THREE.PlaneGeometry(80, 80, 200, 200).rotateX(-Math.PI / 2),
  terrain: () => new THREE.PlaneGeometry(80, 80, 256, 256).rotateX(-Math.PI / 2),
  dot: () => new THREE.PlaneGeometry(1, 1),
  emoji: () => new THREE.PlaneGeometry(1, 1),
};

Object.assign(GEOMS, EXTRA_GEOMS); // --- geometry additions: \N{…} named geometries

function emojiTexture(hex) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.font = '100px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String.fromCodePoint(parseInt(hex, 16)), 64, 72);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export class RegThree {
  constructor(container, { onStats } = {}) {
    this.container = container;
    this.onStats = onStats;
    this.geoCache = new Map();
    this.texCache = new Map();
    this.U = {
      rtTime: { value: 0 }, rtSunDir: { value: new THREE.Vector3(0, 1, 0) }, rtSunColor: { value: new THREE.Color() },
      rtSkyColor: { value: new THREE.Color() }, rtGroundColor: { value: new THREE.Color() }, rtFogColor: { value: new THREE.Color() },
      rtFogDensity: { value: 0 }, rtMouse: { value: new THREE.Vector3(1e5, 1e5, 1e5) }, rtClick: { value: new THREE.Vector3(1e5, 1e5, 1e5) },
      rtCenter: { value: new THREE.Vector3() }, rtMouseR: { value: 4 }, rtClickT: { value: -1e3 }, rtRadius: { value: 10 },
    };
    this.clock = new THREE.Clock();
    this.time = 0;
    this.raycaster = new THREE.Raycaster();
    this.pointerPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._onMove = e => this.pointer(e, false);
    this._onDown = e => this.pointer(e, true);
    this._onLeave = () => this.U.rtMouse.value.set(1e5, 1e5, 1e5);
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
  }

  /** Compile and show a program. Throws RegThreeError on bad input (the previous scene keeps running). */
  run(source) {
    const plan = compile(source);
    this.build(plan);
    return plan;
  }

  ensureRenderer(flags) {
    const aa = !!flags.u;
    if (this.renderer && this.renderer._r3aa === aa) return;
    if (this.renderer) { this.renderer.setAnimationLoop(null); this.renderer.dispose(); this.renderer.domElement.remove(); this.envTex?.dispose(); }
    const r = new THREE.WebGLRenderer({ antialias: aa, powerPreference: 'high-performance' });
    r._r3aa = aa;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.outputColorSpace = THREE.SRGBColorSpace;
    this.container.appendChild(r.domElement);
    r.domElement.style.display = 'block';
    r.domElement.addEventListener('pointermove', this._onMove);
    r.domElement.addEventListener('pointerdown', this._onDown);
    r.domElement.addEventListener('pointerleave', this._onLeave);
    const pm = new THREE.PMREMGenerator(r);
    this.envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.renderer = r;
    r.setAnimationLoop(() => this.frame());
  }

  geometry(geom, detail) {
    const base = geom.startsWith('emoji:') ? 'emoji' : geom;
    const key = base + ':' + detail;
    if (!this.geoCache.has(key)) this.geoCache.set(key, GEOMS[base](detail === 'hi'));
    return this.geoCache.get(key);
  }

  material(d) {
    const U = this.U;
    const shared = { rtTime: U.rtTime, rtSunDir: U.rtSunDir, rtSunColor: U.rtSunColor, rtSkyColor: U.rtSkyColor, rtGroundColor: U.rtGroundColor,
      rtFogColor: U.rtFogColor, rtFogDensity: U.rtFogDensity, rtMouse: U.rtMouse, rtClick: U.rtClick, rtCenter: U.rtCenter,
      rtMouseR: U.rtMouseR, rtClickT: U.rtClickT, rtRadius: U.rtRadius };
    const own = MATS.materialFor(this, d, shared); if (own) return own; // materials additions: [:model:], textures, extra &shaders
    if (d.geom === 'dot' || d.geom.startsWith('emoji:')) {
      const emoji = d.geom !== 'dot';
      const sh = spriteShaders(emoji ? 'emoji' : 'dot', d.motions);
      let map = null;
      if (emoji) { const hex = d.geom.slice(6); if (!this.texCache.has(hex)) this.texCache.set(hex, emojiTexture(hex)); map = this.texCache.get(hex); }
      return new THREE.ShaderMaterial({ ...sh, uniforms: { ...shared, map: { value: map } }, transparent: !emoji,
        blending: emoji ? THREE.NormalBlending : THREE.AdditiveBlending, depthWrite: emoji });
    }
    if (d.mat.shader) {
      const sh = presetShaders(d.mat.shader, d.motions);
      return new THREE.ShaderMaterial({ vertexShader: sh.vertexShader, fragmentShader: sh.fragmentShader, uniforms: shared,
        wireframe: d.mat.wire, transparent: sh.additive, blending: sh.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        depthWrite: !sh.additive, side: sh.additive ? THREE.DoubleSide : THREE.FrontSide });
    }
    // Standard PBR material + shader surgery: motions are injected into three's own vertex shader.
    const m = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: d.mat.metal ? 0.18 : 0.55, metalness: d.mat.metal ? 1 : 0.05, wireframe: d.mat.wire,
      flatShading: d.mat.flat, transparent: d.mat.glass, opacity: d.mat.glass ? 0.35 : 1, depthWrite: !d.mat.glass,
      envMapIntensity: d.mat.metal ? 1.2 : 0.6,
    });
    const motion = motionGLSL(d.motions);
    m.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, shared);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${COMMON}\n${motion}`)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 rtP = position;\nrtMotion(rtP, objectNormal);\n#define instanceMatrix rtIM')
        .replace('#include <begin_vertex>', 'vec3 transformed = rtP;');
      if (d.mat.glow || d.mat.wire) shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\n#ifdef USE_COLOR\n totalEmissiveRadiance += vColor.rgb * ${d.mat.glow ? '1.1' : '0.5'};\n#endif`);
    };
    m.customProgramCacheKey = () => `${motion}|${d.mat.glow}|${d.mat.wire}`;
    return m;
  }

  clearScene() {
    if (!this.scene) return;
    Stage.stageDispose(this);
    this.scene.traverse(o => {
      if (o.isInstancedMesh) { o.dispose(); MATS.release(o); }
      if (o.material && !o.userData.keepMaterial) o.material.dispose();
      if (o.geometry && o.userData.ownGeometry) o.geometry.dispose();
    });
    this.controls?.dispose(); this.controls = null;
    this.composer?.dispose(); this.composer = null;
    this.hud?.remove(); this.hud = null;
  }

  build(plan) {
    const F = plan.flags;
    this.ensureRenderer(F);
    this.clearScene();
    this.plan = plan;
    const U = this.U;
    const rig = RIGS[plan.rig];
    const scene = new THREE.Scene();
    this.scene = scene;
    scene.environment = this.envTex;
    scene.environmentIntensity = rig.env;
    const { center, radius, min } = plan.bounds;
    U.rtCenter.value.fromArray(center); U.rtRadius.value = radius; U.rtMouseR.value = Math.max(2, radius * 0.3);
    this.pointerPlane.constant = -center[1];

    // lights
    const sunDir = new THREE.Vector3(...rig.dir).normalize();
    const sun = new THREE.DirectionalLight(rig.sun, rig.sunI); sun.position.copy(sunDir).multiplyScalar(50);
    const hemi = new THREE.HemisphereLight(rig.sky, rig.ground, 0.9);
    scene.add(sun, hemi);
    this.rigLights = { sun, hemi }; this.rigSky = null; this.groundMesh = null;
    U.rtSunDir.value.copy(sunDir); U.rtSunColor.value.set(rig.sun).multiplyScalar(rig.sunI * 0.35);
    U.rtSkyColor.value.set(rig.sky); U.rtGroundColor.value.set(rig.ground);

    // background
    if (rig.dome) {
      const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
        ...SKY, side: THREE.BackSide, depthWrite: false, uniforms: {
          top: { value: new THREE.Color(rig.dome[0]) }, horizon: { value: new THREE.Color(rig.dome[1]) }, bottom: { value: new THREE.Color(rig.dome[2]) },
          sunDir: { value: sunDir }, sunColor: { value: new THREE.Color(rig.sun) } } }));
      sky.userData.ownGeometry = true; sky.frustumCulled = false; sky.renderOrder = -1;
      sky.onBeforeRender = (r, s, cam) => sky.position.copy(cam.position);
      sky.scale.setScalar(1000);
      scene.add(sky); this.rigSky = sky;
    } else scene.background = new THREE.Color(rig.bg);

    if (F.s || rig.stars) {
      const n = 4000, pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
        pos.set([Math.cos(a) * r * 800, Math.abs(u) * 800 * (rig.dome ? 1 : Math.sign(u)), Math.sin(a) * r * 800], i * 3);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, color: 0xffffff, fog: false }));
      stars.userData.ownGeometry = true; stars.frustumCulled = false;
      stars.onBeforeRender = (r, s, cam) => stars.position.copy(cam.position);
      scene.add(stars);
    }

    if (F.g) {
      const y = min[1] - 0.5, size = Math.max(40, radius * 6);
      const ground = new THREE.Mesh(new THREE.CircleGeometry(size / 2, 64).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: plan.rig === 'day' ? '#8a8f80' : '#15161c', roughness: 0.95 }));
      ground.position.set(center[0], y, center[2]); ground.userData.ownGeometry = true;
      const grid = new THREE.GridHelper(size, Math.round(size / 2), 0x888899, 0x444455);
      grid.material.transparent = true; grid.material.opacity = 0.35; grid.position.set(center[0], y + 0.01, center[2]);
      grid.userData.ownGeometry = true;
      scene.add(ground, grid); this.groundMesh = ground;
    }

    const fogColor = new THREE.Color(rig.fog);
    U.rtFogColor.value.copy(fogColor);
    U.rtFogDensity.value = F.m ? 0.9 / (radius * 2.5) : 0;
    if (F.m) scene.fog = new THREE.FogExp2(fogColor, U.rtFogDensity.value);
    Stage.stageSetup(this, plan, scene);

    // the scene itself: one InstancedMesh per draw
    const col = new THREE.Color();
    for (const d of plan.draws) {
      if (d.curves) { scene.add(buildCurveObject(d, this)); continue; } // --- geometry additions: (?>…) tubes, (?|…) lines
      const mesh = new THREE.InstancedMesh(MATS.geometryFor(this.geometry(d.geom, d.detail), d), this.material(d), d.count);
      mesh.instanceMatrix.array.set(d.matrices);
      mesh.instanceMatrix.needsUpdate = true;
      const lin = new Float32Array(d.count * 3);
      for (let i = 0; i < d.count; i++) { col.setRGB(d.colors[i * 3], d.colors[i * 3 + 1], d.colors[i * 3 + 2], THREE.SRGBColorSpace); lin.set([col.r, col.g, col.b], i * 3); }
      mesh.instanceColor = new THREE.InstancedBufferAttribute(lin, 3);
      // motions move vertices on the GPU, so CPU bounds are a lie: skip culling for animated draws
      if (d.motions.length || d.bg || d.mat.shader) mesh.frustumCulled = false;
      else mesh.computeBoundingSphere();
      Stage.stageMesh(this, mesh, d);
      scene.add(mesh);
    }

    // camera
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    let cam = new THREE.PerspectiveCamera(50, w / h, 0.05, 5000);
    const vh = THREE.MathUtils.degToRad(25), hh = Math.atan(Math.tan(vh) * (w / h));
    const dist = radius / Math.sin(Math.min(vh, hh)) * 1.08; // fit the bounding sphere in the narrower FOV
    const c = new THREE.Vector3(...center);
    cam.position.copy(c).add(new THREE.Vector3(1, 0.7, 1.4).normalize().multiplyScalar(dist));
    cam.near = Math.max(0.05, dist / 200); cam.far = dist * 20 + 2000; cam.lookAt(c); cam.updateProjectionMatrix();
    this.camera = cam; this.target = c; this.camDist = dist;
    Stage.stageCamera(this, plan); cam = this.camera;
    if (F.i) {
      this.controls = new OrbitControls(cam, this.renderer.domElement);
      this.controls.target.copy(this.target); this.controls.enableDamping = true;
      this.controls.autoRotate = !!F.y; this.controls.autoRotateSpeed = 1.2;
    }
    Stage.stageControls(this, plan);

    // post FX
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, F.u ? 2 : 1.5));
    const fx = ['v', 'k', 'p', 't', 'c', 'o'].filter(k => F[k]);
    if (F.u || fx.length) {
      const comp = new EffectComposer(this.renderer);
      comp.addPass(new RenderPass(scene, cam));
      if (F.u) comp.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), 0.55, 0.4, 0.85));
      if (fx.length) {
        const pass = new ShaderPass({ uniforms: { tDiffuse: { value: null }, time: { value: 0 }, res: { value: new THREE.Vector2(w, h) } }, ...POST });
        const names = { v: 'VAPOR', k: 'KALEIDO', p: 'PIXEL', t: 'TRIP', c: 'CRT', o: 'OUTLINE' };
        pass.material.defines = Object.fromEntries(fx.map(k => [names[k], '']));
        comp.addPass(pass); this.fxPass = pass;
      } else this.fxPass = null;
      comp.addPass(new OutputPass());
      this.composer = comp;
    }

    if (F.d) {
      this.hud = document.createElement('div');
      Object.assign(this.hud.style, { position: 'absolute', left: '8px', top: '8px', font: '12px ui-monospace,monospace', color: '#9f9',
        background: 'rgba(0,0,0,.55)', padding: '6px 8px', borderRadius: '6px', pointerEvents: 'none', whiteSpace: 'pre' });
      if (getComputedStyle(this.container).position === 'static') this.container.style.position = 'relative';
      this.container.appendChild(this.hud);
    }
    this.frames = 0; this.fpsT = performance.now();
    this.resize();
    Stage.stageAfter(this, plan);
  }

  pointer(e, click) {
    if (!this.camera) return;
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.pointerPlane, hit)) return;
    this.U.rtMouse.value.copy(hit);
    if (click) { this.U.rtClick.value.copy(hit); this.U.rtClickT.value = this.U.rtTime.value; }
  }

  resize() {
    if (!this.renderer || !this.camera) return;
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    if (this.fxPass) this.fxPass.uniforms.res.value.set(w * this.renderer.getPixelRatio(), h * this.renderer.getPixelRatio());
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    Stage.stageResize(this, w, h);
  }

  frame() {
    if (!this.scene || !this.camera) return;
    const dt = Math.min(this.clock.getDelta(), 0.1);
    this.time += dt * (this.plan.flags.h ? 3 : 1);
    this.U.rtTime.value = this.time;
    if (this.controls) this.controls.update(dt);
    else if (this.plan.flags.y) {
      const a = this.time * 0.15, c = this.target, d = this.camDist;
      this.camera.position.set(c.x + Math.sin(a) * d * 0.83, c.y + d * 0.45, c.z + Math.cos(a) * d * 0.83);
      this.camera.lookAt(c);
    }
    if (this.fxPass) this.fxPass.uniforms.time.value = this.time;
    Stage.stageFrame(this, dt);
    if (Stage.stageRender(this)) { /* fisheye / split views rendered it */ }
    else if (this.composer) this.composer.render(dt); else this.renderer.render(this.scene, this.camera);
    this.frames++;
    const now = performance.now();
    if (now - this.fpsT > 500) {
      const fps = this.frames * 1000 / (now - this.fpsT); this.frames = 0; this.fpsT = now;
      const info = this.renderer.info.render, s = this.plan.stats;
      const stats = { fps, calls: info.calls, triangles: info.triangles, instances: s.instances, draws: s.draws };
      if (this.hud) this.hud.textContent = `fps ${fps.toFixed(0)}\ncalls ${info.calls}\ntris ${info.triangles.toLocaleString()}\ninstances ${s.instances.toLocaleString()}`;
      this.onStats?.(stats);
    }
  }

  dispose() {
    this.clearScene();
    this.renderer?.setAnimationLoop(null);
    for (const g of this.geoCache.values()) g.dispose();
    for (const t of this.texCache.values()) t.dispose();
    this.envTex?.dispose();
    this.renderer?.dispose(); this.renderer?.domElement.remove();
    this.resizeObs.disconnect();
  }
}
