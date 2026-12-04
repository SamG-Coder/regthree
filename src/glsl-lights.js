// GLSL for lights, cameras and environments. Strings only, no three.js import.

/** Fake volumetric spotlight beam: an open cone, additive, fading from the bulb to the floor. */
export const BEAM = {
  vertexShader: /* glsl */`
varying float vK; varying vec3 vN, vW;
void main() {
  vK = -position.y;                      // 0 at the bulb, 1 at the far end
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
  fragmentShader: /* glsl */`
uniform vec3 color; uniform float strength;
varying float vK; varying vec3 vN, vW;
void main() {
  vec3 V = normalize(cameraPosition - vW);
  float edge = pow(abs(dot(normalize(vN), V)), 1.5);
  float a = pow(1.0 - clamp(vK, 0.0, 1.0), 1.6) * edge * strength;
  gl_FragColor = vec4(color * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
};

/** Gradient sphere used to bake the \p{Env=…} presets into a PMREM. Colors may exceed 1 (it is HDR). */
export const ENV_GRADIENT = {
  vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform vec3 top, horizon, bottom; varying vec3 vDir;
void main() { float h = normalize(vDir).y; vec3 c = h > 0.0 ? mix(horizon, top, pow(h, 0.5)) : mix(horizon, bottom, pow(-h, 0.35)); gl_FragColor = vec4(c, 1.0); }`,
};

/** Cube-map reprojection for \p{Camera=Fisheye|Panorama|Planet}. MODE 0 fisheye, 1 equirect, 2 tiny planet. */
export const PANO = {
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */`
uniform samplerCube cube; uniform mat3 basis; uniform float aspect; uniform float fov;
varying vec2 vUv;
void main() {
  vec2 p = (vUv * 2.0 - 1.0) * vec2(aspect, 1.0);
  float r = length(p); vec2 q = r > 1e-5 ? p / r : vec2(0.0);
  vec3 d;
#if MODE == 0
  float th = r * fov * 0.5;              // equidistant fisheye: angle grows linearly with radius
  if (th > 3.14159) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  d = vec3(sin(th) * q, -cos(th));
#elif MODE == 1
  float lon = (vUv.x * 2.0 - 1.0) * 3.14159265, lat = (vUv.y - 0.5) * 3.14159265;
  d = vec3(sin(lon) * cos(lat), sin(lat), -cos(lon) * cos(lat));
#else
  float ph = 2.0 * atan(r * 1.25);       // stereographic projection from the nadir: a tiny planet
  d = vec3(sin(ph) * q.x, -cos(ph), -sin(ph) * q.y);
#endif
  gl_FragColor = vec4(textureCube(cube, basis * d).rgb, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
};
