/* =========================================================
   CLIMASOLE — Vòng đời sử dụng: vòng tròn 5 giai đoạn điều khiển bằng cuộn
   mountLifecycle(container, { reducedMotion }) →
     { setProgress(t), setActive(bool), destroy(), stageCount }

   - Section chứa component được ghim (ScrollTrigger) và gọi setProgress(t ∈ [0,1])
     ở mỗi lần cuộn. t thô được làm mượt bằng damping trên gsap.ticker.
   - Ánh xạ t → giai đoạn: 5 vùng bằng nhau, mỗi vùng có đoạn "dừng" ở giữa và
     đoạn chuyển mượt (smoothstep) ở ranh giới 0.2 / 0.4 / 0.6 / 0.8.
     Tâm vùng (t = 0.1, 0.3, 0.5, 0.7, 0.9) là lúc giai đoạn đứng yên hoàn toàn.
   - Chỉ dùng transform / opacity / stroke; không filter.
   - Cần GSAP global; DrawSVGPlugin dùng nếu có (có phương án dự phòng).
   ========================================================= */
import { clamp, lerp, damp, smoothstep, mulberry32 } from '../utils.js';
import { sampleOutline, insetOutline, pointInPolygon, distanceToPolygon } from '../data/insole-outline.js';

const NS = 'http://www.w3.org/2000/svg';
const VB = 640;
const CX = 320;
const CY = 320;
const N = 5;
const STEP = 360 / N;
const DEG = Math.PI / 180;
const TRANSITION = 0.12; // bề rộng (theo t) của mỗi đoạn chuyển giai đoạn
const FOLLOW = 6.5; // hệ số damping của giá trị cuộn
const f2 = (n) => Math.round(n * 100) / 100;

const STAGES = [
  {
    num: '01',
    title: 'Sử dụng',
    text: 'Chọn chế độ phù hợp với thời tiết và mang giày như bình thường.',
    lines: ['Sử dụng'],
    icon: 'use',
  },
  {
    num: '02',
    title: 'Tháo rời',
    text: 'Tháo các lớp khi cần vệ sinh hoặc làm khô.',
    lines: ['Tháo rời'],
    icon: 'split',
  },
  {
    num: '03',
    title: 'Bảo trì',
    text: 'Vệ sinh lớp cotton, làm khô lớp chức năng.',
    lines: ['Bảo trì'],
    icon: 'care',
  },
  {
    num: '04',
    title: 'Tái sử dụng',
    text: 'Lắp lại khi các bộ phận đã khô và sạch; giữ đế nền và những bộ phận còn đáp ứng yêu cầu.',
    lines: ['Tái sử dụng'],
    icon: 'reuse',
  },
  {
    num: '05',
    title: 'Thay thế bộ phận',
    text: 'Chỉ thay bộ phận xuống cấp, không vứt bỏ toàn bộ sản phẩm.',
    lines: ['Thay thế', 'bộ phận'],
    icon: 'swap',
  },
];

/* ---------- Biểu tượng nét (hộp 24×24, nét tròn) ---------- */
function sunRays(cx, cy, r1, r2, n = 8) {
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    d += `M${f2(cx + Math.cos(a) * r1)} ${f2(cy + Math.sin(a) * r1)}L${f2(cx + Math.cos(a) * r2)} ${f2(cy + Math.sin(a) * r2)}`;
  }
  return d;
}
const ICONS = {
  // Giày nhìn ngang
  use: [
    'M3.2 16.2V8.9c0-.6.5-1 1.1-.9l2.4.5c.6.1 1.2 0 1.7-.4L9.6 7l3.2 4.1c.4.5 1 .9 1.7 1l4 .7c1.6.3 2.7 1.6 2.7 3.2v.2',
    'M2.6 16.2h19v1.1c0 .8-.6 1.4-1.4 1.4H4c-.8 0-1.4-.6-1.4-1.4z',
    'M10.3 9.6l1.6-1.1M11.6 11.3l1.6-1.1',
  ],
  // Ba lớp tách rời
  split: [
    'M6 4h11.6l-2.3 2.8H3.7z',
    'M6 10.6h11.6l-2.3 2.8H3.7z',
    'M6 17.2h11.6l-2.3 2.8H3.7z',
    'M20.6 8.4V3.4m-1.6 1.6 1.6-1.6 1.6 1.6M20.6 15.6v5m-1.6-1.6 1.6 1.6 1.6-1.6',
  ],
  // Giọt nước + mặt trời nhỏ (giặt & phơi)
  care: [
    'M8.6 5.2c2.5 3.1 4 5.3 4 7.5a4 4 0 0 1-8 0c0-2.2 1.5-4.4 4-7.5z',
    'M6.9 13.4a1.8 1.8 0 0 0 1.6 1.8',
    'M17.6 5.1a2.3 2.3 0 1 1 0 4.6a2.3 2.3 0 1 1 0-4.6z',
    sunRays(17.6, 7.4, 3.9, 5.3),
    'M14.4 18.4c.9-.7 1.8-.7 2.7 0s1.8.7 2.7 0',
  ],
  // Mũi tên vòng + dấu tích
  reuse: ['M19.5 12a7.5 7.5 0 1 1-2.2-5.3', 'M14.3 6.44L17.3 6.7l-.26-3', 'M8.5 12.2l2.4 2.4 4.6-4.8'],
  // Lớp giữa trượt ra
  swap: ['M5.6 4h11.2l-2.2 2.8H3.4z', 'M5.6 17.2h11.2l-2.2 2.8H3.4z', 'M11 10.6h11.2L20 13.4H8.8z', 'M2.4 11.3h3.8M3.6 13.3h2.6'],
};

/* ---------- Tiện ích SVG ---------- */
let uid = 0;

