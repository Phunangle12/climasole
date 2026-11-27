/* =========================================================
   Hiệu ứng hạt trên GPU (tất định):
   - AirFlow: hơi ẩm/không khí bốc lên qua các lỗ của lớp AIR.
   - Droplets: giọt nước rơi xuống lớp DRY rồi loang ra (tiếp nhận → phân bố).
   ========================================================= */
import * as THREE from 'three';
import { mulberry32 } from '../utils.js';

const rgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

const SIZE_CHUNK = /* glsl */ `
  gl_PointSize = size * uScale * projectionMatrix[1][1] * uViewportH * 0.5 / -mv.z;
`;

const AIR_VERT = /* glsl */ `
  attribute float aSeed;
  attribute float aSpeed;
  uniform float uTime;
  uniform float uAmount;
  uniform float uHeight;
  uniform float uSize;
  uniform float uScale;
  uniform float uViewportH;
  varying float vAlpha;
  void main() {
    float life = fract(uTime * aSpeed + aSeed);
    vec3 p = position;
    // Bốc lên khỏi lỗ, rồi luồn ra hai bên mép và về phía mũi (thoát qua khoảng rỗng)
    p.y += min(life * 1.8, 1.0) * uHeight + life * 0.12;
    float outward = smoothstep(0.3, 1.0, life);
    p.z += sign(position.z + 0.0001) * outward * 0.85 + cos(life * 4.0 + aSeed * 17.0) * 0.05;
    p.x += outward * 0.45 + sin(life * 5.0 + aSeed * 31.0) * 0.06;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float size = uSize * (1.0 - life * 0.35);
    ${SIZE_CHUNK}
    vAlpha = smoothstep(0.0, 0.12, life) * (1.0 - smoothstep(0.5, 1.0, life)) * uAmount;
  }
`;

const AIR_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uRim;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float body = smoothstep(0.5, 0.36, d);
    float rim = smoothstep(0.5, 0.4, d) * smoothstep(0.24, 0.4, d);
    vec3 col = mix(uColor, uRim, rim * 0.55);
    gl_FragColor = vec4(col, body * vAlpha);
  }
`;

const DROP_VERT = /* glsl */ `
  attribute float aSeed;
  attribute float aSpeed;
  uniform float uTime;
  uniform float uAmount;
  uniform float uHeight;
  uniform float uSize;
  uniform float uScale;
  uniform float uViewportH;
  varying float vAlpha;
  varying float vPhase;
  void main() {
    float life = fract(uTime * aSpeed + aSeed);
    float fall = clamp(life / 0.42, 0.0, 1.0);
    float spread = clamp((life - 0.42) / 0.38, 0.0, 1.0);
    vec3 p = position;
    p.y += uHeight * (1.0 - fall * fall);
    vPhase = step(0.42, life);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float size = mix(uSize, uSize * 3.4, spread);
    ${SIZE_CHUNK}
    float a = life < 0.42 ? smoothstep(0.0, 0.1, life) : (1.0 - spread);
    vAlpha = a * uAmount * step(life, 0.8);
  }
`;

const DROP_FRAG = /* glsl */ `
  uniform vec3 uDrop;
  uniform vec3 uRing;
  varying float vAlpha;
  varying float vPhase;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    if (vPhase < 0.5) {
      // giọt nước: phần tròn phía dưới + chóp nhọn phía trên
      float edge;
      if (c.y < 0.1) {
        float w = 0.3 * clamp((c.y + 0.44) / 0.54, 0.0, 1.0);
        edge = w - abs(c.x);
      } else {
        edge = 0.3 - length(c - vec2(0.0, 0.1));
      }
      float a = smoothstep(0.0, 0.035, edge);
      if (a <= 0.0) discard;
      float hi = smoothstep(0.075, 0.035, length(c - vec2(-0.09, 0.06)));
      gl_FragColor = vec4(mix(uDrop, vec3(1.0), hi * 0.85), a * vAlpha);
    } else {
      // vòng loang trên bề mặt
      float d = length(c);
      float ring = smoothstep(0.07, 0.0, abs(d - 0.36));
      float fill = smoothstep(0.38, 0.0, d) * 0.28;
      float a = max(ring, fill);
      if (a <= 0.01) discard;
      gl_FragColor = vec4(uRing, a * vAlpha);
    }
  }
`;

function makePoints(positions, seedFn, speedFn, uniforms, vert, frag) {
  const n = positions.length / 3;
  const seeds = new Float32Array(n);
  const speeds = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    seeds[i] = seedFn(i);
    speeds[i] = speedFn(i);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
  geo.setAttribute('aSpeed', new THREE.Float32BufferAttribute(speeds, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4); // tránh bị cắt khi hạt bay lên
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false });
  mat.userData.alwaysTransparent = true; // không để hàm làm mờ lớp tắt chế độ trong suốt của hạt
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 5;
  return pts;
}

const baseUniforms = (size, height) => ({
  uTime: { value: 0 },
  uAmount: { value: 0 },
  uHeight: { value: height },
  uSize: { value: size },
  uScale: { value: 1 },
  uViewportH: { value: 800 },
});

/** holesWorld: [[x, z], ...] tâm các lỗ thông khí (tọa độ cục bộ của lớp AIR). */
export function createAirFlow(holesWorld, { count = 260, seed = 7 } = {}) {
  const rand = mulberry32(seed);
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const [x, z] = holesWorld[i % holesWorld.length];
    pos[i * 3] = x + (rand() - 0.5) * 0.03;
    pos[i * 3 + 1] = 0;
    pos[i * 3 + 2] = z + (rand() - 0.5) * 0.03;
  }
  const uniforms = { ...baseUniforms(0.065, 0.36), uColor: { value: rgb('#ffffff') }, uRim: { value: rgb('#174c43') } };
  const points = makePoints(pos, () => rand(), () => 0.22 + rand() * 0.2, uniforms, AIR_VERT, AIR_FRAG);
  return {
    points,
    update(time, amount, scale, viewportH) {
      uniforms.uTime.value = time;
      uniforms.uAmount.value = amount;
      uniforms.uScale.value = scale;
      uniforms.uViewportH.value = viewportH;
      points.visible = amount > 0.01;
    },
  };
}

/** landing: [[x, z], ...] điểm rơi trên mặt lớp DRY. */
export function createDroplets(landing, { seed = 13 } = {}) {
  const rand = mulberry32(seed);
  const pos = new Float32Array(landing.length * 3);
  landing.forEach(([x, z], i) => {
    pos[i * 3] = x;
    pos[i * 3 + 1] = 0.004;
    pos[i * 3 + 2] = z;
  });
  const uniforms = { ...baseUniforms(0.13, 1.5), uDrop: { value: rgb('#2f7f97') }, uRing: { value: rgb('#2f7f97') } };
  const points = makePoints(pos, () => rand(), () => 0.28 + rand() * 0.16, uniforms, DROP_VERT, DROP_FRAG);
  return {
    points,
    update(time, amount, scale, viewportH) {
      uniforms.uTime.value = time;
      uniforms.uAmount.value = amount;
      uniforms.uScale.value = scale;
      uniforms.uViewportH.value = viewportH;
      points.visible = amount > 0.01;
    },
  };
}
