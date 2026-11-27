/* =========================================================
   CLIMASOLE — Cảnh 3D: chuỗi cellulose & phân tử nước
   ---------------------------------------------------------
   Minh họa (không phải mô phỏng): một đoạn chuỗi cellulose gồm
   3 đơn vị β-D-glucopyranose nối bằng cầu oxy β(1→4) glycoside,
   các đơn vị xen kẽ xoay 180° quanh trục chuỗi. Nhóm hydroxyl
   (–OH) ở C2, C3 và C6 tạo liên kết hydro (O–H···O) với nước.
   Các nguyên tử H gắn trên C được lược bỏ cho dễ đọc.

   Dùng:
     const mol = createMoleculeScene(el, { reducedMotion });
     gsap.ticker.add((time, deltaMs) => mol.tick(deltaMs / 1000, time));
   ========================================================= */
import {
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Quaternion,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mulberry32, clamp, lerp, damp, smoothstep, mapRange } from '../utils.js';

/* ---------- Bảng màu (chỉ dùng màu thương hiệu + sắc độ của chúng) ---------- */
const HEX = {
  C: '#1E5A4E', // Forest Green #174C43, sáng nhẹ để đọc được khối 3D
  O: '#327A92', // Rain Blue #76B6C9, sắc đậm
  H: '#FBF8F1', // Paper Cream #F5F1E6, nâng về trắng
  hbond: '#234B59', // Rain Blue, sắc rất đậm (đọc được trên cả nền Rain Blue)
  hbondPulse: '#4A8699',
  halo: '#EBC64B', // Sunshine Yellow
  haloRing: '#B8922B', // Sunshine Yellow, sắc đậm (đọc được trên nền vàng)
  ink: '#26332D', // Dark Charcoal — viền mực mảnh
  dim: '#E3E8DF', // Soft Sage / Paper Cream — trạng thái mờ
  ghost: '#6A9284', // Forest Green pha Soft Sage — chuỗi còn tiếp diễn
};

export const MOLECULE_LEGEND = [
  { key: 'C', label: 'Carbon (C)', color: HEX.C },
  { key: 'O', label: 'Oxy (O)', color: HEX.O },
  { key: 'H', label: 'Hydro (H)', color: HEX.H },
  { key: 'hbond', label: 'Liên kết hydro', color: HEX.hbond },
];

/* ---------- Hình học (đơn vị Å, cách điệu nhẹ) ---------- */
const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const RING_R = 1.456; // bán kính hình chiếu vòng ghế (C–C ≈ 1,52 Å)
const PUCKER = 0.2; // độ nhấp nhô vòng ghế, làm dẹt nhẹ cho dễ đọc
const REPEAT = 5.24; // bước lặp mỗi đơn vị glucose dọc trục chuỗi
const GLYCO_ANGLE = 116; // góc C1–O–C4'
const L_CO = 1.43;
const L_CC = 1.52;
const L_OH = 0.96;
const HB_LEN = 2.05; // khoảng H···O của liên kết hydro (cách điệu)

const R_C = 0.4;
const R_O = 0.37;
const R_H = 0.21;
const R_OW = 0.35;
const R_HW = 0.2;
const R_BOND = 0.1;
const R_BOND_W = 0.085;
const DOT_R = [0.12, 0.095, 0.072];

const DASHES = 4;
const DASH_R = 0.06;
const DASH_LEN = 0.16;

/* ---------- Khung hình & chuyển động ---------- */
const REST_PITCH = 0.3; // ~17°: nhìn hơi chếch để thấy dạng ghế
const REST_YAW = -0.24;
const MAX_TILT = 35 * DEG;
const FIT_HALF_W = 11.6;
const FIT_HALF_H = 9.0;
const R_NEAR = 7.2; // bán kính dòng nước tự do khi bonding = 1
const R_FAR = 8.4; // ... khi bonding = 0 (nước lang thang xa hơn)
const APPROACH_S = 2.3;
const LEAVE_S = 2.2;
const FORM_S = 1.1;
const BREAK_S = 0.7;
const STATIC_T = 14; // thời điểm dùng để dựng tư thế tĩnh (reduced motion)

const IDLE = 0;
const APPROACH = 1;
const BONDED = 2;
const BREAKING = 3;

const LIM_X = [8.8, 10.0]; // [điểm gối, giá trị tối đa] cho giới hạn mềm
const LIM_Y = [6.3, 7.4];
const LIM_Z = [5.6, 6.6];

const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);
/** Giới hạn mềm, liên tục C1: tuyến tính tới điểm gối rồi bão hòa dần về max. */
function softLimit(v, [knee, max]) {
  const a = Math.abs(v);
  if (a <= knee) return v;
  const range = max - knee;
  return Math.sign(v) * (knee + range * (1 - Math.exp(-(a - knee) / range)));
}

/* =========================================================
   Dựng chuỗi cellulose
   ========================================================= */
function placeAtom(a, b, c, len, angDeg, dihDeg) {
  // NeRF: trả về d với |cd| = len, góc b-c-d = ang, góc nhị diện a-b-c-d = dih
  const bc = new Vector3().subVectors(c, b).normalize();
  const n = new Vector3().subVectors(b, a).cross(bc).normalize();
  const m = new Vector3().crossVectors(n, bc);
  const ang = angDeg * DEG;
  const dih = dihDeg * DEG;
  return c
    .clone()
    .addScaledVector(bc, -len * Math.cos(ang))
    .addScaledVector(m, len * Math.sin(ang) * Math.cos(dih))
    .addScaledVector(n, len * Math.sin(ang) * Math.sin(dih));
}

