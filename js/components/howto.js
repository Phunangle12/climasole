/* =========================================================
   CLIMASOLE — Cách sử dụng: câu chuyện 6 bước điều khiển bằng cuộn
   mountHowTo(container, { reducedMotion }) →
     { setProgress(t), setActive(bool), destroy(), stepCount }

   - Section chứa component được ghim và gọi setProgress(t ∈ [0,1]) ở mỗi lần
     cuộn. t thô được làm mượt (damping) trên gsap.ticker; lần gọi đầu tiên "chụp"
     thẳng tới giá trị.
   - Ánh xạ t → cảnh: s = 6·t ∈ [0, 6]. Bước k (0…5) chiếm s ∈ [k, k+1):
     hành động của bước diễn ra ở ~55% đầu đoạn, phần còn lại là "giữ" yên.
     Chú thích + nút đang chọn = floor(s) (có trễ nhỏ chống nháy ở ranh giới).
   - Một cảnh liên tục: đế nền → chọn chế độ → lắp lớp chức năng → lắp lớp tiếp
     xúc → vào giày → tháo, vệ sinh, làm khô → lắp lại + mũi tên vòng.
   - Chỉ dùng transform / opacity / stroke; không filter.
   - Cần GSAP global; DrawSVGPlugin, MorphSVGPlugin dùng nếu có (có dự phòng).
   - reducedMotion: lưới 6 ô tĩnh (mỗi bước một hình + chú thích), không ticker.
   ========================================================= */
import { clamp, lerp, damp, smoothstep, mulberry32 } from '../utils.js';
import { sampleOutline, generateVentHoles, insetOutline, pointInPolygon } from '../data/insole-outline.js';

const NS = 'http://www.w3.org/2000/svg';
const VW = 800;
const VH = 640;
const N = 6;
const FOLLOW = 5.2; // hệ số damping của giá trị cuộn
const WIDE_MIN = 760; // bề rộng khung (px) từ đó dùng bố cục 2 cột
const DEG = Math.PI / 180;
const f2 = (n) => Math.round(n * 100) / 100;
const f3 = (n) => Math.round(n * 1000) / 1000;

const STEPS = [
  { num: '01', title: 'Chọn chế độ', text: 'Lựa chọn chế độ phù hợp với thời tiết.' },
  { num: '02', title: 'Lắp lớp chức năng', text: 'Đặt lớp chức năng tương ứng lên đế nền.' },
  { num: '03', title: 'Lắp lớp tiếp xúc', text: 'Lắp lớp tiếp xúc với bàn chân.' },
  { num: '04', title: 'Mang giày', text: 'Đặt miếng lót hoàn chỉnh vào giày và sử dụng như bình thường.' },
  { num: '05', title: 'Tháo rời, vệ sinh, làm khô', text: 'Sau khi sử dụng, tháo các lớp cần vệ sinh hoặc làm khô.' },
  { num: '06', title: 'Lắp lại, tái sử dụng', text: 'Chỉ lắp lại khi các bộ phận đã khô và sạch, rồi tiếp tục sử dụng.' },
];
const NOTE = 'Khi thời tiết thay đổi, chỉ cần chuyển đổi lớp chức năng. Khi một lớp xuống cấp, có thể thay riêng lớp đó.';
// Giá trị s của ảnh tĩnh từng bước (chế độ giảm chuyển động)
const STILLS = [0.12, 1.9, 2.97, 3.97, 4.9, 6];

/* ---------- Tiện ích ---------- */
let uid = 0;
const NSS = { 'vector-effect': 'non-scaling-stroke' };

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
function div(cls, parent, tag = 'div') {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (parent) parent.appendChild(n);
  return n;
}
/** setAttribute có bộ nhớ đệm — bỏ qua khi giá trị không đổi (giảm ghi DOM mỗi khung). */
function setA(node, name, value) {
  const c = node.__hs || (node.__hs = {});
  const v = String(value);
  if (c[name] === v) return;
  c[name] = v;
  node.setAttribute(name, v);
}
/** Độ mờ + ẩn hẳn (display:none) khi gần 0. */
function setO(node, o) {
  const v = o < 0.004 ? 0 : o > 0.996 ? 1 : f3(o);
  setA(node, 'display', v ? 'inline' : 'none');
  if (v) setA(node, 'opacity', v);
}
const tr = (x, y, r = 0, sx = 1, sy = sx) =>
  `translate(${f2(x)} ${f2(y)})` + (r ? ` rotate(${f2(r)})` : '') + (sx !== 1 || sy !== 1 ? ` scale(${f3(sx)} ${f3(sy)})` : '');