function el(tag, attrs, parent) {
  const n = document.createElementNS(NS, tag);
  if (attrs) {
    for (const k in attrs) {
      const v = attrs[k];
      if (v != null) n.setAttribute(k, v);
    }
  }
  if (parent) parent.appendChild(n);
  return n;
}
const polyPath = (pts, close = true) =>
  pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f2(x)} ${f2(y)}`).join('') + (close ? 'Z' : '');
const ringPoint = (r, aDeg) => [CX + r * Math.sin(aDeg * DEG), CY - r * Math.cos(aDeg * DEG)];
/** 1 tại c, giảm mượt về 0 khi |s − c| ≥ r. */
const near = (s, c, r) => 1 - smoothstep(0, r, Math.abs(s - c));
const ease3 = (x) => x * x * (3 - 2 * x);

/* ---------- Ánh xạ tiến trình ---------- */
/** t → chỉ số giai đoạn liên tục s ∈ [0, 4] dạng bậc thang mượt. */
function stageOf(t) {
  let s = 0;
  for (let k = 1; k < N; k++) s += smoothstep(k / N - TRANSITION / 2, k / N + TRANSITION / 2, t);
  return s;
}
/** t → vị trí tuyến tính của chấm đánh dấu trên vòng (đơn vị giai đoạn). */
const markerOf = (t) => clamp(t * N - 0.5, 0, N - 1);

/* =========================================================
   Hình miếng lót 3/4 (nhìn chéo từ trên) — dựng một lần
   ========================================================= */
const L = 224; // chiều dài miếng lót (đơn vị thiết kế, vùng tâm bán kính 150)
const YAW = -14 * DEG;
const TILT = 0.5;
const cosY = Math.cos(YAW);
const sinY = Math.sin(YAW);
const proj = (u, v) => {
  const px = (u - 0.5) * L;
  const py = (v + 0.015) * L;
  return [px * cosY - py * sinY, (px * sinY + py * cosY) * TILT];
};
const THICK = { c: 6, f: 8, b: 11 };

/** Mặt bên của tấm (quét đường viền xuống theo độ dày). */
function slabSide(P, th) {
  let iMin = 0;
  let iMax = 0;
  P.forEach(([x], i) => {
    if (x < P[iMin][0]) iMin = i;
    if (x > P[iMax][0]) iMax = i;
  });
  const n = P.length;
  const chain = (a, b) => {
    const out = [];
    for (let i = a; ; i = (i + 1) % n) {
      out.push(P[i]);
      if (i === b) break;
    }
    return out;
  };
  const A = chain(iMin, iMax);
  const B = chain(iMax, iMin);
  const avg = (c) => c.reduce((s, p) => s + p[1], 0) / c.length;
  const aUpper = avg(A) < avg(B);
  const upper = aUpper ? A : B.slice().reverse();
  const lower = aUpper ? B : A.slice().reverse();
  return polyPath([...upper, ...lower.map(([x, y]) => [x, y + th])]);
}

function buildGeometry() {
  const uv = sampleOutline(5);
  const P = uv.map(([u, v]) => proj(u, v));
  const face = polyPath(P);
  const projPoly = (poly) => polyPath(poly.map(([u, v]) => proj(u, v)));

  // Lỗ thông khí (lớp AIR) — lưới so le, to hơn ở gót và vùng mũi bàn chân
  const holesPoly = sampleOutline(4);
  let holes = '';
  let col = 0;
  for (let u = 0.09; u < 0.95; u += 0.07, col++) {
    for (let v = -0.19 + (col % 2 ? 0.03 : 0); v < 0.17; v += 0.06) {
      const r = u < 0.28 ? 0.019 : u > 0.62 && u < 0.84 ? 0.018 : u > 0.86 ? 0.013 : 0.0155;
      if (!pointInPolygon([u, v], holesPoly) || distanceToPolygon([u, v], holesPoly) < r + 0.026) continue;
      const [x, y] = proj(u, v);
      const rx = r * L;
      const ry = rx * TILT;
      holes += `M${f2(x - rx)} ${f2(y)}a${f2(rx)} ${f2(ry)} 0 1 0 ${f2(2 * rx)} 0a${f2(rx)} ${f2(ry)} 0 1 0 ${f2(-2 * rx)} 0Z`;
    }
  }

  // Vân dệt kim của lớp cotton — các hàng nét đứt chạy dọc miếng lót
  let ribs = '';
  for (let v = -0.15; v <= 0.135; v += 0.041) {
    let start = null;
    for (let u = 0; u <= 1.0001; u += 0.004) {
      const ok = u < 1 && pointInPolygon([u, v], holesPoly) && distanceToPolygon([u, v], holesPoly) > 0.042;
      if (ok && start == null) start = u;
      if (!ok && start != null) {
        const end = u - 0.004;
        if (end - start > 0.03) {
          const a = proj(start, v);
          const b = proj(end, v);
          ribs += `M${f2(a[0])} ${f2(a[1])}L${f2(b[0])} ${f2(b[1])}`;
        }
        start = null;
      }
    }
  }

  // Vết xuống cấp (chỉ hiện trên lớp chức năng cũ ở giai đoạn 05)
  const crackSets = [
    [[0.2, 0.06], [0.24, 0.02], [0.27, 0.05], [0.31, -0.01]],
    [[0.62, -0.08], [0.66, -0.04], [0.69, -0.07], [0.74, -0.02]],
    [[0.46, 0.1], [0.5, 0.07], [0.53, 0.09]],
  ];
  const cracks = crackSets.map((pts) => polyPath(pts.map(([u, v]) => proj(u, v)), false)).join('');

  let iL = 0;
  let iR = 0;
  P.forEach(([x], i) => {
    if (x < P[iL][0]) iL = i;
    if (x > P[iR][0]) iR = i;
  });

  return {
    face,
    sides: { c: slabSide(P, THICK.c), f: slabSide(P, THICK.f), b: slabSide(P, THICK.b) },
    stitch: projPoly(insetOutline(uv, 0.026)),
    rim: projPoly(insetOutline(uv, 0.032)),
    glow: projPoly(insetOutline(uv, -0.034)),
    holes,
    ribs,
    cracks,
    heel: P[iL],
    toe: P[iR],
    front: proj(0.58, 0.168),
  };
}

/* =========================================================
   Tư thế của từng lớp ở mỗi giai đoạn (vùng tâm, bán kính ~150)
   c = lớp cotton · f = lớp chức năng hiện tại · n = lớp chức năng mới · b = đế nền
   ========================================================= */
const lay = (x, y, s = 1, r = 0, o = 1) => ({ x, y, s, r, o });
const ASM = 18; // cao độ mặt đế nền khi lắp hoàn chỉnh
const ASSEMBLED = {
  c: lay(0, ASM - THICK.f - THICK.c),
  f: lay(0, ASM - THICK.f),
  n: lay(150, ASM - THICK.f, 1, 0, 0),
  b: lay(0, ASM),
};
const POSES = [
  ASSEMBLED, // 01 Sử dụng
  { c: lay(0, -70), f: lay(0, -2), n: lay(150, -2, 1, 0, 0), b: lay(0, 64) }, // 02 Tháo rời
  { c: lay(-58, -50, 0.64, -5), f: lay(60, -2, 0.64, 4), n: lay(150, -2, 0.64, 0, 0), b: lay(0, 74, 0.9) }, // 03 Bảo trì
  ASSEMBLED, // 04 Tái sử dụng
  { c: lay(24, -60, 0.84), f: lay(-102, -8, 0.46, 0, 0.55), n: lay(24, -6, 0.84), b: lay(24, 48, 0.84) }, // 05 Thay thế
];
// Trễ pha (khoảng con của đoạn chuyển) — tạo nhịp xếp tầng tự nhiên
const STAGGER = { c: [0, 0.78], f: [0.1, 0.88], n: [0.2, 1], b: [0.2, 1] };
const STAGGER_SWAP = { c: [0, 0.7], f: [0, 0.72], n: [0.28, 1], b: [0.1, 0.9] };
const LAYERS = ['b', 'f', 'n', 'c'];

/* =========================================================
   mountLifecycle
   ========================================================= */
export function mountLifecycle(container, options = {}) {
  const { reducedMotion = false } = options;
  const { gsap, DrawSVGPlugin, CustomEase } = window;
  if (!gsap) throw new Error('[lifecycle] Cần nạp GSAP trước (window.gsap).');
  if (DrawSVGPlugin) gsap.registerPlugin(DrawSVGPlugin);
  let EASE = 'expo.out';
  try {
    if (CustomEase && CustomEase.get && CustomEase.get('climaOut')) EASE = 'climaOut';
  } catch {
    /* giữ expo.out */
  }

  const id = `lc${++uid}`;
  const css = getComputedStyle(container);
  const tok = (name, fb) => (css.getPropertyValue(name) || '').trim() || fb;
  const C = {
    forest: tok('--c-forest', '#174C43'),
    cream: tok('--c-cream', '#F5F1E6'),
    sun: tok('--c-sun', '#EBC64B'),
    rain: tok('--c-rain', '#76B6C9'),
    rainDeep: tok('--c-rain-deep', '#3F8AA1'),
    ink: tok('--c-ink', '#26332D'),
    paper: '#FBF8F0',
    comfort: '#EAD9BC',
    comfortSide: '#D9C29E',
    comfortLine: '#A98B62',
    air: '#9DC58B',
    airSide: '#7FAD6D',
    airVoid: '#5E8A55',
    airLine: '#4E7848',
    base: '#8D928E',
    baseSide: '#6F7571',
    baseLine: '#4C5350',
    worn: '#B9B4A0',
  };
  const geo = buildGeometry();

  /* ---------- DOM ---------- */
  const root = document.createElement('div');
  root.className = 'lifecycle-ring' + (reducedMotion ? ' is-reduced' : '');
  const stageEl = document.createElement('div');
  stageEl.className = 'lifecycle-ring__stage';
  root.appendChild(stageEl);

  const svg = el('svg', {
    class: 'lifecycle-ring__svg',
    viewBox: `0 0 ${VB} ${VB}`,
    'aria-hidden': 'true',
    focusable: 'false',
  });
  stageEl.appendChild(svg);

  const defs = el('defs', null, svg);
  const halo = el('radialGradient', { id: `${id}-halo` }, defs);
  el('stop', { offset: '0', 'stop-color': C.sun, 'stop-opacity': '0.75' }, halo);
  el('stop', { offset: '0.45', 'stop-color': C.sun, 'stop-opacity': '0.28' }, halo);
  el('stop', { offset: '1', 'stop-color': C.sun, 'stop-opacity': '0' }, halo);
  const shade = el('radialGradient', { id: `${id}-shade` }, defs);
  el('stop', { offset: '0', 'stop-color': C.ink, 'stop-opacity': '0.2' }, shade);
  el('stop', { offset: '1', 'stop-color': C.ink, 'stop-opacity': '0' }, shade);

  // 1 — Vòng (quay cả khối): nét chì, vạch chia, đoạn nối vòng, cung tiến trình
  const ringG = el('g', { class: 'lc-ring' }, svg);
  const sketch = el('path', { class: 'lc-sketch', fill: 'none', stroke: C.ink }, ringG);
  const ticks = el('path', { class: 'lc-ticks', fill: 'none', stroke: C.ink }, ringG);
  const loop = el('path', { class: 'lc-loop', fill: 'none', stroke: C.forest, 'stroke-linecap': 'round' }, ringG);
  const chevron = el(
    'path',
    { class: 'lc-chevron', fill: 'none', stroke: C.forest, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
    ringG
  );
  const arc = el('path', { class: 'lc-arc', fill: 'none', stroke: C.forest, 'stroke-linecap': 'round' }, ringG);

  // 2 — Chấm đánh dấu (vàng nắng + quầng sáng)
  const markerG = el('g', { class: 'lc-marker' }, svg);
  const haloC = el('circle', { r: 1, fill: `url(#${id}-halo)` }, markerG);
  const dotC = el('circle', { fill: C.sun, stroke: C.paper }, markerG);

  // 3 — Miếng lót ở tâm
  const centerG = el('g', { class: 'lc-center' }, svg);
  const floatG = el('g', null, centerG);
  const shadow = el('ellipse', { rx: 118, ry: 22, fill: `url(#${id}-shade)` }, floatG);

  const ns = { 'vector-effect': 'non-scaling-stroke' };
  const lineAttrs = (stroke, w, extra) => ({ fill: 'none', stroke, 'stroke-width': w, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', ...ns, ...extra });

  function slab(cls) {
    const g = el('g', { class: `lc-layer lc-layer--${cls}` }, floatG);
    const inner = el('g', null, g);
    return { g, inner };
  }
  const sideAttrs = (fill, stroke) => ({ ...lineAttrs(stroke, 1.2), fill });
  const layers = {};
  // Đế nền
  layers.b = slab('base');
  const baseGlowWide = el('path', { d: geo.glow, ...lineAttrs(C.forest, 9), opacity: 0 }, layers.b.inner);
  el('path', { d: geo.sides.b, ...sideAttrs(C.baseSide, C.baseLine) }, layers.b.inner);
  el('path', { d: geo.face, fill: C.base, stroke: C.baseLine, 'stroke-width': 1.2, ...ns }, layers.b.inner);
  el('path', { d: geo.rim, ...lineAttrs('#FFFFFF', 1, { 'stroke-opacity': 0.22 }) }, layers.b.inner);
  const baseGlow = el('path', { d: geo.glow, ...lineAttrs(C.forest, 2.2), opacity: 0 }, layers.b.inner);

  // Lớp chức năng AIR (dựng 2 bản: bản đang dùng và bản mới thay vào)
  function airLayer(cls) {
    const L2 = slab(cls);
    el('path', { d: geo.sides.f, ...sideAttrs(C.airSide, C.airLine) }, L2.inner);
    el('path', { d: geo.face, fill: C.air, stroke: C.airLine, 'stroke-width': 1.2, ...ns }, L2.inner);
    el('path', { d: geo.holes, fill: C.airVoid }, L2.inner);
    el('path', { d: geo.rim, ...lineAttrs(C.airLine, 0.9, { 'stroke-opacity': 0.45 }) }, L2.inner);
    return L2;
  }
  layers.f = airLayer('air');
  const wornFill = el('path', { d: geo.face, fill: C.worn, opacity: 0 }, layers.f.inner);
  const wornCracks = el('path', { d: geo.cracks, ...lineAttrs(C.baseLine, 1.3), opacity: 0 }, layers.f.inner);
  layers.n = airLayer('air-new');
  const sparkle = el(
    'path',
    { d: 'M0-8L1.8-1.8 8 0 1.8 1.8 0 8-1.8 1.8-8 0-1.8-1.8Z', fill: C.sun, stroke: C.forest, 'stroke-width': 1, ...ns, opacity: 0 },
    floatG
  );

  // Lớp cotton (trên cùng)
  layers.c = slab('comfort');
  el('path', { d: geo.sides.c, ...sideAttrs(C.comfortSide, C.comfortLine) }, layers.c.inner);
  el('path', { d: geo.face, fill: C.comfort, stroke: C.comfortLine, 'stroke-width': 1.2, ...ns }, layers.c.inner);
  el('path', { d: geo.ribs, ...lineAttrs(C.comfortLine, 0.9, { 'stroke-dasharray': '1.2 2.6', 'stroke-opacity': 0.55 }) }, layers.c.inner);
  el('path', { d: geo.stitch, ...lineAttrs(C.comfortLine, 1.1, { 'stroke-dasharray': '3.2 2.6' }) }, layers.c.inner);

  // Đường dóng lắp ráp (giai đoạn Tháo rời)
  const guides = el('path', { ...lineAttrs(C.ink, 1, { 'stroke-dasharray': '2 4', 'stroke-opacity': 0.5 }), opacity: 0 }, floatG);

  // Giọt nước (giặt) + mặt trời và hơi ẩm bốc lên (phơi khô)
  const dropsG = el('g', { opacity: 0 }, floatG);
  const drops = [-84, -58, -32].map((x) =>
    el(
      'path',
      { d: 'M0-7C2.9-3 4.4-.6 4.4 1.8a4.4 4.4 0 0 1-8.8 0C-4.4-.6-2.9-3 0-7z', fill: C.rain, stroke: C.rainDeep, 'stroke-width': 1.1, ...ns, 'data-x': x },
      dropsG
    )
  );
  const sunG = el('g', { opacity: 0 }, floatG);
  const sunPos = [100, -66];
  const sunRot = el('g', null, sunG);
  el('path', { d: sunRays(0, 0, 15, 21, 10), ...lineAttrs(C.sun, 2.4) }, sunRot);
  el('circle', { r: 10.5, fill: C.sun, stroke: '#C9A53A', 'stroke-width': 1.2, ...ns }, sunG);
  const vapors = [
    [44, -30],
    [62, -36],
    [80, -28],
  ].map(([x, y]) => el('path', { d: 'M0 0c-3-4 3-6 0-10s3-6 0-10', ...lineAttrs(C.rainDeep, 1.4), 'data-x': x, 'data-y': y }, sunG));

  // Dấu tích vẽ tay (giai đoạn Tái sử dụng)
  const check = el('path', {
    d: 'M54 -40C59 -35 62.5 -31 65.5 -24.5C72 -39 83 -55 100 -67',
    fill: 'none',
    stroke: C.forest,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    opacity: 0,
  }, floatG);

  // Nhãn "Giữ đế nền"
  const keepG = el('g', { class: 'lc-keep', opacity: 0 }, floatG);
  const keepLine = el('path', { ...lineAttrs(C.forest, 1.3) }, keepG);
  const keepDot = el('circle', { r: 2.6, fill: C.forest }, keepG);
  const keepPill = el('rect', { fill: C.forest }, keepG);
  const keepText = el('text', { class: 'lc-keep__text', 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: C.cream }, keepG);
  keepText.textContent = 'Giữ đế nền';

  // 4 — Nút giai đoạn: nền giấy + biểu tượng xanh; khi kích hoạt, đĩa xanh "loang" từ tâm
  //     (clip tròn) và để lộ bản biểu tượng màu kem bên trong — không lúc nào bị đục màu.
  const nodesG = el('g', { class: 'lc-nodes' }, svg);
  const iconAttrs = { fill: 'none', 'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  const nodes = STAGES.map((st, i) => {
    const g = el('g', { class: 'lc-node' }, nodesG);
    const disc = el('circle', { class: 'lc-node__disc', fill: C.paper, stroke: C.forest }, g);
    const icon = el('g', { class: 'lc-node__icon', stroke: C.forest, ...iconAttrs }, g);
    const clip = el('clipPath', { id: `${id}-node${i}` }, defs);
    const clipC = el('circle', { r: 0 }, clip);
    const lit = el('g', { 'clip-path': `url(#${id}-node${i})` }, g);
    const fillC = el('circle', { class: 'lc-node__fill', fill: C.forest }, lit);
    const iconLit = el('g', { class: 'lc-node__icon', stroke: C.cream, ...iconAttrs }, lit);
    ICONS[st.icon].forEach((d) => {
      el('path', { d, ...ns }, icon);
      el('path', { d, ...ns }, iconLit);
    });
    return { g, disc, icon, iconLit, clipC, fillC, lit };
  });

  // 5 — Nhãn số + tên giai đoạn (luôn đứng thẳng)
  const tagsG = el('g', { class: 'lc-tags' }, svg);
  const tags = STAGES.map((st) => {
    const text = el('text', { class: 'lc-tag', 'text-anchor': 'middle' }, tagsG);
    const num = el('tspan', { class: 'lc-tag__num', x: 0 }, text);
    num.textContent = st.num;
    const lines = st.lines.map((ln) => {
      const t = el('tspan', { class: 'lc-tag__label', x: 0 }, text);
      t.textContent = ln;
      return t;
    });
    return { text, num, lines, box: { w: 40, h: 40, ox: 0, oy: 0 } };
  });

  // Chú thích (chữ thật, đọc được bằng trình đọc màn hình)
  const list = document.createElement('ol');
  list.className = 'lifecycle-ring__captions';
  list.setAttribute('aria-label', 'Các giai đoạn trong vòng đời sử dụng CLIMASOLE');
  const items = STAGES.map((st) => {
    const li = document.createElement('li');
    li.className = 'lifecycle-ring__caption';
    const num = document.createElement('span');
    num.className = 'lifecycle-ring__num';
    num.textContent = st.num;
    const body = document.createElement('span');
    body.className = 'lifecycle-ring__body';
    const title = document.createElement('span');
    title.className = 'lifecycle-ring__title';
    title.textContent = st.title;
    const text = document.createElement('span');
    text.className = 'lifecycle-ring__text';
    text.textContent = st.text;
    body.append(title, text);
    li.append(num, body);
    list.appendChild(li);
    return li;
  });
  root.appendChild(list);
  container.appendChild(root);

  /* ---------- Bố cục (phụ thuộc bề rộng thực) ---------- */
  let k = 1; // px trên mỗi đơn vị viewBox
  let compact = false;
  let R = 200;
  let nodeR = 30;
  let cs = 1; // tỉ lệ vùng tâm
  let gapTag = 8;
  let arcDraw = null;
  let checkDraw = null;
  let laidOutWidth = 0;

  function makeDraw(path) {
    if (DrawSVGPlugin) {
      const tw = gsap.fromTo(path, { drawSVG: '0% 0%' }, { drawSVG: '0% 100%', ease: 'none', paused: true, immediateRender: true });
      return { set: (p) => tw.progress(p), kill: () => tw.kill() };
    }
    const len = path.getTotalLength ? path.getTotalLength() : 1000;
    path.style.strokeDasharray = `0 ${len + 1}`;
    return {
      set: (p) => {
        path.style.strokeDasharray = `${f2(len * p)} ${f2(len + 1)}`;
      },
      kill: () => {},
    };
  }

  function measureTag(tag, fsN, fsL) {
    tag.num.setAttribute('font-size', f2(fsN));
    tag.num.setAttribute('y', 0);
    tag.lines.forEach((ln, i) => {
      ln.setAttribute('font-size', f2(fsL));
      ln.setAttribute('y', f2(fsN * 0.42 + fsL * (1.12 + i * 1.18)));
      ln.style.display = compact ? 'none' : '';
    });
    let b = null;
    try {
      b = tag.text.getBBox();
    } catch {
      b = null;
    }
    if (!b || !b.width) {
      const chars = compact ? 2 : Math.max(...tag.lines.map((l) => l.textContent.length));
      const w = compact ? fsN * 1.1 : chars * fsL * 0.62;
      const h = compact ? fsN : fsN + tag.lines.length * fsL * 1.18;
      b = { x: -w / 2, y: -fsN * 0.8, width: w, height: h };
    }
    tag.box = { w: b.width, h: b.height, ox: b.x + b.width / 2, oy: b.y + b.height / 2 };
  }

  function layout() {
    const w = stageEl.getBoundingClientRect().width || svg.getBoundingClientRect().width || VB;
    laidOutWidth = w;
    k = w / VB;
    compact = w < 460;
    nodeR = compact ? 37 : 29;
    gapTag = (compact ? 5 : 8) / k;
    const fsN = (compact ? 15 : 17.5) / k;
    const fsL = 13 / k;
    root.classList.toggle('is-compact', compact);
    tags.forEach((t) => measureTag(t, fsN, fsL));
    const twMax = Math.max(...tags.map((t) => t.box.w));
    const thMax = Math.max(...tags.map((t) => t.box.h));
    const pad = 3 / k + 2;
    R = Math.min(CX - pad - nodeR - gapTag - twMax, CY - pad - nodeR * 1.25 - gapTag - thMax, 262);

    // Vòng nét chì vẽ tay (2 vòng, lệch nhẹ — tất định)
    const rnd = mulberry32(20261127);
    const pts = [];
    const steps = 120;
    const o1 = rnd() * 6;
    const o2 = rnd() * 6;
    for (let i = 0; i <= steps * 2; i++) {
      const a = (i / steps) * 360;
      const wob = Math.sin(a * DEG * 3 + o1) * 1.1 + Math.sin(a * DEG * 7 + o2) * 0.6 + (i > steps ? 1.6 : 0);
      pts.push(ringPoint(R + wob, a + 2));
    }
    sketch.setAttribute('d', polyPath(pts, false));
    sketch.setAttribute('stroke-width', f2(1 / k));

    let td = '';
    for (let a = 0; a < 360; a += 5) {
      if (a % STEP === 0) continue;
      const long = a % 15 === 0;
      const p1 = ringPoint(R - 8 / k - 3, a);
      const p2 = ringPoint(R - (long ? 15 : 11) / k - 3, a);
      td += `M${f2(p1[0])} ${f2(p1[1])}L${f2(p2[0])} ${f2(p2[1])}`;
    }
    ticks.setAttribute('d', td);
    ticks.setAttribute('stroke-width', f2(1 / k));

    // Đoạn nối 05 → 01: nét đứt gợi vòng lặp tiếp diễn
    const a0 = ringPoint(R, STEP * (N - 1));
    const a1 = ringPoint(R, 360);
    loop.setAttribute('d', `M${f2(a0[0])} ${f2(a0[1])}A${f2(R)} ${f2(R)} 0 0 1 ${f2(a1[0])} ${f2(a1[1])}`);
    loop.setAttribute('stroke-width', f2(1.6 / k));
    loop.setAttribute('stroke-dasharray', `${f2(1 / k)} ${f2(6 / k)}`);
    const cm = ringPoint(R, 360 - STEP / 2);
    const cz = 5 / k;
    chevron.setAttribute('d', `M${f2(-cz * 0.8)} ${f2(-cz)}L${f2(cz * 0.4)} 0L${f2(-cz * 0.8)} ${f2(cz)}`);
    chevron.setAttribute('transform', `translate(${f2(cm[0])} ${f2(cm[1])}) rotate(${360 - STEP / 2})`);
    chevron.setAttribute('stroke-width', f2(1.8 / k));

    arc.setAttribute('d', `M${CX} ${f2(CY - R)}A${f2(R)} ${f2(R)} 0 1 1 ${CX} ${f2(CY + R)}A${f2(R)} ${f2(R)} 0 1 1 ${CX} ${f2(CY - R)}`);
    arc.setAttribute('stroke-width', f2(3.4 / k));
    if (arcDraw) arcDraw.kill();
    arcDraw = makeDraw(arc);

    dotC.setAttribute('r', f2(5.5 / k));
    dotC.setAttribute('stroke-width', f2(2 / k));

    nodes.forEach((nd) => {
      nd.disc.setAttribute('r', nodeR);
      nd.fillC.setAttribute('r', nodeR + 1);
      nd.disc.setAttribute('stroke-width', f2(1.5 / k));
      const sc = (nodeR * 1.12) / 24;
      const tf = `scale(${f2(sc)}) translate(-12 -12)`;
      nd.icon.setAttribute('transform', tf);
      nd.iconLit.setAttribute('transform', tf);
    });

    // Vùng tâm
    const region = R - nodeR * 1.25 - 8 / k;
    cs = region / 150;
    centerG.setAttribute('transform', `translate(${CX} ${CY + 4}) scale(${f2(cs)})`);
    check.setAttribute('stroke-width', f2(4.2 / (k * cs)));
    if (!checkDraw) checkDraw = makeDraw(check);

    const fsT = 11.5 / (k * cs);
    keepText.setAttribute('font-size', f2(fsT));
    let tw = 0;
    try {
      tw = keepText.getComputedTextLength();
    } catch {
      tw = 0;
    }
    if (!tw) tw = fsT * 6;
    const ph = fsT * 2.1;
    const pw = tw + fsT * 1.7;
    keepPill.setAttribute('x', f2(-pw / 2));
    keepPill.setAttribute('y', f2(-ph / 2));
    keepPill.setAttribute('width', f2(pw));
    keepPill.setAttribute('height', f2(ph));
    keepPill.setAttribute('rx', f2(ph / 2));
    keepG.dataset.ph = ph;
  }

  /* ---------- Vẽ một khung hình ---------- */
  let time = 0;
  let idle = 0;

  function setLit(nd, w) {
    nd.clipC.setAttribute('r', f2(nodeR * 1.04 * w));
    if (w < 0.002) nd.lit.setAttribute('display', 'none');
    else nd.lit.removeAttribute('display');
    nd.disc.setAttribute('stroke-opacity', f2(0.42 + 0.58 * w));
    nd.icon.setAttribute('opacity', f2(0.6 + 0.4 * w));
  }

  function renderRing(s, m) {
    ringG.setAttribute('transform', `rotate(${f2(-s * STEP)} ${CX} ${CY})`);
    arcDraw.set(m / N);

    const am = (m - s) * STEP;
    const [mx, my] = ringPoint(R, am);
    // Khoảng cách tới nút gần nhất → chấm "neo" vào nút và quầng sáng ôm lấy nút
    const nearest = Math.abs(m - Math.round(m)) * STEP * DEG * R;
    const dock = 1 - smoothstep(nodeR * 0.4, nodeR * 1.6, nearest);
    const haloR = lerp(16 / k, nodeR * 1.25 + 16 / k, dock) * (1 + 0.06 * Math.sin(time * 2.1) * (0.4 + 0.6 * idle));
    markerG.setAttribute('transform', `translate(${f2(mx)} ${f2(my)})`);
    haloC.setAttribute('r', f2(haloR));
    dotC.setAttribute('opacity', f2(1 - dock * 0.9));

    for (let i = 0; i < N; i++) {
      const w = ease3(clamp(1 - Math.abs(s - i), 0, 1));
      const a = (i - s) * STEP;
      const sa = Math.sin(a * DEG);
      const ca = Math.cos(a * DEG);
      const x = CX + R * sa;
      const y = CY - R * ca;
      const sc = 1 + 0.25 * w;
      const nd = nodes[i];
      nd.g.setAttribute('transform', `translate(${f2(x)} ${f2(y)}) scale(${f2(sc)})`);
      setLit(nd, w);

      const tg = tags[i];
      const d = nodeR * sc + gapTag + Math.abs(sa) * (tg.box.w / 2) + Math.abs(ca) * (tg.box.h / 2);
      tg.text.setAttribute('transform', `translate(${f2(x + d * sa - tg.box.ox)} ${f2(y - d * ca - tg.box.oy)})`);
      tg.text.setAttribute('opacity', f2(0.6 + 0.4 * w));
    }
  }

  function poseAt(s) {
    const kk = clamp(Math.floor(s), 0, N - 2);
    const f = clamp(s - kk, 0, 1);
    const A = POSES[kk];
    const B = POSES[kk + 1];
    const stg = kk === 3 ? STAGGER_SWAP : STAGGER;
    const out = {};
    for (const key of LAYERS) {
      const p = smoothstep(stg[key][0], stg[key][1], f);
      const a = A[key];
      const b = B[key];
      out[key] = {
        x: lerp(a.x, b.x, p),
        y: lerp(a.y, b.y, p),
        s: lerp(a.s, b.s, p),
        r: lerp(a.r, b.r, p),
        o: lerp(a.o, b.o, p),
      };
    }
    return out;
  }

  function renderCenter(s) {
    const P = poseAt(s);
    const explode = near(s, 1, 0.7);
    const fl = Math.sin(time * 1.25) * 3 * idle;
    floatG.setAttribute('transform', `translate(0 ${f2(fl)})`);

    // Nhịp "thở" nhẹ khi các lớp đang tách
    const bob = (ph) => Math.sin(time * 1.25 + ph) * 2.4 * idle * explode;
    const extraY = { c: bob(0.9), f: bob(0.45), n: 0, b: 0 };
    for (const key of LAYERS) {
      const p = P[key];
      const lg = layers[key].g;
      if (p.o < 0.01) {
        lg.setAttribute('display', 'none');
        continue;
      }
      lg.removeAttribute('display');
      lg.setAttribute('transform', `translate(${f2(p.x)} ${f2(p.y + extraY[key])}) rotate(${f2(p.r)}) scale(${f2(p.s)})`);
      lg.setAttribute('opacity', f2(p.o));
    }

    // Bóng đổ dưới đế
    const b = P.b;
    shadow.setAttribute('transform', `translate(${f2(b.x)} ${f2(b.y + 40 * b.s)}) scale(${f2(b.s)})`);
    shadow.setAttribute('opacity', f2(0.75 - explode * 0.25));

    // Đường dóng khi tách lớp
    if (explode > 0.01) {
      const c = P.c;
      const top = (pt, L2) => [L2.x + pt[0] * L2.s, L2.y + pt[1] * L2.s];
      const h1 = top(geo.heel, c);
      const h2 = top(geo.heel, b);
      const t1 = top(geo.toe, c);
      const t2 = top(geo.toe, b);
      guides.setAttribute(
        'd',
        `M${f2(h1[0])} ${f2(h1[1] + THICK.c + 3)}L${f2(h2[0])} ${f2(h2[1] - 3)}M${f2(t1[0])} ${f2(t1[1] + THICK.c + 3)}L${f2(t2[0])} ${f2(t2[1] - 3)}`
      );
    }
    guides.setAttribute('opacity', f2(explode * 0.9));

    // Bảo trì: giọt nước rơi + mặt trời, hơi ẩm bốc lên
    const care = near(s, 2, 0.6);
    dropsG.setAttribute('opacity', f2(care));
    sunG.setAttribute('opacity', f2(care));
    if (care > 0.01) {
      drops.forEach((dp, i) => {
        const ph = (time * 0.7 + i * 0.37) % 1;
        const x = Number(dp.dataset.x) + P.c.x + 58;
        dp.setAttribute('transform', `translate(${f2(x)} ${f2(-114 + ph * 26 + (P.c.y + 50) * 0.8)}) scale(${f2(1.15 + 0.2 * Math.sin(ph * Math.PI))})`);
        dp.setAttribute('opacity', f2(Math.sin(ph * Math.PI)));
      });
      const sx = sunPos[0] + (P.f.x - 60);
      const sy = sunPos[1] + (P.f.y + 2);
      sunG.setAttribute('transform', `translate(${f2(sx)} ${f2(sy)})`);
      sunRot.setAttribute('transform', `rotate(${f2(time * 16)})`);
      vapors.forEach((vp, i) => {
        const ph = (time * 0.45 + i * 0.33) % 1;
        const vx = Number(vp.dataset.x) - sunPos[0];
        const vy = Number(vp.dataset.y) - sunPos[1] + 6 - ph * 12;
        vp.setAttribute('transform', `translate(${f2(vx)} ${f2(vy)})`);
        vp.setAttribute('opacity', f2(Math.sin(ph * Math.PI) * 0.8));
      });
    }

    // Tái sử dụng: dấu tích được vẽ khi các lớp đã lắp lại
    const chk = s <= 3 ? smoothstep(2.45, 2.95, s) : 1 - smoothstep(3.04, 3.36, s);
    checkDraw.set(chk);
    check.setAttribute('opacity', chk > 0.002 ? 1 : 0);

    // Thay thế: lớp cũ xuống cấp, trượt ra; lớp mới trượt vào; đế nền được giữ
    const worn = smoothstep(3.12, 3.7, s);
    wornFill.setAttribute('opacity', f2(worn * 0.62));
    wornCracks.setAttribute('opacity', f2(worn));
    const keep = smoothstep(3.35, 3.95, s);
    baseGlow.setAttribute('opacity', f2(keep));
    baseGlowWide.setAttribute('opacity', f2(keep * (0.14 + 0.06 * Math.sin(time * 2) * idle)));
    keepG.setAttribute('opacity', f2(keep));
    if (keep > 0.01) {
      const ph = Number(keepG.dataset.ph) || 24;
      const fx = b.x + geo.front[0] * b.s;
      const fy = b.y + (geo.front[1] + THICK.b) * b.s;
      const tx = fx - 6;
      const ty = fy + 14 + ph / 2 + (1 - keep) * 8;
      keepLine.setAttribute('d', `M${f2(fx)} ${f2(fy + 2)}L${f2(fx)} ${f2(ty - ph / 2)}`);
      keepDot.setAttribute('cx', f2(fx));
      keepDot.setAttribute('cy', f2(fy + 2));
      keepPill.setAttribute('transform', `translate(${f2(tx)} ${f2(ty)})`);
      keepText.setAttribute('transform', `translate(${f2(tx)} ${f2(ty)})`);
    }
    const spk = smoothstep(3.6, 4, s);
    if (spk > 0.01) {
      const n = P.n;
      const tw = 1 + 0.12 * Math.sin(time * 3) * idle;
      sparkle.setAttribute('transform', `translate(${f2(n.x + 96 * n.s)} ${f2(n.y - 26 * n.s)}) scale(${f2(spk * tw)}) rotate(${f2(time * 10 * idle)})`);
    }
    sparkle.setAttribute('opacity', f2(spk));
  }

  /* ---------- Chú thích ---------- */
  let activeIdx = -1;
  function showCaption(i, instant) {
    if (i === activeIdx) return;
    const prev = activeIdx;
    activeIdx = i;
    items.forEach((li, j) => {
      if (j === i) li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
      li.classList.toggle('is-current', j === i);
    });
    if (instant || reducedMotion) {
      items.forEach((li, j) => gsap.set(li, { opacity: j === i ? 1 : 0, y: 0 }));
      return;
    }
    items.forEach((li, j) => {
      if (j === i) return;
      if (j === prev || Number(gsap.getProperty(li, 'opacity')) > 0) {
        gsap.to(li, { opacity: 0, y: -12, duration: 0.32, ease: 'power2.in', overwrite: true });
      }
    });
    gsap.fromTo(items[i], { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.75, delay: 0.12, ease: EASE, overwrite: true });
  }

  /* ---------- Vòng lặp ---------- */
  let target = 0;
  let cur = 0;
  let hasTarget = false;
  let active = false;
  let destroyed = false;

  function renderAll(instant) {
    // Vẽ mọi khung khi đang hoạt động: chuyển động nghỉ (nổi nhẹ, giọt nước, nắng) phụ thuộc thời gian.
    const s = stageOf(cur);
    renderRing(s, markerOf(cur));
    renderCenter(s);
    showCaption(Math.round(s), instant);
  }

  function tick(_t, deltaMs) {
    const dt = Math.min((deltaMs || 16.7) / 1000, 0.05);
    time += dt;
    cur = damp(cur, target, FOLLOW, dt);
    if (Math.abs(cur - target) < 1e-5) cur = target;
    const s = stageOf(cur);
    const settled = Math.abs(cur - target) < 0.0015 && Math.abs(s - Math.round(s)) < 0.01;
    idle = damp(idle, settled ? 1 : 0, settled ? 1.6 : 7, dt);
    renderAll(false);
  }

  function renderStatic() {
    // Bố cục tĩnh (giảm chuyển động): vòng không quay, các nút như nhau, miếng lót lắp hoàn chỉnh
    ringG.setAttribute('transform', '');
    arcDraw.set((N - 1) / N);
    markerG.setAttribute('display', 'none');
    for (let i = 0; i < N; i++) {
      const a = i * STEP;
      const sa = Math.sin(a * DEG);
      const ca = Math.cos(a * DEG);
      const x = CX + R * sa;
      const y = CY - R * ca;
      const nd = nodes[i];
      nd.g.setAttribute('transform', `translate(${f2(x)} ${f2(y)})`);
      setLit(nd, 0);
      nd.disc.setAttribute('stroke-opacity', 1);
      nd.icon.setAttribute('opacity', 1);
      const tg = tags[i];
      const d = nodeR + gapTag + Math.abs(sa) * (tg.box.w / 2) + Math.abs(ca) * (tg.box.h / 2);
      tg.text.setAttribute('transform', `translate(${f2(x + d * sa - tg.box.ox)} ${f2(y - d * ca - tg.box.oy)})`);
      tg.text.setAttribute('opacity', 1);
    }
    idle = 0;
    renderCenter(0);
  }

  function relayoutAndRender() {
    if (destroyed) return;
    layout();
    if (reducedMotion) renderStatic();
    else renderAll(true);
  }

  layout();
  if (reducedMotion) {
    renderStatic();
  } else {
    renderAll(true);
  }

  const ro = new ResizeObserver(() => {
    const w = stageEl.getBoundingClientRect().width;
    if (Math.abs(w - laidOutWidth) > 0.5) relayoutAndRender();
  });
  ro.observe(stageEl);

  const onFonts = () => relayoutAndRender();
  if (document.fonts) {
    document.fonts.ready.then(onFonts);
    document.fonts.addEventListener?.('loadingdone', onFonts);
  }

  function setActive(on) {
    on = !!on && !reducedMotion && !destroyed;
    if (on === active) return;
    active = on;
    if (on) {
      cur = target; // tránh vòng quay "đuổi" lại một đoạn dài khi quay lại khu vực
      renderAll(true);
      gsap.ticker.add(tick);
    } else {
      gsap.ticker.remove(tick);
    }
  }

  function setProgress(t) {
    const v = clamp(Number(t) || 0, 0, 1);
    target = v;
    if (!hasTarget) {
      hasTarget = true;
      cur = v;
      if (!reducedMotion) renderAll(true);
    }
  }

  function destroy() {
    if (destroyed) return;
    setActive(false);
    destroyed = true;
    ro.disconnect();
    document.fonts?.removeEventListener?.('loadingdone', onFonts);
    if (arcDraw) arcDraw.kill();
    if (checkDraw) checkDraw.kill();
    gsap.killTweensOf(items);
    root.remove();
  }

  setActive(true);

  return { setProgress, setActive, destroy, stageCount: N };
}