function buildCellulose() {
  /* 1) Một đơn vị β-D-glucopyranose dạng ghế 4C1 trong hệ tọa độ cục bộ
        (u: hướng C4→C1, n: pháp tuyến vòng). Thứ tự vòng như chiếu Haworth. */
  const L = {};
  const ring = [
    ['C1', 0, -1],
    ['C2', -60, 1],
    ['C3', -120, -1],
    ['C4', 180, 1],
    ['C5', 120, -1],
    ['O5', 60, 1],
  ];
  for (const [k, a, s] of ring) {
    L[k] = new Vector3(RING_R * Math.cos(a * DEG), RING_R * Math.sin(a * DEG), s * PUCKER);
  }
  const nbr = { C1: ['O5', 'C2'], C2: ['C1', 'C3'], C3: ['C2', 'C4'], C4: ['C3', 'C5'], C5: ['C4', 'O5'] };
  const up = new Vector3(0, 0, 1);
  const equatorial = (k) => {
    const A = L[k];
    const a = new Vector3().subVectors(A, L[nbr[k][0]]).normalize();
    const b = new Vector3().subVectors(A, L[nbr[k][1]]).normalize();
    const bis = a.clone().add(b).normalize();
    const perp = new Vector3().crossVectors(a, b).normalize();
    const c = Math.cos(54.75 * DEG);
    const s = Math.sin(54.75 * DEG);
    const d1 = bis.clone().multiplyScalar(c).addScaledVector(perp, s);
    const d2 = bis.clone().multiplyScalar(c).addScaledVector(perp, -s);
    // hướng trục (axial) gần pháp tuyến hơn; β-D-glucose: mọi nhóm thế đều ở hướng xích đạo
    return Math.abs(d1.dot(up)) < Math.abs(d2.dot(up)) ? d1 : d2;
  };
  const e1 = equatorial('C1');
  L.O1 = L.C1.clone().addScaledVector(e1, L_CO);
  L.O4 = L.C4.clone().addScaledVector(equatorial('C4'), L_CO);
  L.O2 = L.C2.clone().addScaledVector(equatorial('C2'), L_CO);
  L.O3 = L.C3.clone().addScaledVector(equatorial('C3'), L_CO);
  L.C6 = L.C5.clone().addScaledVector(equatorial('C5'), L_CC);
  L.O6 = placeAtom(L.O5, L.C5, L.C6, L_CO, 111, 180); // cấu dạng tg như cellulose I

  /* 2) Trục xoắn bậc 2: đơn vị kế tiếp = xoay 180° quanh trục + tịnh tiến REPEAT,
        chọn trục sao cho O1 của đơn vị i trùng O4 của đơn vị i+1 và góc C1–O–C4' ≈ 116°. */
  const d = new Vector3().subVectors(L.O1, L.O4);
  const dh = d.clone().normalize();
  const k1 = Math.sqrt((1 - Math.cos(GLYCO_ANGLE * DEG)) / 2);
  const k2 = REPEAT / d.length();
  const f = dh.clone().addScaledVector(e1, -dh.dot(e1)).normalize();
  const g = new Vector3().crossVectors(e1, f);
  const fy = (k2 - k1 * dh.dot(e1)) / dh.dot(f);
  const fz = Math.sqrt(Math.max(0, 1 - k1 * k1 - fy * fy));
  const axis = e1.clone().multiplyScalar(k1).addScaledVector(f, fy).addScaledVector(g, fz).normalize();
  const step = d.dot(axis);
  const perpOf = (p) => p.clone().addScaledVector(axis, -p.dot(axis));
  const A0 = perpOf(L.O1).add(perpOf(L.O4)).multiplyScalar(0.5);
  const X = axis;
  const Z = up.clone().addScaledVector(axis, -up.dot(axis)).normalize();
  const Y = new Vector3().crossVectors(Z, X);
  const G = {};
  for (const k in L) {
    const q = new Vector3().subVectors(L[k], A0);
    G[k] = new Vector3(q.dot(X), q.dot(Y), q.dot(Z));
  }
  const screw = (p, k) => {
    const s = k & 1 ? -1 : 1;
    return new Vector3(p.x + k * step - step, s * p.y, s * p.z);
  };

  /* 3) Ghép 3 đơn vị */
  const atoms = [];
  const bonds = [];
  const add = (kind, pos) => atoms.push({ kind, pos }) - 1;
  const heavy = ['C1', 'C2', 'C3', 'C4', 'C5', 'O5', 'O2', 'O3', 'C6', 'O6', 'O4'];
  const kindOf = { O2: 'OHO', O3: 'OHO', O6: 'OHO', O5: 'O', O4: 'O' };
  const idx = [];
  for (let k = 0; k < 3; k++) {
    const r = {};
    for (const name of heavy) r[name] = add(kindOf[name] || (name[0] === 'C' ? 'C' : 'O'), screw(G[name], k));
    idx.push(r);
  }
  const oEnd = add('O', screw(G.O4, 3));
  for (let k = 0; k < 3; k++) {
    const r = idx[k];
    const link = k < 2 ? idx[k + 1].O4 : oEnd;
    bonds.push(
      [r.C1, r.C2], [r.C2, r.C3], [r.C3, r.C4], [r.C4, r.C5], [r.C5, r.O5], [r.O5, r.C1],
      [r.C2, r.O2], [r.C3, r.O3], [r.C5, r.C6], [r.C6, r.O6], [r.C4, r.O4], [r.C1, link],
    );
  }
  // căn giữa theo trục chuỗi
  let cx = 0;
  for (const a of atoms) cx += a.pos.x;
  cx /= atoms.length;
  for (const a of atoms) a.pos.x -= cx;

  /* 4) H của nhóm –OH: góc C–O–H ≈ 107°. Góc xoay quanh liên kết C–O được chọn bằng một
        phép dò tất định: chỗ đón nước thoáng, cách xa nhau, hướng ra ngoài chuỗi và nằm ngang
        mặt phẳng nhìn để vạch liên kết hydro hiện rõ (trong tinh thể thật nhiều –OH tạo liên kết
        hydro nội chuỗi; ở đây để "tự do" cho câu chuyện hút ẩm). */
  const hydroxyls = [];
  for (let k = 0; k < 3; k++) {
    const r = idx[k];
    hydroxyls.push([r.O2, r.C2], [r.O3, r.C3], [r.O6, r.C6]);
  }
  const heavyPos = atoms.map((a) => a.pos);
  const cone = 73 * DEG;
  const pick = hydroxyls.map(() => null);
  // hướng nhìn ở tư thế nghỉ (trong hệ tọa độ phân tử) — ưu tiên liên kết hydro nằm ngang mặt phẳng nhìn
  const view = new Vector3(0, 0, 1).applyAxisAngle(new Vector3(1, 0, 0), -REST_PITCH).applyAxisAngle(new Vector3(0, 1, 0), -REST_YAW);
  const candidate = (oi, ci, phi) => {
    const O = atoms[oi].pos;
    const axisCO = new Vector3().subVectors(O, atoms[ci].pos).normalize();
    const u1 = new Vector3(0, 0, 1).cross(axisCO);
    if (u1.lengthSq() < 1e-4) u1.set(1, 0, 0).cross(axisCO);
    u1.normalize();
    const u2 = new Vector3().crossVectors(axisCO, u1);
    const side = u1.multiplyScalar(Math.cos(phi)).addScaledVector(u2, Math.sin(phi));
    const dir = axisCO.multiplyScalar(Math.cos(cone)).addScaledVector(side, Math.sin(cone)).normalize();
    const H = O.clone().addScaledVector(dir, L_OH);
    return { dir, H, dock: H.clone().addScaledVector(dir, HB_LEN) };
  };
  for (let pass = 0; pass < 4; pass++) {
    hydroxyls.forEach(([oi, ci], n) => {
      const O = atoms[oi].pos;
      const radial = new Vector3(0, O.y, O.z).normalize();
      let best = null;
      for (let k = 0; k < 72; k++) {
        const cnd = candidate(oi, ci, (k / 72) * TAU);
        let clear = 3.2;
        let hClear = 9;
        heavyPos.forEach((p, i) => {
          if (i === oi || i === ci) return;
          clear = Math.min(clear, cnd.dock.distanceTo(p));
          hClear = Math.min(hClear, cnd.H.distanceTo(p));
        });
        // nhường chỗ cho nhóm –OH lân cận
        let ho = 3.4;
        for (const [oj] of hydroxyls) if (oj !== oi) ho = Math.min(ho, cnd.dock.distanceTo(atoms[oj].pos));
        let dd = 3.4;
        pick.forEach((q, m) => {
          if (!q || m === n) return;
          dd = Math.min(dd, cnd.dock.distanceTo(q.dock), cnd.dock.distanceTo(q.H) + 0.6);
          clear = Math.min(clear, cnd.dock.distanceTo(q.H) + 0.4);
        });
        const along = cnd.dir.dot(view);
        const onScreen = Math.sqrt(Math.max(0, 1 - along * along));
        const score = clear + 0.8 * ho + 0.9 * dd + 2.6 * onScreen + 0.35 * along + 0.6 * cnd.dir.dot(radial) - (hClear < 1.7 ? 4 : 0);
        if (!best || score > best.score) best = { ...cnd, score };
      }
      pick[n] = best;
    });
  }
  const sites = [];
  hydroxyls.forEach(([oi], n) => {
    const { dir, H, dock } = pick[n];
    const hi = add('OHH', H);
    bonds.push([oi, hi]);
    sites.push({ o: oi, h: hi, O: atoms[oi].pos.clone(), H, dir, dock });
  });

  /* 5) Đầu chuỗi: nửa liên kết + dấu chấm lửng, gợi ý polymer còn tiếp diễn */
  const stubs = [];
  const tails = [
    [idx[0].O4, screw(G.C1, -1), -1],
    [oEnd, screw(G.C4, 3), 1],
  ];
  for (const [oi, cNext, sx] of tails) {
    const O = atoms[oi].pos;
    const end = O.clone().lerp(cNext.clone().setX(cNext.x - cx), 0.5);
    stubs.push([oi, end]);
    add('cap', end);
    for (let i = 0; i < 3; i++) {
      const p = end.clone();
      p.x += sx * 0.62 * (i + 1);
      p.y *= 1 - 0.3 * (i + 1);
      p.z *= 1 - 0.3 * (i + 1);
      atoms.push({ kind: 'dot', pos: p, dot: i });
    }
  }
  return { atoms, bonds, stubs, sites };
}