const polyPath = (pts, close = true) =>
  pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f2(x)} ${f2(y)}`).join('') + (close ? 'Z' : '');
const circ = (x, y, r) =>
  `M${f2(x - r)} ${f2(y)}a${f2(r)} ${f2(r)} 0 1 0 ${f2(2 * r)} 0a${f2(r)} ${f2(r)} 0 1 0 ${f2(-2 * r)} 0Z`;
const seg = (s, a, b) => clamp((s - a) / (b - a), 0, 1);
const io = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const out3 = (x) => 1 - Math.pow(1 - x, 3);
const bez = (a, c, b, t) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * c + t * t * b;
/** Nhịp "lún" khi một lớp đặt xuống: đỉnh sớm rồi tắt dần (0 ở hai đầu). */
const settle = (q) => (q <= 0 || q >= 1 ? 0 : Math.sin(q * Math.PI) * (1 - q) * 1.7);
/** Cửa sổ 0→1→0: hiện trong [a0,a1], tắt trong [b0,b1]. */
const win = (s, a0, a1, b0, b1) => smoothstep(a0, a1, s) * (1 - smoothstep(b0, b1, s));
function sunRays(cx, cy, r1, r2, n = 8) {
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    d += `M${f2(cx + Math.cos(a) * r1)} ${f2(cy + Math.sin(a) * r1)}L${f2(cx + Math.cos(a) * r2)} ${f2(cy + Math.sin(a) * r2)}`;
  }
  return d;
}

/* =========================================================
   Hình miếng lót nhìn 3/4 (đồng bộ với assets/img/insole-*.svg)
   Hệ toạ độ mặt: X = (u − 0.5)·L, Y = −(v + 0.015)·L, rồi chiếu bằng ma trận.
   ========================================================= */
const L = 340;
const A = -14 * DEG;
const K = 0.46;
const cosA = Math.cos(A);
const sinA = Math.sin(A);
const toXY = ([u, v]) => [(u - 0.5) * L, -(v + 0.015) * L];
const projXY = ([X, Y]) => [X * cosA - Y * sinA, K * (X * sinA + Y * cosA)];
const FACE_M = `matrix(${f3(cosA)} ${f3(K * sinA)} ${f3(-sinA)} ${f3(K * cosA)} 0 0)`;
const TH = { b: 13, f: 9, c: 7 }; // độ dày hiển thị của từng lớp

/** Mặt bên của tấm (quét đường viền đã chiếu xuống theo độ dày). */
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
  const Ac = chain(iMin, iMax);
  const Bc = chain(iMax, iMin);
  const avg = (c) => c.reduce((s, p) => s + p[1], 0) / c.length;
  const aUpper = avg(Ac) < avg(Bc);
  const upper = aUpper ? Ac : Bc.slice().reverse();
  const lower = aUpper ? Bc : Ac.slice().reverse();
  return polyPath([...upper, ...lower.map(([x, y]) => [x, y + th])]);
}

/* ---------- Biên dạng miếng lót nhìn ngang (trong giày) ---------- */
const SL = 370; // chiều dài miếng lót nhìn ngang (đơn vị toạ độ giày)
const SX0 = 18; // gót miếng lót khi nằm trong giày
const yF = (x) => -35 - 7 * ((x - 220) / 200) ** 2; // mặt lót trong giày

let GEO = null;
function geometry() {
  if (GEO) return GEO;
  const uv = sampleOutline(6);
  const XY = uv.map(toXY);
  const P = XY.map(projXY);
  const local = (poly) => polyPath(poly.map(toXY));

  // Lỗ thông khí AIR (dữ liệu dùng chung) — lỗ ngoài + lòng lỗ đậm lệch xuống tạo chiều sâu
  let holesA = '';
  let holesB = '';
  for (const [u, v, r] of generateVentHoles()) {
    const [x, y] = toXY([u, v]);
    const R = r * L;
    holesA += circ(x, y, R);
    holesB += circ(x, y + R * 0.32, R * 0.7);
  }
  // Đường chần trám DRY (cắt theo dáng bằng clipPath)
  let quilt = '';
  for (let c = -280; c <= 280; c += 23) quilt += `M${c - 92} -92L${c + 92} 92M${c - 92} 92L${c + 92} -92`;
  // Vân dệt kim lớp cotton — hàng nét đứt chạy dọc
  let ribs = '';
  for (let y = -64; y <= 64; y += 6.5) ribs += `M-182 ${f2(y)}H182`;
  // Hạt EVA lấm tấm trên đế nền (tất định)
  const rnd = mulberry32(51515);
  const inner = insetOutline(uv, 0.035);
  let speckA = '';
  let speckB = '';
  for (let n = 0, guard = 0; n < 70 && guard < 3000; guard++) {
    const u = rnd();
    const v = -0.2 + rnd() * 0.37;
    if (!pointInPolygon([u, v], inner)) continue;
    const [x, y] = toXY([u, v]);
    const r = 0.8 + rnd() * 1;
    if (n % 3) speckA += circ(x, y, r);
    else speckB += circ(x, y, r);
    n++;
  }
  // Vệt nước trên lớp cotton (giai đoạn vệ sinh)
  const wet = [
    [0.2, 0.02, 7],
    [0.38, -0.07, 5.5],
    [0.55, 0.06, 6.5],
    [0.72, -0.04, 5],
    [0.84, 0.05, 4],
  ]
    .map(([u, v, r]) => {
      const [x, y] = toXY([u, v]);
      return circ(x, y, r);
    })
    .join('');

  let iL = 0;
  let iR = 0;
  P.forEach(([x], i) => {
    if (x < P[iL][0]) iL = i;
    if (x > P[iR][0]) iR = i;
  });

  // Biên dạng nhìn ngang: 3 dải (đế nền · chức năng · tiếp xúc)
  const lines = [[], [], [], []];
  const n = 48;
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * SL;
    const e = Math.sqrt(clamp(x / 8, 0, 1)) * Math.sqrt(clamp((SL - x) / 15, 0, 1));
    const kx = x / SL;
    const y0 = yF(SX0 + x) - yF(SX0);
    const cup = 4.5 * (1 - smoothstep(0, 48, x));
    const y1 = y0 - lerp(9, 6, kx) * e;
    const y2 = y1 - lerp(6.6, 4.6, kx) * e;
    const y3 = y2 - (lerp(5.4, 4, kx) + cup) * e;
    lines[0].push([x, y0]);
    lines[1].push([x, y1]);
    lines[2].push([x, y2]);
    lines[3].push([x, y3]);
  }
  const band = (lo, hi) => polyPath([...lo, ...hi.slice().reverse()]);
  let perf = '';
  for (let i = 2; i < n - 2; i += 1) {
    const [x, a] = lines[1][i];
    const b = lines[2][i][1];
    perf += `M${f2(x)} ${f2(a - 1.4)}L${f2(x)} ${f2(b + 1.4)}`;
  }
  const stitchPts = [];
  for (let i = 1; i < n - 1; i++) stitchPts.push([lines[2][i][0], (lines[2][i][1] + lines[3][i][1]) / 2]);

  GEO = {
    face: polyPath(XY),
    sides: { b: slabSide(P, TH.b), f: slabSide(P, TH.f), c: slabSide(P, TH.c) },
    rim: local(insetOutline(uv, 0.03)),
    inset: local(insetOutline(uv, 0.032)),
    stitchC: local(insetOutline(uv, 0.02)),
    stitchD: local(insetOutline(uv, 0.024)),
    glow: local(insetOutline(uv, -0.022)),
    holesA,
    holesB,
    quilt,
    ribs,
    speckA,
    speckB,
    wet,
    heel: P[iL],
    toe: P[iR],
    strip: {
      base: band(lines[0], lines[1]),
      func: band(lines[1], lines[2]),
      comf: band(lines[2], lines[3]),
      perf,
      stitch: polyPath(stitchPts, false),
      top: polyPath(lines[3], false),
    },
  };
  return GEO;
}

/* =========================================================
   Giày thể thao nhìn ngang (toạ độ giày: gót ở x≈0, mặt đất y = 0, mũi bên phải)
   ========================================================= */
const SHOE_X = 296;
const SHOE_Y = 560;
const SHOE = {
  sole: 'M14 -40C4 -39 0 -30 1 -20C2 -8 8 -1 22 0L330 0C372 0 404 -3 420 -14C430 -22 428 -34 414 -38C380 -36 300 -31 220 -31C140 -31 60 -36 14 -40Z',
  tread: 'M5 -11L332 -11C366 -11 394 -13 413 -21',
  upper:
    'M14 -40C6 -70 4 -112 14 -150C16 -158 22 -162 30 -160C52 -152 72 -132 98 -130C120 -129 136 -146 144 -166C148 -176 162 -180 170 -170C196 -138 262 -108 330 -88C380 -74 418 -60 414 -38C380 -36 300 -31 220 -31C140 -31 60 -36 14 -40Z',
  opening: 'M30 -160C62 -171 112 -179 146 -171L144 -166C136 -146 120 -129 98 -130C72 -132 52 -152 30 -160Z',
  tab: 'M13 -147C9 -165 13 -178 24 -178C32 -178 35 -171 31 -160C24 -158 18 -154 13 -147Z',
  toeCap: 'M348 -83C334 -66 334 -50 342 -38',
  eyestay: 'M150 -150C196 -119 262 -96 322 -80',
  counter: 'M66 -39C55 -76 52 -116 60 -146',
  stitch: 'M22 -49C120 -43 300 -41 404 -48',
  laces: 'M180 -141L190 -158M200 -128L212 -146M224 -116L238 -132M250 -104L266 -118',
  eyelets: [
    [180, -141],
    [200, -128],
    [224, -116],
    [250, -104],
  ],
};
// Cửa sổ cắt lớp: viền trên/dưới bám theo mặt lót trong giày
function windowPath() {
  const top = (x) => [x, yF(x) - 37];
  const bot = (x) => [x, yF(x) + 2.5];
  const x0 = 50;
  const x1 = 358;
  const r = 10;
  let d = `M${f2(x0 + r)} ${f2(top(x0 + r)[1])}`;
  for (let x = x0 + 30; x < x1 - r; x += 30) d += `L${f2(x)} ${f2(top(x)[1])}`;
  d += `L${f2(x1 - r)} ${f2(top(x1 - r)[1])}Q${x1} ${f2(top(x1)[1])} ${x1} ${f2(top(x1)[1] + r)}`;
  d += `L${x1} ${f2(bot(x1)[1] - r)}Q${x1} ${f2(bot(x1)[1])} ${f2(x1 - r)} ${f2(bot(x1 - r)[1])}`;
  for (let x = x1 - 30; x > x0 + r; x -= 30) d += `L${f2(x)} ${f2(bot(x)[1])}`;
  d += `L${f2(x0 + r)} ${f2(bot(x0 + r)[1])}Q${x0} ${f2(bot(x0)[1])} ${x0} ${f2(bot(x0)[1] - r)}`;
  d += `L${x0} ${f2(top(x0)[1] + r)}Q${x0} ${f2(top(x0)[1])} ${f2(x0 + r)} ${f2(top(x0 + r)[1])}Z`;
  return d;
}

/* ---------- Quỹ đạo đưa miếng lót vào giày qua cổ giày ---------- */
const COLLAR = [92, -156]; // điểm đi qua miệng giày
const TOE_SEAT = [SX0 + SL, yF(SX0)];
const TH0 = 42 * DEG;
const TH1 = Math.atan2(TOE_SEAT[1] - COLLAR[1], TOE_SEAT[0] - COLLAR[0]);
const D0 = -54; // mũi lót còn ở phía trên miệng giày
const D1 = Math.hypot(TOE_SEAT[0] - COLLAR[0], TOE_SEAT[1] - COLLAR[1]);
/** q ∈ [0,1] → gốc (gót, đáy) + góc của biên dạng: trượt mũi vào → hạ gót. */
function stripPose(q) {
  let th;
  let toe;
  if (q < 0.68) {
    const p = io(q / 0.68);
    th = lerp(TH0, TH1, p);
    const d = lerp(D0, D1, p);
    toe = [COLLAR[0] + d * Math.cos(th), COLLAR[1] + d * Math.sin(th)];
  } else {
    const p = io((q - 0.68) / 0.32);
    th = lerp(TH1, 0, p);
    toe = TOE_SEAT;
  }
  return { x: toe[0] - SL * Math.cos(th), y: toe[1] - SL * Math.sin(th), a: th / DEG };
}

/* ---------- Bố cục cảnh (toạ độ viewBox 800×640) ---------- */
const BASE = { x: 400, y: 432 };
const SEAT_F = { x: 400, y: BASE.y - TH.f };
const SEAT_C = { x: 400, y: SEAT_F.y - TH.c };
const CAND_AIR = { x: 222, y: 262 };
const CAND_DRY = { x: 578, y: 262 };
const SEP_C = { x: 212, y: 262, s: 0.6, r: -5 };
const SEP_F = { x: 588, y: 262, s: 0.6, r: 4 };
const SEP_B = { x: 400, y: 478, s: 0.8 };
const PIVOT = { x: 400, y: 424 };
const BADGE = { x: 400, y: 112 };
// Tư thế "chuẩn bị vào giày" của cả khối (quy về toạ độ cảnh)
const PRE = (() => {
  const p = stripPose(0);
  const th = p.a * DEG;
  const mx = p.x + Math.cos(th) * (SL / 2) - Math.sin(th) * -10;
  const my = p.y + Math.sin(th) * (SL / 2) + Math.cos(th) * -10;
  return { x: SHOE_X + mx, y: SHOE_Y + my, r: p.a + 2.2, sx: SL / 332, sy: 0.3 };
})();

/* =========================================================
   Cảnh minh hoạ — dựng một lần, vẽ theo s
   ========================================================= */
function createScene(host, ctx) {
  const { C, id, gsap, DrawSVGPlugin, MorphSVGPlugin } = ctx;
  const geo = geometry();
  const kills = [];

  const svg = el('svg', {
    class: 'howto-story__svg',
    viewBox: `0 0 ${VW} ${VH}`,
    preserveAspectRatio: 'xMidYMid meet',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  host.appendChild(svg);

  const defs = el('defs', null, svg);
  const shade = el('radialGradient', { id: `${id}-shade` }, defs);
  el('stop', { offset: '0', 'stop-color': C.ink, 'stop-opacity': '0.26' }, shade);
  el('stop', { offset: '0.6', 'stop-color': C.ink, 'stop-opacity': '0.08' }, shade);
  el('stop', { offset: '1', 'stop-color': C.ink, 'stop-opacity': '0' }, shade);
  const halo = el('radialGradient', { id: `${id}-halo` }, defs);
  el('stop', { offset: '0', 'stop-color': C.sun, 'stop-opacity': '0.55' }, halo);
  el('stop', { offset: '1', 'stop-color': C.sun, 'stop-opacity': '0' }, halo);
  const winGrad = el('linearGradient', { id: `${id}-win`, x1: '0', y1: '0', x2: '0', y2: '1' }, defs);
  el('stop', { offset: '0', 'stop-color': '#C9BC9F' }, winGrad);
  el('stop', { offset: '1', 'stop-color': '#E3D8C1' }, winGrad);
  const clipFace = el('clipPath', { id: `${id}-face` }, defs);
  el('path', { d: geo.face }, clipFace);
  const clipInset = el('clipPath', { id: `${id}-inset` }, defs);
  el('path', { d: geo.inset }, clipInset);
  const clipWin = el('clipPath', { id: `${id}-winclip` }, defs);
  const WIN_D = windowPath();
  el('path', { d: WIN_D }, clipWin);
  // Mặt nạ "may" đường chỉ nét đứt của lớp cotton (DrawSVG chạy trên nét liền của mặt nạ)
  const mask = el('mask', { id: `${id}-sew`, maskUnits: 'userSpaceOnUse', x: -260, y: -160, width: 520, height: 320 }, defs);
  const sewPath = el('path', { d: geo.stitchC, fill: 'none', stroke: '#fff', 'stroke-width': 9, 'stroke-linecap': 'round' }, mask);

  const lineA = (stroke, w, extra) => ({ fill: 'none', stroke, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...NSS, ...extra });

  function makeDraw(path) {
    let last = -1;
    if (DrawSVGPlugin) {
      const tw = gsap.fromTo(path, { drawSVG: '0% 0%' }, { drawSVG: '0% 100%', ease: 'none', paused: true, immediateRender: true });
      kills.push(() => tw.kill());
      return (p) => {
        p = f3(p);
        if (p !== last) {
          last = p;
          tw.progress(p);
        }
      };
    }
    const len = path.getTotalLength ? path.getTotalLength() : 1000;
    return (p) => {
      p = f3(p);
      if (p === last) return;
      last = p;
      path.style.strokeDasharray = `${f2(len * p)} ${f2(len + 1)}`;
    };
  }

  /* ---------- Lớp nền / bóng ---------- */
  const shadowB = el('ellipse', { rx: 196, ry: 30, fill: `url(#${id}-shade)` }, svg);
  const shadowC = el('ellipse', { rx: 196, ry: 30, fill: `url(#${id}-shade)` }, svg);
  const shadowF = el('ellipse', { rx: 196, ry: 30, fill: `url(#${id}-shade)` }, svg);

  // Mũi tên vòng (bước 06) — nằm sau khối, bao quanh miếng lót
  const loopG = el('g', { class: 'hs-loop' }, svg);
  const LOOP = { cx: 400, cy: 440, rx: 268, ry: 100, a0: 158, a1: 488 };
  const loopPts = [];
  for (let i = 0; i <= 90; i++) {
    const a = lerp(LOOP.a0, LOOP.a1, i / 90) * DEG;
    loopPts.push([LOOP.cx + LOOP.rx * Math.cos(a), LOOP.cy + LOOP.ry * Math.sin(a)]);
  }
  const loopPencil = el('path', { d: polyPath(loopPts, false), ...lineA(C.ink, 1, { 'stroke-opacity': 0.28, 'stroke-dasharray': '1 5' }) }, loopG);
  const loopPath = el('path', { d: polyPath(loopPts, false), fill: 'none', stroke: C.forest, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, loopG);
  const aEnd = LOOP.a1 * DEG;
  const loopEnd = [LOOP.cx + LOOP.rx * Math.cos(aEnd), LOOP.cy + LOOP.ry * Math.sin(aEnd)];
  const loopAng = Math.atan2(LOOP.ry * Math.cos(aEnd), -LOOP.rx * Math.sin(aEnd)) / DEG;
  const loopHead = el('path', { d: 'M-11 -8L1 0L-11 8', fill: 'none', stroke: C.forest, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, loopG);
  const drawLoop = makeDraw(loopPath);

  // Đường nối thời tiết → chế độ (bước 01)
  const connG = el('g', null, svg);
  const connAir = el('path', { d: 'M366 128C318 134 262 156 236 204', ...lineA(C.forest, 1.3, { 'stroke-dasharray': '2 5' }) }, connG);
  const connDry = el('path', { d: 'M434 128C482 134 538 156 564 204', ...lineA(C.forest, 1.3, { 'stroke-dasharray': '2 5' }) }, connG);
  const connDotA = el('circle', { cx: 236, cy: 204, r: 3, fill: C.forest }, connG);
  const connDotD = el('circle', { cx: 564, cy: 204, r: 3, fill: C.forest }, connG);

  /* ---------- Giày ---------- */
  const shoeG = el('g', { class: 'hs-shoe' }, svg);
  const shoeShadow = el('ellipse', { cx: 214, cy: 3, rx: 236, ry: 15, fill: `url(#${id}-shade)` }, shoeG);
  const ground = el('path', { d: 'M-40 1.5H470', ...lineA(C.ink, 1, { 'stroke-opacity': 0.35, 'stroke-dasharray': '1 6' }) }, shoeG);
  const ripples = [0, 1].map(() => el('ellipse', { rx: 10, ry: 3, ...lineA(C.forest, 1.2) }, shoeG));
  const shoeBack = el('g', null, shoeG);
  el('path', { d: SHOE.opening, fill: '#E2D6BB', stroke: C.forest, 'stroke-width': 1.2, ...NSS, 'stroke-linejoin': 'round' }, shoeBack);
  el('path', { d: 'M40 -162C70 -170 110 -175 140 -169', ...lineA('#B9A983', 1.1) }, shoeBack);
  el('path', { d: WIN_D, fill: `url(#${id}-win)` }, shoeBack);
  let hatch = '';
  for (let x = 30; x < 400; x += 11) hatch += `M${x} -30L${x + 34} -82`;
  el('path', { d: hatch, ...lineA(C.ink, 0.8, { 'stroke-opacity': 0.14 }), 'clip-path': `url(#${id}-winclip)` }, shoeBack);
  el('path', { d: `M50 ${f2(yF(50))}C150 ${f2(yF(130))} 280 ${f2(yF(300))} 358 ${f2(yF(358))}`, ...lineA('#A8977A', 1.2) }, shoeBack);

  // Miếng lót nhìn ngang (đi qua cổ giày)
  const stripG = el('g', { class: 'hs-strip' }, shoeG);
  const stripIn = el('g', null, stripG);
  el('path', { d: geo.strip.base, fill: C.base, stroke: C.baseLine, 'stroke-width': 0.9, ...NSS, 'stroke-linejoin': 'round' }, stripIn);
  el('path', { d: geo.strip.func, fill: C.air, stroke: C.airLine, 'stroke-width': 0.9, ...NSS, 'stroke-linejoin': 'round' }, stripIn);
  el('path', { d: geo.strip.perf, ...lineA(C.airDeep, 1.6, { 'stroke-dasharray': '0.1 6.5', 'stroke-linecap': 'round' }) }, stripIn);
  el('path', { d: geo.strip.comf, fill: C.comfort, stroke: C.comfortLine, 'stroke-width': 0.9, ...NSS, 'stroke-linejoin': 'round' }, stripIn);
  el('path', { d: geo.strip.stitch, ...lineA(C.stitch, 0.9, { 'stroke-dasharray': '2.6 2.2' }) }, stripIn);

  const shoeFront = el('g', null, shoeG);
  const shoeFill = el('g', null, shoeFront);
  el('path', { d: `${SHOE.upper}${WIN_D}`, fill: C.shoe, 'fill-rule': 'evenodd' }, shoeFill);
  el('path', { d: SHOE.tab, fill: C.sun, stroke: C.forest, 'stroke-width': 1.3, ...NSS, 'stroke-linejoin': 'round' }, shoeFill);
  el('path', { d: SHOE.sole, fill: C.paper }, shoeFill);
  el('path', { d: 'M5 -11L332 -11C366 -11 394 -13 413 -21C410 -10 395 -2 330 0L22 0C10 -1 6 -5 5 -11Z', fill: '#E7DEC9' }, shoeFill);
  const shoeDetail = el('g', null, shoeFront);
  el('path', { d: SHOE.toeCap, ...lineA(C.forest, 1.2) }, shoeDetail);
  el('path', { d: SHOE.eyestay, ...lineA(C.forest, 1.2) }, shoeDetail);
  el('path', { d: SHOE.counter, ...lineA(C.forest, 1.2) }, shoeDetail);
  el('path', { d: SHOE.stitch, ...lineA(C.forest, 1, { 'stroke-dasharray': '3 3', 'stroke-opacity': 0.55 }) }, shoeDetail);
  el('path', { d: SHOE.laces, ...lineA(C.forest, 2.2) }, shoeDetail);
  SHOE.eyelets.forEach(([x, y]) => el('circle', { cx: x, cy: y, r: 2.6, fill: C.paper, stroke: C.forest, 'stroke-width': 1.1, ...NSS }, shoeDetail));
  el('path', { d: SHOE.tread, ...lineA(C.forest, 1.1) }, shoeDetail);
  let treadTicks = '';
  for (let x = 30; x < 330; x += 16) treadTicks += `M${x} -11V-4`;
  el('path', { d: treadTicks, ...lineA(C.forest, 1, { 'stroke-opacity': 0.4 }) }, shoeDetail);
  const winEdge = el('path', { d: WIN_D, ...lineA(C.forest, 1.3, { 'stroke-dasharray': '4 3' }) }, shoeDetail);
  const shoeLineU = el('path', { d: SHOE.upper, fill: 'none', stroke: C.forest, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, shoeFront);
  const shoeLineS = el('path', { d: SHOE.sole, fill: 'none', stroke: C.forest, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, shoeFront);
  const drawShoeU = makeDraw(shoeLineU);
  const drawShoeS = makeDraw(shoeLineS);

  /* ---------- Các lớp miếng lót ---------- */
  const stackG = el('g', { class: 'hs-stack' }, svg);
  function slab(parent, kind, th, side, sideLine) {
    const g = el('g', { class: `hs-layer hs-layer--${kind}` }, parent);
    el('path', { d: geo.sides[th], fill: side, stroke: sideLine, 'stroke-width': 0.9, ...NSS, 'stroke-linejoin': 'round' }, g);
    const face = el('g', { transform: FACE_M }, g);
    return { g, face };
  }
  // Đế nền (EVA xám)
  const base = slab(stackG, 'base', 'b', C.baseSide, C.baseLine);
  const keepWide = el('path', { d: geo.glow, ...lineA(C.forest, 10, { 'stroke-opacity': 0.16 }) }, base.face);
  el('path', { d: geo.face, fill: C.base, stroke: C.baseLine, 'stroke-width': 1.1, ...NSS }, base.face);
  el('path', { d: geo.speckA, fill: '#A2A7A3' }, base.face);
  el('path', { d: geo.speckB, fill: '#7B807D' }, base.face);
  el('path', { d: geo.rim, ...lineA('#FFFFFF', 1, { 'stroke-opacity': 0.25 }) }, base.face);
  const keepLine = el('path', { d: geo.glow, ...lineA(C.forest, 2) }, base.face);

  // Lớp chức năng AIR (lỗ tròn)
  const air = slab(stackG, 'air', 'f', C.airSide, C.airLine);
  el('path', { d: geo.face, fill: C.air, stroke: C.airLine, 'stroke-width': 1.1, ...NSS }, air.face);
  el('path', { d: geo.holesA, fill: C.airVoid }, air.face);
  el('path', { d: geo.holesB, fill: C.airDeep }, air.face);
  el('path', { d: geo.rim, ...lineA('#FFFFFF', 1, { 'stroke-opacity': 0.22 }) }, air.face);

  // Lớp tiếp xúc cotton (trên cùng)
  const comf = slab(stackG, 'comfort', 'c', C.comfortSide, C.comfortLine);
  el('path', { d: geo.face, fill: C.comfort, stroke: C.comfortLine, 'stroke-width': 1.1, ...NSS }, comf.face);
  const ribs = el('path', { d: geo.ribs, ...lineA('#D7C19C', 1, { 'stroke-dasharray': '1.6 2.6' }), 'clip-path': `url(#${id}-inset)` }, comf.face);
  el('path', { d: geo.stitchC, ...lineA(C.stitch, 1.15, { 'stroke-dasharray': '3.4 2.6' }), mask: `url(#${id}-sew)` }, comf.face);
  const wet = el('path', { d: geo.wet, fill: C.rain, 'fill-opacity': 0.55 }, comf.face);
  const drawSew = makeDraw(sewPath);

  // Lớp chức năng DRY (chần trám) — phương án còn lại ở bước 01
  const dry = slab(svg, 'dry', 'f', C.drySide, C.dryLine);
  el('path', { d: geo.face, fill: C.dry, stroke: C.dryLine, 'stroke-width': 1.1, ...NSS }, dry.face);
  el('path', { d: geo.quilt, ...lineA(C.quilt, 1.2), 'clip-path': `url(#${id}-face)` }, dry.face);
  el('path', { d: geo.stitchD, ...lineA(C.dryStitch, 1.1, { 'stroke-dasharray': '3.4 2.6' }) }, dry.face);

  /* ---------- Hiệu ứng & chú dẫn ---------- */
  const fx = el('g', { class: 'hs-fx' }, svg);

  // Dấu căn chỉnh khi lớp chức năng "ăn khớp" lên đế nền
  const ticks = el('path', { ...lineA(C.forest, 1.5) }, fx);
  {
    const hx = BASE.x + geo.heel[0] - 12;
    const hy = BASE.y + geo.heel[1];
    const tx = BASE.x + geo.toe[0] + 12;
    const ty = BASE.y + geo.toe[1];
    const y0 = -TH.f - 3;
    const y1 = TH.b + 3;
    ticks.setAttribute(
      'd',
      `M${f2(hx + 6)} ${f2(hy + y0)}H${f2(hx)}V${f2(hy + y1)}H${f2(hx + 6)}M${f2(hx - 5)} ${f2(hy)}H${f2(hx + 3)}` +
        `M${f2(tx - 6)} ${f2(ty + y0)}H${f2(tx)}V${f2(ty + y1)}H${f2(tx - 6)}M${f2(tx + 5)} ${f2(ty)}H${f2(tx - 3)}`
    );
  }

  // Vệ sinh: giọt nước rơi + bong bóng
  const washG = el('g', null, fx);
  const DROP = 'M0-8C3.3-3.4 5-.7 5 2a5 5 0 0 1-10 0C-5-.7-3.3-3.4 0-8z';
  const drops = [-46, -6, 34].map((x, i) =>
    el('path', { d: DROP, fill: C.rain, stroke: C.rainDeep, 'stroke-width': 1.1, ...NSS, 'data-x': x, 'data-i': i }, washG)
  );
  const rb = mulberry32(777);
  const bubbles = Array.from({ length: 7 }, (_, i) => {
    const g = el('g', null, washG);
    const r = 4 + rb() * 6;
    el('circle', { r, fill: '#FFFFFF', 'fill-opacity': 0.5, stroke: C.rainDeep, 'stroke-width': 1, ...NSS }, g);
    el('path', { d: `M${f2(-r * 0.55)} ${f2(-r * 0.1)}A${f2(r * 0.6)} ${f2(r * 0.6)} 0 0 1 ${f2(-r * 0.1)} ${f2(-r * 0.55)}`, ...lineA('#FFFFFF', 1.2) }, g);
    return { g, x: -110 + (i / 6) * 220 + (rb() - 0.5) * 24, y: -10 + (rb() - 0.5) * 40, ph: rb(), sp: 0.22 + rb() * 0.18 };
  });

  // Làm khô: mặt trời + gió + hơi ẩm
  const dryG = el('g', null, fx);
  const sunG = el('g', null, dryG);
  el('circle', { r: 40, fill: `url(#${id}-halo)` }, sunG);
  const sunRot = el('g', null, sunG);
  el('path', { d: sunRays(0, 0, 18, 26, 10), ...lineA(C.sunDeep, 2.4) }, sunRot);
  el('circle', { r: 12.5, fill: C.sun, stroke: C.sunDeep, 'stroke-width': 1.2, ...NSS }, sunG);
  const breezes = [-34, -6, 22].map((y, i) =>
    el('path', { d: 'M0 0c10-6 20 6 30 0s20 6 30 0 20 6 30 0', ...lineA(C.rainDeep, 1.4, { 'stroke-opacity': 0.8 }), 'data-y': y, 'data-i': i }, dryG)
  );
  const vapors = [-40, 0, 40].map((x, i) => el('path', { d: 'M0 0c-3-4 3-6 0-10s3-6 0-10', ...lineA(C.rainDeep, 1.3), 'data-x': x, 'data-i': i }, dryG));

  // Dấu tích vẽ tay (bước 06)
  const check = el('path', {
    d: 'M560 334C567 341 572 347 576 356C586 334 602 312 626 296',
    fill: 'none',
    stroke: C.forest,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  }, fx);
  const drawCheck = makeDraw(check);

  // Chú dẫn có đường gióng
  function makeTag(text, opts = {}) {
    const g = el('g', { class: 'hs-tagg', display: 'none' }, fx);
    const line = el('path', { ...lineA(C.forest, 1.1) }, g);
    const dot = el('circle', { r: 2.5, fill: C.forest }, g);
    const rect = opts.pill ? el('rect', { fill: C.forest }, g) : null;
    const t = el('text', {
      class: opts.pill ? 'hs-pill' : 'hs-tag',
      'text-anchor': opts.anchor || 'start',
      'dominant-baseline': 'central',
      fill: opts.pill ? C.cream : C.forest,
    }, g);
    t.textContent = text;
    return { ...opts, g, line, dotEl: dot, rect, t };
  }
  const tags = {
    base: makeTag('Đế nền', { dot: [548, 452], elbow: [580, 492], at: [588, 492] }),
    func: makeTag('Lớp chức năng', { dot: [254, 438], elbow: [222, 478], at: [214, 478], anchor: 'end' }),
    comf: makeTag('Lớp tiếp xúc', { dot: [520, 396], elbow: [556, 346], at: [564, 346] }),
    wash: makeTag('Vệ sinh', { dot: [SEP_C.x, 300], elbow: [SEP_C.x, 322], at: [SEP_C.x, 338], anchor: 'middle', below: true }),
    dry: makeTag('Làm khô', { dot: [SEP_F.x, 300], elbow: [SEP_F.x, 322], at: [SEP_F.x, 338], anchor: 'middle', below: true }),
    keep: makeTag('Giữ đế nền', { dot: [400, 516], elbow: [400, 532], at: [400, 552], anchor: 'middle', below: true, pill: true }),
  };

  // Nhãn chế độ + biểu tượng (bước 01)
  const modeLabel = (text, x) => {
    const t = el('text', { class: 'hs-mode', x, y: 318, 'text-anchor': 'middle', fill: C.forest }, fx);
    t.textContent = text;
    return t;
  };
  const lblAir = modeLabel('AIR MODE', CAND_AIR.x);
  const lblDry = modeLabel('DRY MODE', CAND_DRY.x);
  const iconSun = el('g', null, fx);
  el('path', { d: sunRays(0, 0, 13, 19, 8), ...lineA(C.sunDeep, 2.2) }, iconSun);
  el('circle', { r: 9, fill: C.sun, stroke: C.sunDeep, 'stroke-width': 1.2, ...NSS }, iconSun);
  const iconUmb = el('g', null, fx);
  el('path', {
    d: 'M-20 1C-18.6-10 -10.2-17.6 0-17.6S18.6-10 20 1C17.6-1 15.2-2 13.2-2S9-1 6.6 1C4.4-1 2.2-2 0-2S-4.4-1-6.6 1C-9-1-11.2-2-13.2-2S-17.6-1-20 1Z',
    fill: C.rain,
    stroke: C.rainDeep,
    'stroke-width': 1.3,
    ...NSS,
    'stroke-linejoin': 'round',
  }, iconUmb);
  el('path', { d: 'M0 1V15a4 4 0 0 1-8 0M0-17.6V-21', ...lineA(C.rainDeep, 1.8) }, iconUmb);
  // Dấu chọn (đĩa xanh + dấu tích kem)
  const mkBadge = () => {
    const g = el('g', null, fx);
    el('circle', { r: 13, fill: C.forest }, g);
    el('path', { d: 'M-5.5 0.5L-1.5 4.5L6 -4', ...lineA(C.cream, 2.4) }, g);
    return g;
  };
  const okAir = mkBadge();
  const okDry = mkBadge();

  // Chỉ báo thời tiết: nắng ⇄ mưa (MorphSVG)
  const wG = el('g', { transform: `translate(${BADGE.x} ${BADGE.y})` }, fx);
  el('circle', { r: 38, fill: C.paper, stroke: C.forest, 'stroke-width': 1.4, ...NSS }, wG);
  const wTintSun = el('circle', { r: 33, fill: C.sunSoft }, wG);
  const wTintRain = el('circle', { r: 33, fill: '#D5EAF0' }, wG);
  const wRays = el('g', null, wG);
  el('path', { d: sunRays(0, 0, 17, 24, 10), ...lineA(C.sunDeep, 2.4) }, wRays);
  const SUN_D = 'M-12 0A12 12 0 1 0 12 0A12 12 0 1 0 -12 0Z';
  const CLOUD_D = 'M-14 6H13A7.6 7.6 0 0 0 13.6-8.6A10.5 10.5 0 0 0-5.2-10.6A8.4 8.4 0 0 0-14 6Z';
  const wCore = el('path', { d: SUN_D, fill: C.sun, stroke: C.sunDeep, 'stroke-width': 1.3, ...NSS, 'stroke-linejoin': 'round' }, wG);
  let wCloud = null;
  let wTl = null;
  if (MorphSVGPlugin) {
    wTl = gsap.timeline({ paused: true });
    wTl.to(wCore, { morphSVG: { shape: CLOUD_D, shapeIndex: 'auto' }, fill: '#FBFDFE', stroke: C.rainDeep, duration: 1, ease: 'none' }, 0);
    wTl.progress(0);
    kills.push(() => wTl.kill());
  } else {
    wCloud = el('path', { d: CLOUD_D, fill: '#FBFDFE', stroke: C.rainDeep, 'stroke-width': 1.3, ...NSS, 'stroke-linejoin': 'round' }, wG);
  }
  const wDrops = [-8, 0, 8].map((x) => el('path', { d: `M${x} 0l-2.4 6`, ...lineA(C.rainDeep, 2) }, wG));
  const wTxtSun = el('text', { class: 'hs-weather', x: BADGE.x, y: BADGE.y + 60, 'text-anchor': 'middle', fill: C.forest }, fx);
  wTxtSun.textContent = 'Trời nắng';
  const wTxtRain = el('text', { class: 'hs-weather', x: BADGE.x, y: BADGE.y + 60, 'text-anchor': 'middle', fill: C.forest }, fx);
  wTxtRain.textContent = 'Trời mưa';

  /* ---------- Bố cục theo kích thước thật ---------- */
  let k = 1;
  function layout() {
    const r = svg.getBoundingClientRect();
    k = Math.min(r.width / VW, r.height / VH) || 1;
    const small = r.width < 520;
    const px = (v) => f2(v / k);
    const fsTag = (small ? 10.5 : 12.5) / k;
    const fsMode = (small ? 9.5 : 11) / k;
    const fsW = (small ? 10 : 12) / k;
    [lblAir, lblDry].forEach((t) => t.setAttribute('font-size', f2(fsMode)));
    [wTxtSun, wTxtRain].forEach((t) => t.setAttribute('font-size', f2(fsW)));
    // Nét vẽ bằng DrawSVG không dùng non-scaling-stroke → quy đổi độ dày theo k
    loopPath.setAttribute('stroke-width', px(2.2));
    loopHead.setAttribute('stroke-width', px(2.2));
    check.setAttribute('stroke-width', px(small ? 3.6 : 4.6));
    shoeLineU.setAttribute('stroke-width', px(1.8));
    shoeLineS.setAttribute('stroke-width', px(1.8));
    const hs = Math.max(1, 0.9 / (k * 1.6));
    loopHead.setAttribute('transform', `translate(${f2(loopEnd[0])} ${f2(loopEnd[1])}) rotate(${f2(loopAng)}) scale(${f2(hs)})`);
    // Kích thước các dấu chọn & biểu tượng giữ tối thiểu ~ cỡ chạm được bằng mắt trên điện thoại
    const bs = Math.max(1, 0.8 / k / 1.5);
    okAir.dataset.s = bs;
    okDry.dataset.s = bs;
    iconSun.dataset.s = Math.max(1, 0.7 / k / 1.3);
    iconUmb.dataset.s = iconSun.dataset.s;
    wG.setAttribute('transform', `translate(${BADGE.x} ${BADGE.y}) scale(${f2(Math.max(1, 0.62 / k))})`);
    const wOff = 38 * Math.max(1, 0.62 / k) + fsW * 1.55;
    wTxtSun.setAttribute('y', f2(BADGE.y + wOff));
    wTxtRain.setAttribute('y', f2(BADGE.y + wOff));

    for (const key in tags) {
      const tg = tags[key];
      tg.t.setAttribute('font-size', f2(fsTag));
      tg.dotEl.setAttribute('r', px(2.6));
      const [dx, dy] = tg.dot;
      const [ex, ey] = tg.elbow;
      const ax = tg.at[0];
      let ay = tg.at[1];
      if (tg.below) ay = ey + fsTag * 0.9 + (tg.pill ? fsTag * 0.35 : 0);
      tg.dotEl.setAttribute('cx', dx);
      tg.dotEl.setAttribute('cy', dy);
      tg.t.setAttribute('x', f2(ax));
      tg.t.setAttribute('y', f2(ay));
      if (tg.below) tg.line.setAttribute('d', `M${dx} ${dy}L${ex} ${f2(ey)}`);
      else {
        const gap = 5 / k;
        const lx = tg.anchor === 'end' ? ax + gap : ax - gap;
        tg.line.setAttribute('d', `M${dx} ${dy}L${ex} ${ey}L${f2(lx)} ${ay}`);
      }
      if (tg.rect) {
        const prev = tg.g.getAttribute('display');
        tg.g.setAttribute('display', 'inline');
        let w = 0;
        try {
          w = tg.t.getComputedTextLength();
        } catch {
          w = 0;
        }
        tg.g.setAttribute('display', prev || 'none');
        if (!w) w = fsTag * 0.6 * tg.t.textContent.length;
        const ph = fsTag * 2;
        const pw = w + fsTag * 1.6;
        tg.rect.setAttribute('x', f2(ax - pw / 2));
        tg.rect.setAttribute('y', f2(ay - ph / 2));
        tg.rect.setAttribute('width', f2(pw));
        tg.rect.setAttribute('height', f2(ph));
        tg.rect.setAttribute('rx', f2(ph / 2));
        tg.line.setAttribute('d', `M${dx} ${dy}L${ex} ${f2(ay - ph / 2)}`);
      }
    }
  }

  /* ---------- Vẽ một khung hình ---------- */
  function placeTag(tg, a) {
    setO(tg.g, a);
    if (a > 0.004) setA(tg.g, 'transform', `translate(0 ${f2((1 - a) * (6 / k))})`);
  }

  function render(s, time = 0, idle = 0) {
    /* ===== 01 · Chọn chế độ ===== */
    const w = smoothstep(0.28, 0.42, s) - smoothstep(0.62, 0.76, s); // 0 = nắng, 1 = mưa
    const airSel = 1 - w;
    const drySel = w;
    const intro = 1 - smoothstep(1.0, 1.28, s); // các chi tiết bước 01 rút đi khi sang bước 02
    const bobA = Math.sin(time * 1.3) * 3 * idle;
    const bobD = Math.sin(time * 1.3 + 1.7) * 3 * idle;

    // Chỉ báo thời tiết
    setO(wG, intro);
    if (intro > 0.004) {
      if (wTl) {
        const p = f3(w);
        if (wTl.__p !== p) {
          wTl.__p = p;
          wTl.progress(p);
        }
      } else {
        setO(wCore, 1 - w);
        setO(wCloud, w);
      }
      setO(wTintSun, (1 - w) * 0.55);
      setO(wTintRain, w * 0.7);
      setO(wRays, 1 - w);
      setA(wRays, 'transform', `rotate(${f2(time * 10)}) scale(${f3(1 - 0.5 * w)})`);
      wDrops.forEach((d, i) => {
        const ph = (time * 1.4 + i * 0.33) % 1;
        setO(d, w * Math.sin(ph * Math.PI));
        setA(d, 'transform', `translate(0 ${f2(10 + ph * 7)})`);
      });
    }
    setO(wTxtSun, intro * (1 - smoothstep(0.3, 0.6, w)));
    setO(wTxtRain, intro * smoothstep(0.4, 0.7, w));

    // Đường nối + nhãn + biểu tượng
    setO(connAir, intro * (0.25 + 0.75 * airSel));
    setO(connDry, intro * (0.25 + 0.75 * drySel));
    setO(connDotA, intro * airSel);
    setO(connDotD, intro * drySel);
    setO(lblAir, intro * (0.45 + 0.55 * airSel));
    setO(lblDry, intro * (0.45 + 0.55 * drySel) * (1 - smoothstep(1.0, 1.2, s)));
    const is = Number(iconSun.dataset.s) || 1;
    setO(iconSun, intro * (0.4 + 0.6 * airSel));
    setA(iconSun, 'transform', tr(CAND_AIR.x - 118, CAND_AIR.y - 52 + bobA, time * 8 * idle, is * (0.9 + 0.15 * airSel)));
    setO(iconUmb, intro * (0.4 + 0.6 * drySel));
    setA(iconUmb, 'transform', tr(CAND_DRY.x + 118, CAND_DRY.y - 50 + bobD, Math.sin(time * 1.6) * 4 * idle, is * (0.9 + 0.15 * drySel)));

    /* ===== Tư thế lớp AIR ===== */
    let F = { x: CAND_AIR.x, y: CAND_AIR.y, s: 0.5, r: 0, o: 1, sx: 1, sy: 1 };
    if (s < 1) {
      F.y = CAND_AIR.y - 16 * airSel + bobA;
      F.s = 0.5 + 0.04 * airSel;
      F.o = 0.42 + 0.58 * airSel;
    } else if (s < 4.24) {
      const g = io(seg(s, 1.0, 1.5));
      F.x = bez(CAND_AIR.x, 300, SEAT_F.x, g);
      F.y = bez(CAND_AIR.y - 16, 176, SEAT_F.y, g);
      F.s = lerp(0.54, 1, g);
      F.r = -4 * Math.sin(g * Math.PI);
      const sq = settle(seg(s, 1.5, 1.74));
      F.sy = 1 - 0.08 * sq;
      F.sx = 1 + 0.03 * sq;
    } else if (s < 5.06) {
      const p = io(seg(s, 4.24, 4.5));
      F.x = lerp(SEAT_F.x, SEP_F.x, p);
      F.y = lerp(SEAT_F.y, SEP_F.y, p) - 40 * Math.sin(p * Math.PI);
      F.s = lerp(1, SEP_F.s, p);
      F.r = lerp(0, SEP_F.r, p);
    } else {
      const p = io(seg(s, 5.06, 5.34));
      F.x = bez(SEP_F.x, 520, SEAT_F.x, p);
      F.y = bez(SEP_F.y, 236, SEAT_F.y, p);
      F.s = lerp(SEP_F.s, 1, p);
      F.r = lerp(SEP_F.r, 0, p);
      const sq = settle(seg(s, 5.34, 5.52));
      F.sy = 1 - 0.07 * sq;
      F.sx = 1 + 0.025 * sq;
    }

    /* ===== Tư thế lớp tiếp xúc ===== */
    const Cc = { x: SEAT_C.x, y: 190, s: 1, r: 0, o: 0, sx: 1, sy: 1 };
    if (s >= 2 && s < 4.2) {
      const c = seg(s, 2.0, 2.5);
      Cc.y = lerp(196, SEAT_C.y, out3(c));
      Cc.o = smoothstep(0, 0.32, c);
      const sq = settle(seg(s, 2.5, 2.7));
      Cc.sy = 1 - 0.08 * sq;
      Cc.sx = 1 + 0.025 * sq;
    } else if (s >= 4.2 && s < 5.18) {
      const p = io(seg(s, 4.2, 4.46));
      Cc.x = lerp(SEAT_C.x, SEP_C.x, p);
      Cc.y = lerp(SEAT_C.y, SEP_C.y, p) - 50 * Math.sin(p * Math.PI);
      Cc.s = lerp(1, SEP_C.s, p);
      Cc.r = lerp(0, SEP_C.r, p);
      Cc.o = 1;
    } else if (s >= 5.18) {
      const p = io(seg(s, 5.18, 5.46));
      Cc.x = bez(SEP_C.x, 282, SEAT_C.x, p);
      Cc.y = bez(SEP_C.y, 222, SEAT_C.y, p);
      Cc.s = lerp(SEP_C.s, 1, p);
      Cc.r = lerp(SEP_C.r, 0, p);
      Cc.o = 1;
      const sq = settle(seg(s, 5.46, 5.64));
      Cc.sy = 1 - 0.07 * sq;
      Cc.sx = 1 + 0.025 * sq;
    }

    /* ===== Tư thế đế nền ===== */
    const B = { x: BASE.x, y: BASE.y, s: 1, sy: 1 };
    if (s < 4.28) {
      B.sy = 1 - 0.035 * settle(seg(s, 1.5, 1.74)) - 0.025 * settle(seg(s, 2.5, 2.7));
    } else if (s < 5.0) {
      const p = io(seg(s, 4.28, 4.54));
      B.x = lerp(BASE.x, SEP_B.x, p);
      B.y = lerp(BASE.y, SEP_B.y, p);
      B.s = lerp(1, SEP_B.s, p);
    } else {
      const p = io(seg(s, 5.0, 5.22));
      B.x = lerp(SEP_B.x, BASE.x, p);
      B.y = lerp(SEP_B.y, BASE.y, p);
      B.s = lerp(SEP_B.s, 1, p);
      B.sy = 1 - 0.03 * settle(seg(s, 5.34, 5.52)) - 0.025 * settle(seg(s, 5.46, 5.64));
    }

    /* ===== Khối (bay tới miệng giày ở bước 04, quay lại ở bước 05) ===== */
    let sp = 0;
    let stackO = 1;
    if (s >= 3 && s < 4) {
      sp = io(seg(s, 3.04, 3.3));
      stackO = 1 - smoothstep(3.27, 3.35, s);
    } else if (s >= 4 && s < 4.5) {
      sp = 1 - io(seg(s, 4.13, 4.34));
      stackO = smoothstep(4.12, 4.19, s);
    }
    setO(stackG, stackO);
    if (stackO > 0.004) {
      setA(
        stackG,
        'transform',
        sp > 0.0005
          ? `translate(${f2(lerp(PIVOT.x, PRE.x, sp))} ${f2(lerp(PIVOT.y, PRE.y, sp))}) rotate(${f2(PRE.r * sp)}) scale(${f3(lerp(1, PRE.sx, sp))} ${f3(lerp(1, PRE.sy, sp))}) translate(${-PIVOT.x} ${-PIVOT.y})`
          : ''
      );
      setA(base.g, 'transform', tr(B.x, B.y, 0, B.s, B.s * B.sy));
      setO(air.g, F.o);
      setA(air.g, 'transform', tr(F.x, F.y, F.r, F.s * F.sx, F.s * F.sy));
      setO(comf.g, Cc.o);
      if (Cc.o > 0.004) setA(comf.g, 'transform', tr(Cc.x, Cc.y, Cc.r, Cc.s * Cc.sx, Cc.s * Cc.sy));
    }

    // Bóng đổ
    const onGround = stackO * (1 - sp);
    setO(shadowB, onGround * 0.9);
    setA(shadowB, 'transform', tr(B.x, B.y + 30 * B.s, 0, B.s));
    const sepW = win(s, 4.34, 4.52, 5.08, 5.26);
    setO(shadowC, sepW * 0.55);
    setA(shadowC, 'transform', tr(SEP_C.x, SEP_C.y + 30, 0, SEP_C.s));
    setO(shadowF, sepW * 0.55);
    setA(shadowF, 'transform', tr(SEP_F.x, SEP_F.y + 30, 0, SEP_F.s));

    // Lớp DRY: phương án còn lại, lui ra khi bước 02 bắt đầu
    const dryOut = io(seg(s, 1.0, 1.3));
    const dO = (0.42 + 0.58 * drySel) * (1 - dryOut);
    setO(dry.g, dO);
    if (dO > 0.004) setA(dry.g, 'transform', tr(CAND_DRY.x + 46 * dryOut, CAND_DRY.y - 16 * drySel + bobD, 0, 0.5 + 0.04 * drySel));

    // Dấu chọn
    const bs = Number(okAir.dataset.s) || 1;
    const eA = io(clamp(airSel * intro, 0, 1));
    const eD = io(clamp(drySel * intro, 0, 1));
    setO(okAir, eA);
    setA(okAir, 'transform', tr(CAND_AIR.x + 84, CAND_AIR.y - 44 - 16 * airSel + bobA, 0, bs * (0.4 + 0.6 * eA)));
    setO(okDry, eD);
    setA(okDry, 'transform', tr(CAND_DRY.x + 84, CAND_DRY.y - 44 - 16 * drySel + bobD, 0, bs * (0.4 + 0.6 * eD)));

    /* ===== 02 · dấu căn chỉnh + chú dẫn ===== */
    setO(ticks, win(s, 1.5, 1.62, 2.0, 2.2));
    placeTag(tags.base, win(s, 0.04, 0.2, 1.96, 2.12));
    placeTag(tags.func, win(s, 1.6, 1.78, 1.98, 2.12));

    /* ===== 03 · lớp tiếp xúc: chỉ may vẽ dần ===== */
    const sew = s < 4.2 ? io(seg(s, 2.42, 2.92)) : 1;
    drawSew(sew);
    setO(ribs, s < 4.2 ? smoothstep(2.3, 2.62, s) : 1);
    placeTag(tags.comf, win(s, 2.62, 2.8, 2.98, 3.1));

    /* ===== 04 · giày ===== */
    let shoeIn = 0;
    let shoeO = 0;
    let shoeDx = 0;
    if (s >= 3.0 && s < 4.42) {
      if (s < 4) {
        shoeIn = io(seg(s, 3.0, 3.34));
        shoeO = 1;
        shoeDx = 34 * (1 - out3(seg(s, 3.0, 3.3)));
      } else {
        shoeIn = 1;
        shoeO = 1 - smoothstep(4.1, 4.32, s);
        shoeDx = 34 * io(seg(s, 4.1, 4.32));
      }
    }
    setO(shoeG, shoeO);
    let press = 0;
    if (shoeO > 0.004) {
      setA(shoeG, 'transform', tr(SHOE_X + shoeDx, SHOE_Y));
      drawShoeU(shoeIn);
      drawShoeS(shoeIn);
      setO(shoeLineU, shoeIn > 0.002 ? 1 : 0);
      setO(shoeLineS, shoeIn > 0.002 ? 1 : 0);
      setO(shoeFill, smoothstep(0.3, 0.85, shoeIn));
      setO(shoeBack, smoothstep(0.3, 0.85, shoeIn));
      setO(shoeDetail, smoothstep(0.55, 1, shoeIn));
      setO(shoeShadow, smoothstep(0.2, 1, shoeIn));
      setO(ground, smoothstep(0.4, 1, shoeIn));

      // Biên dạng miếng lót: hiện ở miệng giày, trượt vào, hạ gót; bước 05 đi ngược lại
      let stripO = 0;
      let q = 0;
      if (s < 4) {
        stripO = smoothstep(3.27, 3.33, s);
        q = seg(s, 3.34, 3.78);
      } else {
        stripO = 1 - smoothstep(4.12, 4.19, s);
        q = 1 - seg(s, 4.0, 4.15);
      }
      setO(stripG, stripO);
      if (stripO > 0.004) {
        const p = stripPose(q);
        setA(stripG, 'transform', tr(p.x, p.y, p.a));
      }

      // Nhịp bước chân: một lần nhấn khi cuộn qua + nhịp nghỉ đều đặn khi dừng ở bước 04
      const hold4 = s < 4 ? smoothstep(3.78, 3.84, s) * (1 - smoothstep(3.96, 4.0, s)) : 0;
      const pS = s > 3.8 && s < 3.96 ? Math.sin(seg(s, 3.8, 3.96) * Math.PI) : 0;
      const ph = (time % 2.2) / 2.2;
      const pI = (ph < 0.3 ? Math.sin((ph / 0.3) * Math.PI) : 0) * idle * hold4;
      press = Math.max(pS, pI);
      const rp = pS > pI ? seg(s, 3.82, 3.99) : clamp(ph / 0.7, 0, 1);
      const rA = Math.max(pS > pI ? 1 : idle * hold4, 0) * (rp > 0 && rp < 1 ? Math.sin(rp * Math.PI) : 0);
      ripples.forEach((rpl, i) => {
        const cx = i ? 300 : 96;
        const rr = lerp(14, 74, out3(rp));
        setO(rpl, rA * 0.55);
        if (rA > 0.004) {
          setA(rpl, 'cx', cx);
          setA(rpl, 'cy', 2);
          setA(rpl, 'rx', f2(rr));
          setA(rpl, 'ry', f2(rr * 0.16));
        }
      });
      setA(stripIn, 'transform', press > 0.002 ? `scale(1 ${f3(1 - 0.14 * press)})` : '');
      setA(shoeFront, 'transform', press > 0.002 ? `translate(0 ${f2(1.6 * press)})` : '');
      setA(shoeBack, 'transform', press > 0.002 ? `translate(0 ${f2(1.6 * press)})` : '');
    }

    /* ===== 05 · vệ sinh / làm khô / giữ đế nền ===== */
    const care = win(s, 4.4, 4.56, 5.0, 5.14);
    setO(washG, care);
    setO(dryG, care);
    setO(wet, s >= 4.3 && s < 5.4 ? win(s, 4.44, 4.62, 5.04, 5.3) : 0);
    if (care > 0.004) {
      drops.forEach((d, i) => {
        const ph = (time * 0.8 + i * 0.37) % 1;
        const x = SEP_C.x + Number(d.dataset.x);
        setA(d, 'transform', tr(x, SEP_C.y - 96 + ph * 46, 0, 1.1));
        setO(d, Math.sin(ph * Math.PI) * care);
      });
      bubbles.forEach((b) => {
        const ph = (time * b.sp + b.ph) % 1;
        const x = SEP_C.x + b.x + Math.sin((time + b.ph * 6) * 2) * 3;
        const y = SEP_C.y + b.y - ph * 34;
        setA(b.g, 'transform', tr(x, y, 0, 0.7 + 0.3 * Math.sin(ph * Math.PI)));
        setO(b.g, Math.sin(ph * Math.PI) * care);
      });
      setA(sunG, 'transform', tr(SEP_F.x + 96, SEP_F.y - 118));
      setA(sunRot, 'transform', `rotate(${f2(time * 14)})`);
      breezes.forEach((b, i) => {
        const ph = (time * 0.32 + i * 0.31) % 1;
        const x = SEP_F.x - 150 + ph * 170;
        setA(b, 'transform', tr(x, SEP_F.y + Number(b.dataset.y) - 6));
        setO(b, Math.sin(ph * Math.PI) * 0.9 * care);
      });
      vapors.forEach((v, i) => {
        const ph = (time * 0.45 + i * 0.33) % 1;
        setA(v, 'transform', tr(SEP_F.x + Number(v.dataset.x), SEP_F.y - 22 - ph * 16));
        setO(v, Math.sin(ph * Math.PI) * 0.75 * care);
      });
    }
    placeTag(tags.wash, win(s, 4.44, 4.6, 5.0, 5.12));
    placeTag(tags.dry, win(s, 4.47, 4.63, 5.0, 5.12));
    const keep = win(s, 4.5, 4.68, 5.0, 5.14);
    setO(keepLine, keep);
    setO(keepWide, keep * (0.85 + 0.15 * Math.sin(time * 2.2) * idle));
    placeTag(tags.keep, keep);

    /* ===== 06 · dấu tích + mũi tên vòng ===== */
    const chk = io(seg(s, 5.46, 5.64));
    drawCheck(chk);
    setO(check, chk > 0.002 ? 1 : 0);
    const lp = io(seg(s, 5.54, 5.93));
    drawLoop(lp);
    setO(loopPath, lp > 0.002 ? 1 : 0);
    setO(loopPencil, smoothstep(5.5, 5.8, s) * 0.9);
    setO(loopHead, smoothstep(5.86, 5.93, s));
  }

  function destroy() {
    kills.forEach((fn) => fn());
    svg.remove();
  }

  return { svg, layout, render, destroy };
}

/* =========================================================
   mountHowTo
   ========================================================= */
export function mountHowTo(container, options = {}) {
  const { reducedMotion = false } = options;
  const { gsap, DrawSVGPlugin, MorphSVGPlugin, CustomEase } = window;
  if (!gsap) throw new Error('[howto] Cần nạp GSAP trước (window.gsap).');
  if (DrawSVGPlugin) gsap.registerPlugin(DrawSVGPlugin);
  if (MorphSVGPlugin) gsap.registerPlugin(MorphSVGPlugin);
  let EASE = 'expo.out';
  try {
    if (CustomEase && CustomEase.get && CustomEase.get('climaOut')) EASE = 'climaOut';
  } catch {
    /* giữ expo.out */
  }

  const id = `hs${++uid}`;
  const css = getComputedStyle(container);
  const tok = (name, fb) => (css.getPropertyValue(name) || '').trim() || fb;
  const C = {
    forest: tok('--c-forest', '#174C43'),
    cream: tok('--c-cream', '#F5F1E6'),
    sun: tok('--c-sun', '#EBC64B'),
    sunSoft: tok('--c-sun-soft', '#F3DC8A'),
    sunDeep: '#C9A23A',
    rain: tok('--c-rain', '#76B6C9'),
    rainDeep: tok('--c-rain-deep', '#3F8AA1'),
    ink: tok('--c-ink', '#26332D'),
    paper: '#FBF8F0',
    shoe: '#F8F3E6',
    comfort: '#EAD9BC',
    comfortSide: '#D8C3A0',
    comfortLine: '#C2A67E',
    stitch: '#A98B62',
    air: '#9DC58B',
    airSide: '#7FA96E',
    airLine: '#6E9A60',
    airVoid: '#5E8A55',
    airDeep: '#4E7848',
    dry: '#F2ECDF',
    drySide: '#DCD2BE',
    dryLine: '#C9BB9C',
    quilt: '#D3C6AA',
    dryStitch: '#BFAE8C',
    base: '#8D928E',
    baseSide: '#6F7571',
    baseLine: '#5E6561',
  };
  const ctx = { C, gsap, DrawSVGPlugin, MorphSVGPlugin };

  const root = div('howto-story' + (reducedMotion ? ' is-reduced' : ''));
  container.appendChild(root);

  const note = () => {
    const p = div('howto-story__note', null, 'p');
    const ico = el('svg', { class: 'howto-story__note-ico', viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' });
    el('path', { d: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3' }, ico);
    el('path', { d: 'M14.3 6.44 17.3 6.7l-.26-3' }, ico);
    el('path', { d: 'M8.6 12.3l2.3 2.3 4.4-4.6' }, ico);
    const span = div('', p, 'span');
    span.textContent = NOTE;
    p.prepend(ico);
    return p;
  };

  let destroyed = false;
  const cleanups = [];

  /* ---------- Giảm chuyển động: lưới 6 ô tĩnh ---------- */
  if (reducedMotion) {
    const grid = div('howto-story__grid', root, 'ol');
    grid.setAttribute('aria-label', 'Các bước sử dụng CLIMASOLE');
    const scenes = STEPS.map((st, i) => {
      const li = div('howto-story__card', grid, 'li');
      const thumb = div('howto-story__thumb', li);
      const scene = createScene(thumb, { ...ctx, id: `${id}s${i}` });
      const cap = div('howto-story__cap', li);
      const num = div('howto-story__num', cap, 'span');
      num.textContent = st.num;
      const title = div('howto-story__title', cap, 'span');
      title.textContent = st.title;
      const text = div('howto-story__text', cap, 'span');
      text.textContent = st.text;
      return scene;
    });
    root.appendChild(note());
    const paint = () => {
      if (destroyed) return;
      scenes.forEach((sc, i) => {
        sc.layout();
        sc.render(STILLS[i], 0.6, 0);
      });
    };
    paint();
    const ro = new ResizeObserver(paint);
    ro.observe(root);
    cleanups.push(() => ro.disconnect());
    if (document.fonts) {
      document.fonts.ready.then(paint);
      document.fonts.addEventListener?.('loadingdone', paint);
      cleanups.push(() => document.fonts.removeEventListener?.('loadingdone', paint));
    }
    return {
      setProgress() {},
      setActive() {},
      destroy() {
        if (destroyed) return;
        destroyed = true;
        cleanups.forEach((fn) => fn());
        scenes.forEach((sc) => sc.destroy());
        root.remove();
      },
      stepCount: N,
    };
  }

  /* ---------- Bố cục chuyển động ---------- */
  const stage = div('howto-story__stage', root);
  const scene = createScene(stage, { ...ctx, id });
  const side = div('howto-story__side', root);

  // Thanh bước: 6 nút trên nét chì, đường tiến trình vẽ dần
  const rail = div('howto-story__rail', side);
  rail.setAttribute('aria-hidden', 'true');
  const railSvg = el('svg', { class: 'howto-story__rail-lines', focusable: 'false' }, rail);
  const pencil = el('path', { class: 'howto-story__pencil', fill: 'none' }, railSvg);
  const progress = el('path', { class: 'howto-story__progress', fill: 'none' }, railSvg);
  const nodesEl = div('howto-story__nodes', rail, 'ol');
  const nodes = STEPS.map((st) => {
    const li = div('howto-story__node', nodesEl, 'li');
    const disc = div('howto-story__disc', li, 'span');
    const n1 = div('howto-story__dnum', disc, 'span');
    n1.textContent = st.num;
    const fill = div('howto-story__dfill', disc, 'span');
    const n2 = div('howto-story__dnum', fill, 'span');
    n2.textContent = st.num;
    const label = div('howto-story__label', li, 'span');
    label.textContent = st.title;
    return { li, disc, fill, last: -1 };
  });

  // Chú thích (chữ thật cho trình đọc màn hình)
  const list = div('howto-story__captions', side, 'ol');
  list.setAttribute('aria-label', 'Các bước sử dụng CLIMASOLE');
  const items = STEPS.map((st) => {
    const li = div('howto-story__caption', list, 'li');
    const num = div('howto-story__num', li, 'span');
    num.textContent = st.num;
    const body = div('howto-story__body', li, 'span');
    const title = div('howto-story__title', body, 'span');
    title.textContent = st.title;
    const text = div('howto-story__text', body, 'span');
    text.textContent = st.text;
    return li;
  });
  side.appendChild(note());

  /* ---------- Bố cục thanh bước ---------- */
  let wide = false;
  let railLen = 0;
  let railD = [0, 0, 0, 0, 0, 0];
  let laidW = 0;
  let lastProg = -1;

  function layoutRail() {
    const rr = rail.getBoundingClientRect();
    const pts = nodes.map(({ disc }) => {
      const b = disc.getBoundingClientRect();
      return [b.left + b.width / 2 - rr.left, b.top + b.height / 2 - rr.top];
    });
    railSvg.setAttribute('width', f2(rr.width));
    railSvg.setAttribute('height', f2(rr.height));
    railSvg.setAttribute('viewBox', `0 0 ${f2(rr.width)} ${f2(rr.height)}`);
    railD = [0];
    for (let i = 1; i < pts.length; i++) railD.push(railD[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    railLen = railD[railD.length - 1] || 1;
    const a = pts[0];
    const b = pts[pts.length - 1];
    progress.setAttribute('d', `M${f2(a[0])} ${f2(a[1])}L${f2(b[0])} ${f2(b[1])}`);
    progress.style.strokeDasharray = `${f2(railLen)} ${f2(railLen + 2)}`;
    lastProg = -1;
    // Nét chì vẽ tay: 2 lượt lệch nhẹ, tất định
    const rnd = mulberry32(611);
    const vert = Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]);
    let d = '';
    for (let pass = 0; pass < 2; pass++) {
      const o1 = rnd() * 6;
      const o2 = rnd() * 6;
      const steps = 40;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = lerp(a[0], b[0], t);
        const y = lerp(a[1], b[1], t);
        const wob = Math.sin(t * 9 + o1) * 0.7 + Math.sin(t * 23 + o2) * 0.35 + (pass ? 0.9 : -0.2);
        const px = vert ? x + wob : x;
        const py = vert ? y : y + wob;
        d += `${i ? 'L' : 'M'}${f2(px)} ${f2(py + (vert && pass ? 1.5 : 0))}`;
      }
    }
    pencil.setAttribute('d', d);
  }

  function layout() {
    const w = root.getBoundingClientRect().width;
    laidW = w;
    wide = w >= WIDE_MIN;
    root.classList.toggle('is-wide', wide);
    root.classList.toggle('is-compact', !wide);
    scene.layout();
    layoutRail();
  }

  /* ---------- Thanh bước + chú thích ---------- */
  function renderRail(s) {
    const pos = clamp(s, 0, N - 1);
    const i0 = Math.min(Math.floor(pos), N - 2);
    const dist = lerp(railD[i0], railD[i0 + 1], pos - i0);
    const off = f2(railLen - dist);
    if (off !== lastProg) {
      lastProg = off;
      progress.style.strokeDashoffset = off;
    }
    nodes.forEach((nd, i) => {
      const on = smoothstep(i - 0.06, i + 0.06, s) - (i < N - 1 ? smoothstep(i + 0.94, i + 1.06, s) : 0);
      const v = f3(on);
      if (v === nd.last) return;
      nd.last = v;
      nd.fill.style.clipPath = v <= 0.001 ? 'circle(0% at 50% 50%)' : `circle(${f2(v * 52)}% at 50% 50%)`;
      nd.disc.style.transform = `scale(${f3(1 + 0.14 * v)})`;
    });
  }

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
    nodes.forEach((nd, j) => {
      nd.li.classList.toggle('is-active', j === i);
      nd.li.classList.toggle('is-done', j < i);
    });
    if (instant) {
      items.forEach((li, j) => gsap.set(li, { opacity: j === i ? 1 : 0, y: 0 }));
      return;
    }
    items.forEach((li, j) => {
      if (j === i) return;
      if (j === prev || Number(gsap.getProperty(li, 'opacity')) > 0) {
        gsap.to(li, { opacity: 0, y: -10, duration: 0.3, ease: 'power2.in', overwrite: true });
      }
    });
    gsap.fromTo(items[i], { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.7, delay: 0.1, ease: EASE, overwrite: true });
  }
  // Bước hiện tại với độ trễ nhỏ ở ranh giới (tránh nháy khi dừng đúng mép)
  function stepOf(s) {
    const raw = clamp(Math.floor(s), 0, N - 1);
    if (activeIdx < 0 || raw === activeIdx) return raw;
    const HYS = 0.02;
    if (raw === activeIdx + 1 && s - raw < HYS) return activeIdx;
    if (raw === activeIdx - 1 && activeIdx - s < HYS) return activeIdx;
    return raw;
  }

  /* ---------- Vòng lặp ---------- */
  let target = 0;
  let cur = 0;
  let hasTarget = false;
  let active = false;
  let time = 0;
  let idle = 0;

  function renderAll(instant) {
    const s = cur * N;
    scene.render(s, time, idle);
    renderRail(s);
    showCaption(stepOf(s), instant);
  }

  function tick(_t, deltaMs) {
    const dt = Math.min((deltaMs || 16.7) / 1000, 0.05);
    time += dt;
    cur = damp(cur, target, FOLLOW, dt);
    if (Math.abs(cur - target) < 1e-5) cur = target;
    const settled = Math.abs(cur - target) < 0.0012;
    idle = damp(idle, settled ? 1 : 0, settled ? 1.4 : 6, dt);
    renderAll(false);
  }

  layout();
  renderAll(true);

  const ro = new ResizeObserver(() => {
    const w = root.getBoundingClientRect().width;
    if (Math.abs(w - laidW) > 0.5) {
      layout();
      renderAll(true);
    } else {
      // chiều cao đổi (ví dụ thanh địa chỉ điện thoại) → chỉ đo lại
      scene.layout();
      layoutRail();
      renderAll(true);
    }
  });
  ro.observe(root);
  ro.observe(stage);
  cleanups.push(() => ro.disconnect());

  const onFonts = () => {
    if (destroyed) return;
    layout();
    renderAll(true);
  };
  if (document.fonts) {
    document.fonts.ready.then(onFonts);
    document.fonts.addEventListener?.('loadingdone', onFonts);
    cleanups.push(() => document.fonts.removeEventListener?.('loadingdone', onFonts));
  }

  function setActive(on) {
    on = !!on && !destroyed;
    if (on === active) return;
    active = on;
    if (on) {
      cur = target; // tránh "đuổi" một đoạn dài khi quay lại khu vực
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
      renderAll(true);
    }
  }

  function destroy() {
    if (destroyed) return;
    setActive(false);
    destroyed = true;
    cleanups.forEach((fn) => fn());
    gsap.killTweensOf(items);
    scene.destroy();
    root.remove();
  }

  setActive(true);

  return { setProgress, setActive, destroy, stepCount: N };
}