/* =========================================================
   Vật liệu: satin mờ + viền mực mảnh (đọc được trên nền sáng)
   ========================================================= */
function makeAtomMaterial() {
  const mat = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.52, metalness: 0 });
  const uInk = { value: new Color(HEX.ink) };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uInk = uInk;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uInk;')
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        {
          float nv = clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
          float rim = 1.0 - smoothstep(0.06, 0.5, nv);
          vec3 inkCol = mix(uInk, diffuseColor.rgb * 0.3, 0.3);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, inkCol, rim * 0.5);
        }`
      );
  };
  mat.customProgramCacheKey = () => 'climasole-molecule-ink';
  return mat;
}

function makeHaloMaterial() {
  return new ShaderMaterial({
    uniforms: {
      uFill: { value: new Color(HEX.halo) },
      uRing: { value: new Color(HEX.haloRing) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aOffset;
      attribute vec2 aParam; // x: alpha, y: bán kính
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        vUv = uv;
        vAlpha = aParam.x;
        vec4 mv = modelViewMatrix * vec4(aOffset, 1.0);
        mv.xy += position.xy * aParam.y;
        mv.z -= 0.55; // nằm sau nhóm –OH
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uFill;
      uniform vec3 uRing;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        float d = length(vUv * 2.0 - 1.0);
        if (d > 1.0 || vAlpha < 0.002) discard;
        float fill = pow(1.0 - smoothstep(0.0, 1.0, d), 1.2) * 0.78;
        float ring = smoothstep(0.76, 0.82, d) * (1.0 - smoothstep(0.85, 0.93, d)) * 0.58;
        vec3 col = mix(uFill, uRing, ring / max(ring + fill, 1e-4));
        gl_FragColor = vec4(col, clamp(fill + ring, 0.0, 1.0) * vAlpha);
        gl_FragColor = linearToOutputTexel(gl_FragColor);
      }`,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
}

/* =========================================================
   Cảnh
   ========================================================= */
export function createMoleculeScene(container, options = {}) {
  const mq = (q) => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(q).matches;
  const coarse = mq('(pointer: coarse)');
  const autoLoop = options.autoLoop ?? false;
  const reduced = options.reducedMotion ?? false;
  const pixelRatioCap = options.pixelRatioCap ?? (coarse ? 1.5 : 2);
  const interactive = options.interactive ?? true;
  const nWater = coarse ? 8 : 12;

  /* ---------- Renderer ---------- */
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  const canvas = renderer.domElement;
  Object.assign(canvas.style, {
    display: 'block',
    width: '100%',
    height: '100%',
    touchAction: interactive ? 'pan-y' : '',
    cursor: interactive ? 'grab' : '',
    userSelect: 'none',
    webkitTapHighlightColor: 'transparent',
  });
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Mô hình 3D: chuỗi cellulose với các nhóm hydroxyl tạo liên kết hydro với phân tử nước');
  container.appendChild(canvas);

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envRT = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.7;
  const key = new DirectionalLight(0xfff6ea, 2.3);
  key.position.set(-6, 9, 11);
  scene.add(key);

  const camera = new PerspectiveCamera(30, 1, 1, 200);
  const root = new Group();
  scene.add(root);

  /* ---------- Dữ liệu phân tử ---------- */
  const geo = buildCellulose();
  const sitesGeo = geo.sites;
  const nSites = sitesGeo.length;

  const col = (hex) => new Color(hex);
  const C_ATOM = { C: col(HEX.C), O: col(HEX.O), OHO: col(HEX.O), OHH: col(HEX.H), cap: col(HEX.O), dot: col(HEX.ghost) };
  const C_DIM = col(HEX.dim);
  const C_HB = col(HEX.hbond);
  const C_HB2 = col(HEX.hbondPulse);

  // phân bổ instance
  const bigAtoms = [];
  const smallAtoms = [];
  for (const a of geo.atoms) {
    const big = a.kind === 'C' || a.kind === 'O' || a.kind === 'OHO';
    a.mesh = big ? 'big' : 'small';
    a.slot = big ? bigAtoms.push(a) - 1 : smallAtoms.push(a) - 1;
    a.r = a.kind === 'C' ? R_C : a.kind === 'O' || a.kind === 'OHO' ? R_O : a.kind === 'OHH' ? R_H : a.kind === 'cap' ? R_BOND : DOT_R[a.dot];
    a.color = C_ATOM[a.kind];
    a.focus = a.kind === 'OHO' || a.kind === 'OHH';
  }
  const halves = []; // { from: Vector3, to: Vector3, atom }
  for (const [i, j] of geo.bonds) {
    const A = geo.atoms[i];
    const B = geo.atoms[j];
    const mid = A.pos.clone().add(B.pos).multiplyScalar(0.5);
    halves.push({ from: A.pos, to: mid, atom: A }, { from: B.pos, to: mid, atom: B });
  }
  for (const [oi, end] of geo.stubs) halves.push({ from: geo.atoms[oi].pos, to: end, atom: geo.atoms[oi] });

  const nBigChain = bigAtoms.length;
  const nSmallChain = smallAtoms.length;
  const nHalfChain = halves.length;

  /* ---------- Mesh ---------- */
  const atomMat = makeAtomMaterial();
  const dashMat = new MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const haloMat = makeHaloMaterial();

  const bigGeo = new SphereGeometry(1, 22, 14);
  const smallGeo = new SphereGeometry(1, 14, 10);
  const stickGeo = new CylinderGeometry(1, 1, 1, 12, 1, true).translate(0, 0.5, 0);
  const dashGeo = new CapsuleGeometry(DASH_R, DASH_LEN, 3, 8);

  const bigMesh = new InstancedMesh(bigGeo, atomMat, nBigChain + nWater);
  const smallMesh = new InstancedMesh(smallGeo, atomMat, nSmallChain + 2 * nWater);
  const stickMesh = new InstancedMesh(stickGeo, atomMat, nHalfChain + 4 * nWater);
  const dashMesh = new InstancedMesh(dashGeo, dashMat, nSites * DASHES);
  for (const m of [bigMesh, smallMesh, stickMesh, dashMesh]) {
    m.instanceMatrix.setUsage(DynamicDrawUsage);
    m.frustumCulled = false;
    root.add(m);
  }

  const quad = new PlaneGeometry(2, 2);
  const haloGeo = new InstancedBufferGeometry();
  haloGeo.index = quad.index;
  haloGeo.setAttribute('position', quad.getAttribute('position'));
  haloGeo.setAttribute('uv', quad.getAttribute('uv'));
  const haloOffset = new InstancedBufferAttribute(new Float32Array(nSites * 3), 3).setUsage(DynamicDrawUsage);
  const haloParam = new InstancedBufferAttribute(new Float32Array(nSites * 2), 2).setUsage(DynamicDrawUsage);
  haloGeo.setAttribute('aOffset', haloOffset);
  haloGeo.setAttribute('aParam', haloParam);
  haloGeo.instanceCount = nSites;
  const haloMesh = new Mesh(haloGeo, haloMat);
  haloMesh.frustumCulled = false;
  haloMesh.renderOrder = 2;
  root.add(haloMesh);
  for (let s = 0; s < nSites; s++) {
    const c = sitesGeo[s].O.clone().lerp(sitesGeo[s].H, 0.45);
    haloOffset.setXYZ(s, c.x, c.y, c.z);
  }

  /* ---------- Tiện ích ghi instance ---------- */
  const _m = new Matrix4();
  const _q = new Quaternion();
  const _qi = new Quaternion();
  const _s = new Vector3();
  const _d = new Vector3();
  const _c = new Color();
  const Y_UP = new Vector3(0, 1, 0);
  const setSphere = (mesh, i, pos, r) => {
    _s.setScalar(r);
    _m.compose(pos, _qi, _s);
    mesh.setMatrixAt(i, _m);
  };
  const setStick = (mesh, i, a, b, r) => {
    _d.subVectors(b, a);
    const len = _d.length();
    if (len < 1e-5) {
      _s.setScalar(0);
      _m.compose(a, _qi, _s);
    } else {
      _q.setFromUnitVectors(Y_UP, _d.multiplyScalar(1 / len));
      _s.set(r, len, r);
      _m.compose(a, _q, _s);
    }
    mesh.setMatrixAt(i, _m);
  };

  // liên kết tĩnh của chuỗi
  // phóng nhẹ bán kính khi khung hình nhỏ (điện thoại) để nguyên tử vẫn đọc rõ
  let atomScale = 1;
  const writeChainSticks = () => halves.forEach((h, i) => setStick(stickMesh, i, h.from, h.to, R_BOND * atomScale));
  writeChainSticks();

  /* ---------- Nước: tham số dòng chảy có hạt giống ---------- */
  const rng = mulberry32(0xc311a501);
  const holdRng = mulberry32(0x0b0d5eed);
  const waters = [];
  for (let j = 0; j < nWater; j++) {
    const u = (j + 0.5) / nWater;
    const axis = new Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize();
    waters.push({
      x0: lerp(-7.6, 7.6, u) + (rng() - 0.5) * 1.2,
      ax: 0.9 + rng() * 1.1,
      fx: TAU / (24 + rng() * 16),
      px: rng() * TAU,
      th0: (j % 2 ? Math.PI : 0) + (rng() - 0.5) * 0.5, // nửa trên / nửa dưới chuỗi
      thA: 0.6 + rng() * 0.3, // biên độ dao động quanh chuỗi (rad)
      om: TAU / (26 + rng() * 14),
      f2: TAU / (17 + rng() * 9),
      p2: rng() * TAU,
      rs: 0.93 + rng() * 0.15,
      f3: TAU / (13 + rng() * 9),
      p3: rng() * TAU,
      q0: new Quaternion().setFromAxisAngle(new Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize(), rng() * TAU),
      tAxis: axis,
      tRate: (0.14 + rng() * 0.14) * (rng() < 0.5 ? -1 : 1),
      phase: rng() * TAU,
      target: 0,
      w: 0,
      dock: -1,
      prevD: NaN,
      e: 0,
      pos: new Vector3(),
      quat: new Quaternion(),
    });
  }
  const WH1 = new Vector3(Math.sin(52.25 * DEG) * L_OH, Math.cos(52.25 * DEG) * L_OH, 0);
  const WH2 = new Vector3(-WH1.x, WH1.y, 0);

  /* ---------- Vị trí đón nước ở mỗi –OH ---------- */
  const zCam = new Vector3(0, 0, 1);
  const order = sitesGeo.map((s, i) => i).sort((a, b) => sitesGeo[b].H.z - sitesGeo[a].H.z || a - b);
  const sites = sitesGeo.map((sg, i) => {
    const yA = sg.dir.clone();
    let zA = zCam.clone().addScaledVector(yA, -zCam.dot(yA));
    if (zA.lengthSq() < 0.05) zA = new Vector3(1, 0, 0).addScaledVector(yA, -yA.x);
    zA.normalize();
    const xA = new Vector3().crossVectors(yA, zA);
    const qDock = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(xA, yA, zA));
    return {
      ...sg,
      qDock,
      state: IDLE,
      water: -1,
      bond: 0,
      formedAt: 0,
      hold: 0,
      cool: -1,
      lastRel: -100 + order.indexOf(i),
      phase: (i * 1.618) % TAU,
    };
  });

  /* ---------- Trạng thái ---------- */
  let simT = 0;
  let active = true;
  let disposed = false;
  let dirty = true;
  let bondTarget = 0;
  let bondLvl = 0;
  let hlTarget = 0;
  let hl = 0;
  let hlApplied = -1;
  let autoRotate = true;
  let sway = reduced ? 0 : 1;
  let lastAct = -10;
  let lastRel = -10;
  let userYaw = 0;
  let userPitch = 0;
  let velYaw = 0;
  let velPitch = 0;
  let lastInteract = -100;

  /* ---------- Tô màu & phóng nhẹ nhóm –OH khi highlight ---------- */
  function applyHighlight(force) {
    if (!force && Math.abs(hl - hlApplied) < 1e-4) return;
    hlApplied = hl;
    const k = smoothstep(0, 1, hl);
    const grow = 1 + 0.14 * k;
    for (const a of geo.atoms) {
      const mesh = a.mesh === 'big' ? bigMesh : smallMesh;
      _c.copy(a.color);
      if (!a.focus) _c.lerp(C_DIM, 0.66 * k);
      mesh.setColorAt(a.slot, _c);
      setSphere(mesh, a.slot, a.pos, a.r * atomScale * (a.focus ? grow : 1));
    }
    halves.forEach((h, i) => {
      _c.copy(h.atom.color);
      if (!h.atom.focus) _c.lerp(C_DIM, 0.66 * k);
      stickMesh.setColorAt(i, _c);
    });
    for (const m of [bigMesh, smallMesh, stickMesh]) {
      m.instanceColor.needsUpdate = true;
      m.instanceMatrix.needsUpdate = true;
    }
  }

  /* ---------- Dòng chảy ---------- */
  function drift(wt, t, out) {
    const rBase = lerp(R_FAR, R_NEAR, bondLvl);
    const th = wt.th0 + wt.thA * Math.sin(wt.om * t + wt.p2) + 0.12 * Math.sin(wt.f2 * t);
    const r = rBase * wt.rs + 0.3 * Math.sin(wt.f3 * t + wt.p3);
    out.set(wt.x0 + wt.ax * Math.sin(wt.fx * t + wt.px), r * Math.cos(th) * 0.9, r * Math.sin(th) * 0.85);
    return out;
  }

  // nội suy theo tọa độ trụ quanh trục chuỗi → nước vòng quanh chuỗi, không xuyên qua
  function cylLerp(wt, a, b, t, out) {
    const ra = Math.hypot(a.y, a.z);
    const rb = Math.hypot(b.y, b.z);
    const ta = Math.atan2(a.z, a.y);
    let dth = Math.atan2(b.z, b.y) - ta;
    if (Number.isNaN(wt.prevD)) {
      dth = ((((dth + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
    } else {
      while (dth - wt.prevD > Math.PI) dth -= TAU;
      while (dth - wt.prevD < -Math.PI) dth += TAU;
    }
    wt.prevD = dth;
    const th = ta + dth * t;
    const r = lerp(ra, rb, t);
    out.set(lerp(a.x, b.x, t), r * Math.cos(th), r * Math.sin(th));
    return out;
  }

  const _free = new Vector3();
  const _dock = new Vector3();
  const _qf = new Quaternion();
  function placeWaters(t, animate) {
    for (const wt of waters) {
      drift(wt, t, _free);
      _qf.setFromAxisAngle(wt.tAxis, wt.tRate * t).premultiply(wt.q0);
      if (wt.dock >= 0 && wt.w > 0) {
        const s = sites[wt.dock];
        const e = smoother(clamp(wt.w, 0, 1));
        _dock.copy(s.dock);
        if (animate) _dock.addScaledVector(s.dir, 0.035 * Math.sin(t * 1.7 + s.phase) * e);
        cylLerp(wt, _free, _dock, e, wt.pos);
        wt.quat.slerpQuaternions(_qf, s.qDock, smoothstep(0.35, 1, e));
        wt.e = e;
      } else {
        wt.prevD = NaN;
        wt.pos.copy(_free);
        wt.quat.copy(_qf);
        wt.e = 0;
      }
    }
    // nước tự do né các vị trí đón ở –OH (né ngang / ra ngoài, không bao giờ về phía chuỗi)
    for (const wt of waters) {
      const f = 1 - wt.e;
      if (f < 1e-3) continue;
      for (const s of sites) {
        _d.subVectors(wt.pos, s.dock);
        const dist = _d.length();
        if (dist > 2.8) continue;
        const r = Math.hypot(wt.pos.y, wt.pos.z) || 1;
        const inward = (_d.y * wt.pos.y + _d.z * wt.pos.z) / r;
        if (inward < 0) {
          _d.y -= (inward * wt.pos.y) / r;
          _d.z -= (inward * wt.pos.z) / r;
        }
        if (_d.lengthSq() < 1e-6) _d.set(wt.pos.x >= s.dock.x ? 1 : -1, 0, 0);
        wt.pos.addScaledVector(_d.normalize(), smoothstep(2.8, 0.6, dist) * 1.3 * f);
      }
    }
    // đẩy nhẹ cho các phân tử nước không chồng lên nhau (liên tục, không tích lũy)
    for (let i = 0; i < nWater; i++) {
      for (let j = i + 1; j < nWater; j++) {
        const A = waters[i];
        const B = waters[j];
        _d.subVectors(A.pos, B.pos);
        const dist = _d.length();
        if (dist > 2.7 || dist < 1e-4) continue;
        const push = smoothstep(2.7, 1.3, dist) * 0.95;
        const fa = 1 - A.e;
        const fb = 1 - B.e;
        const sum = fa + fb;
        if (sum < 1e-3) continue;
        _d.multiplyScalar(1 / dist);
        A.pos.addScaledVector(_d, (push * fa) / sum);
        B.pos.addScaledVector(_d, (-push * fb) / sum);
      }
    }
    // giới hạn mềm để nước tự do luôn nằm trọn trong khung hình
    for (const wt of waters) {
      const f = 1 - wt.e;
      if (f < 1e-3) continue;
      wt.pos.x = lerp(wt.pos.x, softLimit(wt.pos.x, LIM_X), f);
      wt.pos.y = lerp(wt.pos.y, softLimit(wt.pos.y, LIM_Y), f);
      wt.pos.z = lerp(wt.pos.z, softLimit(wt.pos.z, LIM_Z), f);
    }
  }

  const _h1 = new Vector3();
  const _h2 = new Vector3();
  const _m1 = new Vector3();
  const _m2 = new Vector3();
  function writeWaters() {
    const kH = smoothstep(0, 1, hl);
    for (let j = 0; j < nWater; j++) {
      const wt = waters[j];
      // nước tự do hơi trầm; nước đang liên kết hiện rõ màu
      const quiet = (0.2 + 0.25 * kH) * (1 - wt.e);
      _c.copy(C_ATOM.O).lerp(C_DIM, quiet);
      bigMesh.setColorAt(nBigChain + j, _c);
      stickMesh.setColorAt(nHalfChain + 4 * j, _c);
      stickMesh.setColorAt(nHalfChain + 4 * j + 2, _c);
      _c.copy(C_ATOM.OHH).lerp(C_DIM, quiet);
      smallMesh.setColorAt(nSmallChain + 2 * j, _c);
      smallMesh.setColorAt(nSmallChain + 2 * j + 1, _c);
      stickMesh.setColorAt(nHalfChain + 4 * j + 1, _c);
      stickMesh.setColorAt(nHalfChain + 4 * j + 3, _c);
      _h1.copy(WH1).applyQuaternion(wt.quat).add(wt.pos);
      _h2.copy(WH2).applyQuaternion(wt.quat).add(wt.pos);
      setSphere(bigMesh, nBigChain + j, wt.pos, R_OW * atomScale);
      setSphere(smallMesh, nSmallChain + 2 * j, _h1, R_HW * atomScale);
      setSphere(smallMesh, nSmallChain + 2 * j + 1, _h2, R_HW * atomScale);
      _m1.addVectors(wt.pos, _h1).multiplyScalar(0.5);
      _m2.addVectors(wt.pos, _h2).multiplyScalar(0.5);
      const b = nHalfChain + 4 * j;
      setStick(stickMesh, b, wt.pos, _m1, R_BOND_W * atomScale);
      setStick(stickMesh, b + 1, _h1, _m1, R_BOND_W * atomScale);
      setStick(stickMesh, b + 2, wt.pos, _m2, R_BOND_W * atomScale);
      setStick(stickMesh, b + 3, _h2, _m2, R_BOND_W * atomScale);
    }
    for (const m of [bigMesh, smallMesh, stickMesh]) {
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
    }
  }

  const _dir = new Vector3();
  const _p = new Vector3();
  function writeBonds(t, animate) {
    const kH = smoothstep(0, 1, hl);
    const rH = R_H * atomScale * (1 + 0.14 * kH);
    for (let s = 0; s < nSites; s++) {
      const site = sites[s];
      const be = smoothstep(0, 1, site.bond);
      const wt = site.water >= 0 ? waters[site.water] : null;
      // vạch đứt O···H
      if (wt && be > 0) {
        _dir.subVectors(wt.pos, site.H);
        const len = _dir.length();
        _dir.multiplyScalar(1 / len);
        _q.setFromUnitVectors(Y_UP, _dir);
        const start = rH + 0.1;
        const span = Math.max(0.1, len - R_OW * atomScale - 0.1 - start);
        for (let i = 0; i < DASHES; i++) {
          let sc = smoothstep(0, 1.4, be * (DASHES + 1.4) - i);
          let pulse = 0;
          if (animate) {
            pulse = 0.5 + 0.5 * Math.sin(t * 2.4 - i * 0.85 + site.phase);
            sc *= 0.9 + 0.2 * pulse;
          }
          _p.copy(site.H).addScaledVector(_dir, start + (span * (i + 0.5)) / DASHES);
          _s.setScalar(sc * atomScale);
          _m.compose(_p, _q, _s);
          dashMesh.setMatrixAt(s * DASHES + i, _m);
          _c.copy(C_HB).lerp(C_HB2, 0.35 * pulse);
          dashMesh.setColorAt(s * DASHES + i, _c);
        }
      } else {
        _s.setScalar(0);
        _m.compose(site.H, _qi, _s);
        for (let i = 0; i < DASHES; i++) {
          dashMesh.setMatrixAt(s * DASHES + i, _m);
          dashMesh.setColorAt(s * DASHES + i, C_HB);
        }
      }
      // quầng vàng của –OH đang liên kết
      const breathe = animate ? 0.92 + 0.08 * Math.sin(t * 2.4 + site.phase) : 1;
      const alpha = Math.max(be * breathe, 0.22 * kH);
      haloParam.setXY(s, alpha, (0.82 + 0.16 * be + 0.08 * kH) * atomScale);
    }
    dashMesh.instanceMatrix.needsUpdate = true;
    if (dashMesh.instanceColor) dashMesh.instanceColor.needsUpdate = true;
    haloParam.needsUpdate = true;
  }

  /* ---------- Biên đạo liên kết hydro (tất định) ---------- */
  const nMax = Math.min(nSites - 1, nWater - 2);
  const isActive = (s) => s.state === APPROACH || s.state === BONDED;

  function startBreak(s) {
    s.state = BREAKING;
    s.lastRel = simT;
  }

  function nearestWater(site) {
    let best = -1;
    let bd = Infinity;
    for (let j = 0; j < nWater; j++) {
      const wt = waters[j];
      if (wt.target || wt.dock >= 0) continue;
      const dd = wt.pos.distanceToSquared(site.dock);
      if (dd < bd) { bd = dd; best = j; }
    }
    return best;
  }

  function choreograph(dt) {
    const nTarget = Math.round(bondLvl * nMax);
    for (const s of sites) {
      if (s.state === APPROACH) {
        if (waters[s.water].w >= 1) {
          s.state = BONDED;
          s.formedAt = simT;
        }
      } else if (s.state === BONDED) {
        s.bond = Math.min(1, s.bond + dt / FORM_S);
        if (simT - s.formedAt > s.hold) startBreak(s);
      } else if (s.state === BREAKING) {
        s.bond = Math.max(0, s.bond - dt / BREAK_S);
        if (s.bond <= 0) {
          if (s.water >= 0) waters[s.water].target = 0;
          s.water = -1;
          s.state = IDLE;
          s.cool = simT + lerp(2.6, 1.0, bondLvl);
        }
      }
    }
    let count = 0;
    for (const s of sites) if (isActive(s)) count++;
    if (count > nTarget && simT - lastRel > 0.45) {
      // ưu tiên nhả liên kết lâu nhất
      let pick = null;
      for (const s of sites) {
        if (!isActive(s)) continue;
        const age = s.state === BONDED ? s.formedAt : simT + 1;
        if (!pick || age < pick.age) pick = { s, age };
      }
      if (pick) { startBreak(pick.s); lastRel = simT; }
    } else if (count < nTarget && simT - lastAct > 0.6) {
      let pick = null;
      for (const s of sites) {
        if (s.state !== IDLE || s.water >= 0 || simT < s.cool) continue;
        if (!pick || s.lastRel < pick.lastRel) pick = s;
      }
      if (pick) {
        const j = nearestWater(pick);
        if (j >= 0) {
          const wt = waters[j];
          wt.target = 1;
          wt.dock = sites.indexOf(pick);
          pick.water = j;
          pick.state = APPROACH;
          // giữ vài giây; mức liên kết càng cao, liên kết càng bền (gần như mọi –OH đều bận)
          pick.hold = (3.6 + holdRng() * 2.8) * lerp(1, 2.4, smoothstep(0.55, 1, bondLvl));
          lastAct = simT;
        }
      }
    }
    for (const wt of waters) {
      wt.w = clamp(wt.w + (wt.target ? dt / APPROACH_S : -dt / LEAVE_S), 0, 1);
      if (!wt.target && wt.w <= 0) wt.dock = -1;
    }
  }

  /* ---------- Tư thế tĩnh (reduced motion) ---------- */
  function composeStatic() {
    bondLvl = bondTarget;
    hl = hlTarget;
    sway = 0;
    for (const s of sites) { s.state = IDLE; s.bond = 0; s.water = -1; }
    for (const wt of waters) { wt.target = 0; wt.w = 0; wt.dock = -1; wt.prevD = NaN; }
    placeWaters(STATIC_T, false);
    const n = Math.round(bondLvl * nMax);
    for (let k = 0; k < n; k++) {
      const s = sites[order[k]];
      const j = nearestWater(s);
      if (j < 0) break;
      const wt = waters[j];
      wt.target = 1;
      wt.w = 1;
      wt.dock = order[k];
      s.water = j;
      s.state = BONDED;
      s.bond = 1;
    }
    placeWaters(STATIC_T, false);
    applyHighlight(true);
    writeWaters();
    writeBonds(STATIC_T, false);
  }

  /* ---------- Xoay ---------- */
  function applyRotation() {
    const swayYaw = sway * 0.2 * Math.sin((simT * TAU) / 30);
    const swayPitch = sway * 0.1 * Math.sin((simT * TAU) / 23 + 1.2);
    const pitch = clamp(REST_PITCH + swayPitch + userPitch, -MAX_TILT, MAX_TILT);
    root.rotation.set(pitch, REST_YAW + swayYaw + userYaw, 0, 'XYZ');
  }

  function render() {
    applyRotation();
    renderer.render(scene, camera);
  }

  function update(dt) {
    simT += dt;
    bondLvl = damp(bondLvl, bondTarget, 2.2, dt);
    hl = damp(hl, hlTarget, 4, dt);
    sway = damp(sway, autoRotate ? 1 : 0, 1.1, dt);
    if (!drag.on) {
      userYaw += velYaw * dt;
      userPitch = clampUserPitch(userPitch + velPitch * dt);
      velYaw = damp(velYaw, 0, 3.2, dt);
      velPitch = damp(velPitch, 0, 3.2, dt);
      if (simT - lastInteract > 4) {
        userYaw = ((((userYaw + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
        userYaw = damp(userYaw, 0, 0.7, dt);
        userPitch = damp(userPitch, 0, 0.7, dt);
      }
    }
    choreograph(dt);
    placeWaters(simT, true);
    applyHighlight(false);
    writeWaters();
    writeBonds(simT, true);
  }

  /* ---------- Tương tác kéo xoay ---------- */
  const ROT_K = 0.0065;
  const drag = { on: false, id: -1, x: 0, y: 0, t: 0 };
  const clampUserPitch = (p) => clamp(p, -MAX_TILT - REST_PITCH, MAX_TILT - REST_PITCH);
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  function requestStatic() {
    dirty = true;
    if (active && reduced && !disposed) {
      composeStatic();
      render();
      dirty = false;
    }
  }

  const onDown = (e) => {
    if (e.button > 0) return;
    drag.on = true;
    drag.id = e.pointerId;
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.t = now();
    velYaw = 0;
    velPitch = 0;
    lastInteract = simT;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* bỏ qua */ }
    canvas.style.cursor = 'grabbing';
  };
  const onMove = (e) => {
    if (!drag.on || e.pointerId !== drag.id) return;
    const t = now();
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    const dts = Math.max(8, t - drag.t) / 1000;
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.t = t;
    userYaw += dx * ROT_K;
    userPitch = clampUserPitch(userPitch + dy * ROT_K);
    if (!reduced) {
      velYaw = lerp(velYaw, (dx * ROT_K) / dts, 0.5);
      velPitch = lerp(velPitch, (dy * ROT_K) / dts, 0.5);
    }
    lastInteract = simT;
    if (reduced && active) render();
  };
  const onUp = (e) => {
    if (!drag.on || e.pointerId !== drag.id) return;
    drag.on = false;
    if (now() - drag.t > 90) { velYaw = 0; velPitch = 0; }
    try { canvas.releasePointerCapture(e.pointerId); } catch { /* bỏ qua */ }
    canvas.style.cursor = 'grab';
    lastInteract = simT;
  };
  if (interactive) {
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
  }

  /* ---------- Kích thước & khung hình ---------- */
  function resize() {
    if (disposed) return;
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    renderer.setPixelRatio(Math.min(dpr, pixelRatioCap));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const tv = Math.tan((camera.fov * DEG) / 2);
    const dist = Math.max(FIT_HALF_W / (tv * camera.aspect), FIT_HALF_H / tv) + 2;
    camera.position.set(0, 0, dist);
    camera.near = Math.max(1, dist - 25);
    camera.far = dist + 30;
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    const pxPerA = h / 2 / (dist * tv);
    const nextScale = mapRange(pxPerA, 13, 21, 1.22, 1);
    if (Math.abs(nextScale - atomScale) > 0.005) {
      atomScale = nextScale;
      writeChainSticks();
      applyHighlight(true);
      writeWaters();
      writeBonds(simT, !reduced);
    }
    if (active) {
      if (reduced) { composeStatic(); dirty = false; }
      render();
    }
  }
  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => resize());
    ro.observe(container);
  }

  /* ---------- Khởi tạo ---------- */
  applyHighlight(true);
  if (reduced) composeStatic();
  else {
    placeWaters(0, true);
    writeWaters();
    writeBonds(0, true);
  }
  resize();

  let raf = 0;
  let last = 0;
  function tick(dt = 1 / 60) {
    if (!active || disposed) return;
    if (reduced) {
      if (dirty) {
        composeStatic();
        render();
        dirty = false;
      }
      return;
    }
    update(clamp(Number.isFinite(dt) ? dt : 0, 0, 1 / 20));
    render();
  }
  if (autoLoop && typeof requestAnimationFrame === 'function') {
    const loop = (t) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? (t - last) / 1000 : 1 / 60;
      last = t;
      tick(dt, t / 1000);
    };
    raf = requestAnimationFrame(loop);
  }

  return {
    canvas,
    tick,
    setActive(v) {
      active = !!v;
      if (active) {
        dirty = true;
        last = 0;
      }
    },
    resize,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      ro?.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      for (const m of [bigMesh, smallMesh, stickMesh, dashMesh]) m.dispose();
      for (const g of [bigGeo, smallGeo, stickGeo, dashGeo, quad, haloGeo]) g.dispose();
      for (const m of [atomMat, dashMat, haloMat]) m.dispose();
      envRT.dispose();
      scene.environment = null;
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
    setBonding(t) {
      bondTarget = clamp(Number(t) || 0, 0, 1);
      if (reduced) requestStatic();
    },
    setHighlight(on) {
      hlTarget = on ? 1 : 0;
      if (reduced) requestStatic();
    },
    setAutoRotate(on) {
      autoRotate = !!on;
      if (reduced) requestStatic();
    },
  };
}
