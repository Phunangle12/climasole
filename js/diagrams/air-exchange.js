/* =========================================================
   CLIMASOLE — Nguyên lý trao đổi khí (AIR MODE)
   mountAirExchange(container, opts) → { play, pause, setProgress, refresh, destroy }
   Mặt cắt dọc giày: bàn chân nén xuống → lớp rỗng nén nhẹ, khí trong khoang
   được đẩy theo kênh ra phía cổ giày; nhấc chân → cấu trúc hồi phục, khí mới đi vào.
   Cần GSAP + DrawSVGPlugin nạp sẵn dạng global.
   ========================================================= */
import { mulberry32 } from '../utils.js';

const NS = 'http://www.w3.org/2000/svg';
const ARIA =
  'Sơ đồ nguyên lý trao đổi khí của lớp AIR MODE: mặt cắt dọc chiếc giày với bàn chân bên trong. Khi bước chân nén xuống, lớp chức năng có các khoang rỗng nối bằng kênh dẫn khí bị nén nhẹ và không khí được đẩy theo kênh ra phía cổ giày. Khi nhấc chân, cấu trúc hồi phục và không khí mới đi vào. Mức độ trao đổi phụ thuộc độ thoáng của giày.';
const NOTE = 'Mức độ trao đổi phụ thuộc độ thoáng của giày';

const C = {
  forest: 'var(--c-forest,#174C43)',
  cream: 'var(--c-cream,#F5F1E6)',
  sun: 'var(--c-sun,#EBC64B)',
  rain: 'var(--c-rain,#76B6C9)',
  sage: 'var(--c-sage,#DDE9E1)',
  beige: 'var(--c-beige,#B89A76)',
  ink: 'var(--c-ink,#26332D)',
  comfort: 'var(--c-layer-comfort,#EAD9BC)',
  comfortHi: 'var(--c-layer-comfort-hi,#F5EAD5)',
  air: 'var(--c-layer-air,#9DC58B)',
  airVoid: 'var(--c-layer-air-void,#5E8A55)',
  base: 'var(--c-layer-base,#8D928E)',
  baseDark: 'var(--c-layer-base-dark,#6F7571)',
};

const LAYOUTS = {
  wide: { w: 640, h: 404, s: 1, tx: 0, ty: 0, compact: false },
  compact: { w: 420, h: 336, s: 0.64, tx: 5, ty: 46, compact: true },
};
const COMPACT_BELOW = 520;

// Hình học cảnh (toạ độ gốc 640 × 404)
const X0 = 58; // mũi
const X1 = 592; // gót
const Y_COMFORT = 266;
const Y_FUNC = 278;
const Y_BASE = 312;
const Y_BASE_B = 326;
const Y_CH = 295; // tâm kênh dẫn khí
const PRESS = 7; // độ lún tối đa (đơn vị viewBox) — phóng đại vừa phải

const UPPER =
  'M42 328C30 304 32 272 52 254C66 240 86 230 110 225C150 219 192 211 238 199C296 185 344 166 380 146C394 138 404 131 412 124';
const COUNTER = 'M606 328C613 292 612 252 604 222C597 194 585 168 571 146';
const COUNTER_REV = 'C585 168 597 194 604 222C612 252 613 292 606 328';
const FOOT =
  'M70 252C66 260 72 266 84 266H268C300 266 330 252 372 252C412 252 440 266 470 266H556C578 266 590 252 589 232C588 212 572 194 562 176C552 158 546 130 545 100L544 30H436C434 70 430 96 424 112C418 128 404 140 386 152C340 180 280 198 230 210C180 222 140 230 112 233C92 236 78 240 72 246C69 248 69 250 70 252Z';
const FLOW = 'M118 295H588C600 295 601 282 599 262C597 238 594 212 586 192C578 172 566 156 562 138C559 118 572 98 594 80';

const SW = (n) => `stroke-width:calc(${n}px * var(--k, 1))`;
const f1 = (n) => Math.round(n * 10) / 10;
const f2 = (n) => Number(n).toFixed(2);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const sstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const plateau = (x, a, b, e) => sstep(a - e, a + e, x) * (1 - sstep(b - e, b + e, x));
let uid = 0;

function h(tag, attrs = {}, parent) {
  const n = document.createElementNS(NS, tag);
  if (attrs.style) n.setAttribute('style', attrs.style);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || k === 'style') continue;
    if (k === 'text') n.textContent = v;
    else if (typeof v === 'string' && v.startsWith('var(')) n.style.setProperty(k, v);
    else n.setAttribute(k, v);
  }
  if (parent) parent.appendChild(n);
  return n;
}

function smooth(p) {
  let d = `M${f1(p[0][0])} ${f1(p[0][1])}`;
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[i - 1] || p[i];
    const p1 = p[i];
    const p2 = p[i + 1];
    const p3 = p[i + 2] || p2;
    d += `C${f1(p1[0] + (p2[0] - p0[0]) / 6)} ${f1(p1[1] + (p2[1] - p0[1]) / 6)} ${f1(p2[0] - (p3[0] - p1[0]) / 6)} ${f1(p2[1] - (p3[1] - p1[1]) / 6)} ${f1(p2[0])} ${f1(p2[1])}`;
  }
  return d;
}

function handArrow(parent, pts, rnd, { color = C.forest, width = 1.8, size = 9 } = {}) {
  const p = pts.map((q, i) =>
    i === 0 || i === pts.length - 1 ? q : [q[0] + (rnd() - 0.5) * 2.4, q[1] + (rnd() - 0.5) * 2.4]
  );
  const g = h('g', { fill: 'none', stroke: color, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', style: SW(width) }, parent);
  const shaft = h('path', { d: smooth(p) }, g);
  const tip = p[p.length - 1];
  const prev = p[p.length - 2];
  const a = Math.atan2(tip[1] - prev[1], tip[0] - prev[0]);
  const a1 = a + Math.PI - 0.5;
  const a2 = a + Math.PI + 0.42;
  const head = h(
    'path',
    {
      d: `M${f1(tip[0] + Math.cos(a1) * size)} ${f1(tip[1] + Math.sin(a1) * size)}L${f1(tip[0])} ${f1(tip[1])}L${f1(tip[0] + Math.cos(a2) * size * 0.85)} ${f1(tip[1] + Math.sin(a2) * size * 0.85)}`,
    },
    g
  );
  return { g, shaft, head, parts: [shaft, head] };
}

/** Nhãn pha (Nén / Hồi phục): viền khi tắt, nền màu khi sáng. */
function makePhase(parent, label, { fill, dir }) {
  const g = h('g', {}, parent);
  const frame = h('rect', { fill: 'none', stroke: C.ink, 'stroke-opacity': 0.28, style: SW(1.2) }, g);
  const glow = h('rect', { fill, stroke: C.ink, 'stroke-opacity': 0.35, style: SW(1.2) }, g);
  const icon = h('path', { fill: 'none', stroke: C.ink, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', style: SW(1.6) }, g);
  const text = h(
    'text',
    { 'dominant-baseline': 'central', fill: C.ink, style: 'font-weight:700;letter-spacing:.12em', text: label.toLocaleUpperCase('vi') },
    g
  );
  let width = 0;
  function layout(fs, x, y, anchor = 'start') {
    text.setAttribute('font-size', f1(fs));
    let w = 0;
    try {
      w = text.getComputedTextLength();
    } catch {
      w = 0;
    }
    if (!w) w = label.length * fs * 0.72;
    const ph = fs * 1.9;
    const iw = fs * 0.9;
    const pw = w + iw + fs * 2.1;
    width = pw;
    const x0 = anchor === 'end' ? x - pw : x;
    [frame, glow].forEach((r) => {
      r.setAttribute('x', f1(x0));
      r.setAttribute('y', f1(y - ph / 2));
      r.setAttribute('width', f1(pw));
      r.setAttribute('height', f1(ph));
      r.setAttribute('rx', f1(ph / 2));
    });
    const ix = x0 + fs * 0.95 + iw / 2;
    const s = fs * 0.36;
    icon.setAttribute(
      'd',
      dir > 0
        ? `M${f1(ix)} ${f1(y - s)}V${f1(y + s)}M${f1(ix - s * 0.8)} ${f1(y + s * 0.2)}L${f1(ix)} ${f1(y + s)}L${f1(ix + s * 0.8)} ${f1(y + s * 0.2)}`
        : `M${f1(ix)} ${f1(y + s)}V${f1(y - s)}M${f1(ix - s * 0.8)} ${f1(y - s * 0.2)}L${f1(ix)} ${f1(y - s)}L${f1(ix + s * 0.8)} ${f1(y - s * 0.2)}`
    );
    text.setAttribute('x', f1(ix + iw / 2 + fs * 0.45));
    text.setAttribute('y', f1(y));
  }
  return { g, glow, layout, get width() { return width; }, dim: [icon, text] };
}

export function mountAirExchange(container, options = {}) {
  const gsap = window.gsap;
  if (!gsap) throw new Error('[air-exchange] Cần nạp GSAP trước.');
  gsap.registerPlugin(...[window.DrawSVGPlugin].filter(Boolean));
  const opts = { reducedMotion: false, autoplay: true, scrub: false, plate: true, ...options };
  const reduced = !!opts.reducedMotion;
  const id = `cs-air-${++uid}`;
  const rnd = mulberry32(2026);

  const svg = h('svg', {
    viewBox: `0 0 ${LAYOUTS.wide.w} ${LAYOUTS.wide.h}`,
    role: 'img',
    'aria-label': ARIA,
    class: 'cs-diagram cs-diagram--air',
    style: 'display:block;width:100%;height:auto;font-family:inherit;overflow:hidden',
  });
  const defs = h('defs', {}, svg);

  const knit = h('pattern', { id: `${id}-knit`, width: 10, height: 10, patternUnits: 'userSpaceOnUse' }, defs);
  h('rect', { width: 10, height: 10, fill: C.comfort }, knit);
  h('path', { d: 'M0 2.5h4.2M5.8 2.5H10M2.5 5v4.2M7.5 5v4.2', stroke: C.comfortHi, 'stroke-width': 2.4, 'stroke-linecap': 'round' }, knit);
  const eva = h('pattern', { id: `${id}-eva`, width: 14, height: 12, patternUnits: 'userSpaceOnUse' }, defs);
  h('rect', { width: 14, height: 12, fill: C.base }, eva);
  h('circle', { cx: 3, cy: 3, r: 1.1, fill: C.baseDark, 'fill-opacity': 0.45 }, eva);
  h('circle', { cx: 10, cy: 8, r: 0.9, fill: C.baseDark, 'fill-opacity': 0.4 }, eva);

  // Bàn chân: bóng mềm mờ dần về phía cổ chân
  const gFoot = h('linearGradient', { id: `${id}-foot`, x1: 0, y1: 30, x2: 0, y2: 270, gradientUnits: 'userSpaceOnUse' }, defs);
  h('stop', { offset: 0, 'stop-color': C.beige, 'stop-opacity': 0 }, gFoot);
  h('stop', { offset: 0.42, 'stop-color': C.beige, 'stop-opacity': 0.3 }, gFoot);
  h('stop', { offset: 1, 'stop-color': C.beige, 'stop-opacity': 0.42 }, gFoot);
  const gFootLine = h('linearGradient', { id: `${id}-footline`, x1: 0, y1: 40, x2: 0, y2: 270, gradientUnits: 'userSpaceOnUse' }, defs);
  h('stop', { offset: 0, 'stop-color': C.ink, 'stop-opacity': 0 }, gFootLine);
  h('stop', { offset: 0.45, 'stop-color': C.ink, 'stop-opacity': 0.4 }, gFootLine);
  h('stop', { offset: 1, 'stop-color': C.ink, 'stop-opacity': 0.55 }, gFootLine);

  const plate = opts.plate
    ? h('rect', { x: 0.75, y: 0.75, width: 638.5, height: 402.5, rx: 18, fill: C.cream, stroke: C.ink, 'stroke-opacity': 0.12, 'stroke-width': 1.5 }, svg)
    : null;

  // ---------- Cảnh ----------
  const scene = h('g', {}, svg);

  // Khoang bên trong giày (không khí quanh bàn chân) — hở ở cổ giày
  h('path', { d: `${UPPER}L571 146${COUNTER_REV}Z`, fill: C.sage, 'fill-opacity': 0.75 }, scene);
  h('path', { d: 'M412 124L571 146', fill: 'none', stroke: C.forest, 'stroke-opacity': 0.4, 'stroke-dasharray': '3 5', 'stroke-linecap': 'round', style: SW(1.3) }, scene);

  // Đường đi của khí (ẩn) — kênh trong lớp chức năng → khe sau gót → cổ giày
  const flowPath = h('path', { d: FLOW, fill: 'none', stroke: 'none' }, scene);
  let flowLen = 0; // đo sau khi SVG đã gắn vào DOM

  // Đế ngoài
  h(
    'path',
    { d: 'M52 326H592Q610 326 610 342Q610 358 592 358H78Q44 358 34 344Q28 334 40 328Q46 326 52 326Z', fill: C.ink, 'fill-opacity': 0.86 },
    scene
  );

  // Lớp đế nền
  h('rect', { x: X0, y: Y_BASE, width: X1 - X0, height: Y_BASE_B - Y_BASE, rx: 4, fill: `url(#${id}-eva)`, stroke: C.ink, 'stroke-opacity': 0.6, style: SW(1.3) }, scene);

  // Lớp chức năng AIR (đường biên trên thay đổi khi nén)
  const funcPath = h('path', { fill: C.air, stroke: C.ink, 'stroke-opacity': 0.6, 'stroke-linejoin': 'round', style: SW(1.3) }, scene);
  const channel = h('path', { fill: 'none', stroke: C.airVoid, 'stroke-opacity': 0.55, 'stroke-linecap': 'round', style: SW(3.4) }, scene);
  const voids = [];
  for (let x = X0 + 20; x < X1 - 10; x += 28) {
    voids.push({ x, el: h('ellipse', { cx: x, cy: Y_CH, rx: 7.2, ry: 5.8, fill: C.airVoid }, scene), ry: 5.8, dy: 0 });
  }
  for (let x = X0 + 34; x < X1 - 16; x += 28) {
    voids.push({ x, el: h('circle', { cx: x, cy: 285, r: 2.6, fill: C.airVoid, 'fill-opacity': 0.85 }, scene), r: 2.6, dy: -10 });
    voids.push({ x, el: h('circle', { cx: x, cy: 305, r: 2.6, fill: C.airVoid, 'fill-opacity': 0.85 }, scene), r: 2.6, dy: 10 });
  }

  // Lớp tiếp xúc
  const comfortPath = h('path', { fill: `url(#${id}-knit)`, stroke: C.ink, 'stroke-opacity': 0.6, 'stroke-linejoin': 'round', style: SW(1.3) }, scene);

  // Bàn chân (bóng mềm)
  const footG = h('g', {}, scene);
  h('path', { d: FOOT, fill: `url(#${id}-foot)`, stroke: `url(#${id}-footline)`, 'stroke-linejoin': 'round', style: SW(1.4) }, footG);

  // Thân giày: viền tối + lõi màu be (mũi/mu và gót; khoảng hở giữa là cổ giày)
  [UPPER, COUNTER].forEach((d) => {
    h('path', { d, fill: 'none', stroke: C.ink, 'stroke-opacity': 0.55, 'stroke-linecap': 'round', style: SW(11) }, scene);
    h('path', { d, fill: 'none', stroke: C.beige, 'stroke-linecap': 'round', style: SW(8.4) }, scene);
  });

  // Hạt khí: ra (ấm) và vào (mới)
  const N = 10;
  const mkDot = (fill) => h('circle', { r: 3.4, fill, stroke: C.forest, 'stroke-opacity': 0.75, style: SW(1), opacity: 0 }, scene);
  const outDots = Array.from({ length: N }, () => mkDot(C.sun));
  const inDots = Array.from({ length: N }, () => mkDot(C.rain));

  // Mũi tên vẽ tay ở cổ giày
  const arrOut = handArrow(scene, [[566, 130], [578, 110], [594, 95], [612, 86]], rnd);
  const arrIn = handArrow(scene, [[552, 60], [558, 82], [561, 104], [561, 128]], rnd);

  // ---------- Lớp chữ (toạ độ toàn cục) ----------
  const ui = h('g', {}, svg);
  const kicker = h('text', { fill: C.forest, style: 'font-weight:600;letter-spacing:.14em', text: 'AIR MODE · MẶT CẮT DỌC' }, ui);
  const phaseG = h('g', {}, ui);
  const phPress = makePhase(phaseG, 'Nén', { fill: C.sun, dir: 1 });
  const phRecover = makePhase(phaseG, 'Hồi phục', { fill: C.rain, dir: -1 });
  const noteG = h('g', {}, ui);
  const noteIcon = h('circle', { fill: 'none', stroke: C.forest, style: SW(1.3) }, noteG);
  const noteI = h('text', { fill: C.forest, 'text-anchor': 'middle', 'dominant-baseline': 'central', style: 'font-weight:700;font-style:normal', text: 'i' }, noteG);
  const noteText = h('text', { fill: C.ink, 'fill-opacity': 0.8, style: 'font-style:italic;font-weight:500' }, noteG);

  container.appendChild(svg);

  // ---------- Trạng thái + vẽ ----------
  const st = { p: 0, q: 0, r: 0, outA: 0, inA: 0 };
  const XS = [];
  for (let x = X0; x <= X1; x += 6) XS.push(x);
  if (XS[XS.length - 1] !== X1) XS.push(X1);

  const comp = (x) => PRESS * st.p * (plateau(x, 96, 272, 20) + plateau(x, 444, 560, 18));

  function render() {
    const cs = XS.map(comp);
    // Lớp tiếp xúc: mặt trên lún theo bàn chân, mặt dưới lún ít hơn
    let d = '';
    XS.forEach((x, i) => (d += `${i ? 'L' : 'M'}${x} ${f1(Y_COMFORT + cs[i])}`));
    for (let i = XS.length - 1; i >= 0; i--) d += `L${XS[i]} ${f1(Y_FUNC + cs[i] * 0.8)}`;
    comfortPath.setAttribute('d', d + 'Z');
    // Lớp chức năng: chỉ mặt trên thay đổi, đáy tựa trên đế nền
    d = '';
    XS.forEach((x, i) => (d += `${i ? 'L' : 'M'}${x} ${f1(Y_FUNC + cs[i] * 0.8)}`));
    d += `L${X1} ${Y_BASE}L${X0} ${Y_BASE}Z`;
    funcPath.setAttribute('d', d);
    // Kênh + khoang: dịch tâm xuống và dẹt lại khi bị nén
    d = '';
    XS.forEach((x, i) => (d += `${i ? 'L' : 'M'}${x} ${f1(Y_CH + cs[i] * 0.4)}`));
    channel.setAttribute('d', d);
    voids.forEach((v) => {
      const c = comp(v.x);
      const k = c / PRESS; // 0..1
      if (v.ry) {
        v.el.setAttribute('cy', f1(Y_CH + c * 0.4));
        v.el.setAttribute('ry', f1(v.ry * (1 - 0.42 * k)));
        v.el.setAttribute('rx', f1(7.2 * (1 + 0.08 * k)));
      } else {
        v.el.setAttribute('cy', f1(Y_CH + c * 0.4 + v.dy * (1 - 0.35 * k)));
        v.el.setAttribute('r', f1(v.r * (1 - 0.3 * k)));
      }
    });
    footG.setAttribute('transform', `translate(0 ${f1(PRESS * st.p)})`);
    // Hạt khí
    const place = (dot, pos, alpha) => {
      const a = alpha * sstep(0, 0.05, pos) * (1 - sstep(0.93, 1, pos));
      if (a <= 0.01) {
        dot.setAttribute('opacity', 0);
        return;
      }
      if (!flowLen) flowLen = flowPath.getTotalLength();
      const pt = flowPath.getPointAtLength(clamp01(pos) * flowLen);
      const y = pt.x < X1 ? pt.y + comp(pt.x) * 0.4 : pt.y;
      dot.setAttribute('cx', f1(pt.x));
      dot.setAttribute('cy', f1(y));
      dot.setAttribute('opacity', f2(a));
    };
    outDots.forEach((dot, i) => {
      const u = i / (N - 1);
      const s0 = 0.2 * u;
      const e0 = 0.6 + 0.42 * u;
      place(dot, s0 + (e0 - s0) * st.q, st.outA);
    });
    inDots.forEach((dot, i) => {
      const u = i / (N - 1);
      const s0 = 0.24 * u;
      const e0 = 0.52 + 0.42 * u;
      place(dot, 1 - (s0 + (e0 - s0) * st.r), st.inA);
    });
  }

  // ---------- Timeline (một nhịp bước ~5.6 s) ----------
  const allArrowParts = [...arrOut.parts, ...arrIn.parts];
  function resetState() {
    Object.assign(st, { p: 0, q: 0, r: 0, outA: 0, inA: 0 });
    gsap.set([arrOut.g, arrIn.g, phPress.glow, phRecover.glow], { opacity: 0 });
    gsap.set(allArrowParts, { drawSVG: '0%' });
    gsap.set([...phPress.dim, ...phRecover.dim], { opacity: 0.55 });
    render();
  }

  let tl = null;
  function build() {
    const t = gsap.timeline({ paused: true, repeat: -1, onUpdate: render, defaults: { ease: 'power2.inOut' } });
    t.set(st, { p: 0, q: 0, r: 0, outA: 0, inA: 0 }, 0)
      .set([arrOut.g, arrIn.g, phPress.glow, phRecover.glow], { opacity: 0 }, 0)
      .set(allArrowParts, { drawSVG: '0%' }, 0)
      .set([...phPress.dim, ...phRecover.dim], { opacity: 0.55 }, 0);
    // NÉN
    t.to(phPress.glow, { opacity: 1, duration: 0.3, ease: 'power1.out' }, 0.3);
    t.to(phPress.dim, { opacity: 1, duration: 0.3, ease: 'power1.out' }, 0.3);
    t.to(st, { p: 1, duration: 0.95 }, 0.3);
    t.to(st, { outA: 1, duration: 0.25, ease: 'power1.out' }, 0.35);
    t.to(st, { q: 1, duration: 1.8, ease: 'power2.out' }, 0.38);
    t.set(arrOut.g, { opacity: 1 }, 0.95);
    t.to(arrOut.shaft, { drawSVG: '100%', duration: 0.5, ease: 'power1.inOut' }, 0.95);
    t.to(arrOut.head, { drawSVG: '100%', duration: 0.16, ease: 'power1.out' }, 1.42);
    t.to(st, { outA: 0, duration: 0.35, ease: 'power1.in' }, 1.95);
    t.to(arrOut.g, { opacity: 0, duration: 0.35, ease: 'power1.in' }, 2.15);
    t.to([phPress.glow, ...phPress.dim], { opacity: (i) => (i === 0 ? 0 : 0.55), duration: 0.3 }, 2.3);
    // HỒI PHỤC
    t.to(phRecover.glow, { opacity: 1, duration: 0.3, ease: 'power1.out' }, 2.3);
    t.to(phRecover.dim, { opacity: 1, duration: 0.3, ease: 'power1.out' }, 2.3);
    t.to(st, { p: 0, duration: 1.0, ease: 'power2.inOut' }, 2.3);
    t.to(st, { inA: 1, duration: 0.25, ease: 'power1.out' }, 2.4);
    t.to(st, { r: 1, duration: 2.0, ease: 'power2.out' }, 2.4);
    t.set(arrIn.g, { opacity: 1 }, 2.45);
    t.to(arrIn.shaft, { drawSVG: '100%', duration: 0.5, ease: 'power1.inOut' }, 2.45);
    t.to(arrIn.head, { drawSVG: '100%', duration: 0.16, ease: 'power1.out' }, 2.92);
    t.to(st, { inA: 0, duration: 0.4, ease: 'power1.in' }, 4.1);
    t.to(arrIn.g, { opacity: 0, duration: 0.4, ease: 'power1.in' }, 4.3);
    t.to([phRecover.glow, ...phRecover.dim], { opacity: (i) => (i === 0 ? 0 : 0.55), duration: 0.3 }, 4.5);
    t.set({}, {}, 5.6);
    return t;
  }

  function applyStatic() {
    Object.assign(st, { p: 1, q: 0.55, r: 0.18, outA: 1, inA: 1 });
    gsap.set([arrOut.g, arrIn.g, phPress.glow, phRecover.glow], { opacity: 1 });
    gsap.set(allArrowParts, { drawSVG: '100%' });
    gsap.set([...phPress.dim, ...phRecover.dim], { opacity: 1 });
    render();
  }

  if (reduced) applyStatic();
  else {
    resetState();
    tl = build();
  }

  // ---------- Bố cục / cỡ chữ ----------
  let mode = '';
  function relayout() {
    const wpx = container.clientWidth || svg.getBoundingClientRect().width;
    if (!wpx) return;
    const m = wpx < COMPACT_BELOW ? 'compact' : 'wide';
    const L = LAYOUTS[m];
    if (m !== mode) {
      mode = m;
      svg.setAttribute('viewBox', `0 0 ${L.w} ${L.h}`);
      if (plate) {
        plate.setAttribute('width', L.w - 1.5);
        plate.setAttribute('height', L.h - 1.5);
      }
      scene.setAttribute('transform', `translate(${L.tx} ${L.ty}) scale(${L.s})`);
    }
    const u = L.w / wpx;
    const k = Math.min(1.9, Math.max(1, u * 0.9));
    svg.style.setProperty('--k', (k / L.s).toFixed(3));
    ui.style.setProperty('--k', k.toFixed(3));
    const dotR = f1(Math.max(3.6, (3 * k) / L.s));
    [...outDots, ...inDots].forEach((d) => d.setAttribute('r', dotR));
    const fs = Math.max(11, 11.5 * u);
    const pfs = Math.max(11, 11.5 * u);
    const nfs = Math.max(12, 12 * u);
    kicker.setAttribute('font-size', f1(fs));
    const pad = L.compact ? 18 : 24;
    kicker.setAttribute('x', pad);
    kicker.setAttribute('y', f1(pad + fs * 0.6));
    if (!L.compact) {
      phRecover.layout(pfs, L.w - pad, pad + fs * 0.25, 'end');
      phPress.layout(pfs, L.w - pad - phRecover.width - pfs * 0.6, pad + fs * 0.25, 'end');
    } else {
      const py = pad + fs * 0.6 + pfs * 1.9;
      phPress.layout(pfs, pad, py, 'start');
      phRecover.layout(pfs, pad + phPress.width + pfs * 0.6, py, 'start');
    }
    // Ghi chú (xuống dòng khi khung hẹp)
    noteText.textContent = '';
    const ny = L.compact ? L.h - pad - nfs * 1.35 : L.h - pad - nfs * 0.1;
    const nx = pad + nfs * 1.7;
    noteText.setAttribute('font-size', f1(nfs));
    const lines = L.compact ? ['Mức độ trao đổi phụ thuộc', 'độ thoáng của giày'] : [NOTE];
    lines.forEach((ln, i) => h('tspan', { x: nx, y: f1(ny + i * nfs * 1.35), text: ln }, noteText));
    const r = nfs * 0.62;
    noteIcon.setAttribute('cx', f1(pad + r));
    noteIcon.setAttribute('cy', f1(ny - nfs * 0.34));
    noteIcon.setAttribute('r', f1(r));
    noteI.setAttribute('x', f1(pad + r));
    noteI.setAttribute('y', f1(ny - nfs * 0.3));
    noteI.setAttribute('font-size', f1(nfs * 0.8));
  }
  relayout();
  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => relayout());
    ro.observe(container);
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => svg.isConnected && relayout());

  // ---------- Phát / dừng theo khả năng hiển thị ----------
  let wantPlay = !reduced && !opts.scrub && opts.autoplay !== false;
  let inView = typeof IntersectionObserver === 'undefined';
  function sync() {
    if (!tl) return;
    if (wantPlay && inView) tl.play();
    else tl.pause();
  }
  let io = null;
  if (!inView) {
    io = new IntersectionObserver(
      (entries) => {
        inView = entries[entries.length - 1].isIntersecting;
        sync();
      },
      { threshold: 0.12 }
    );
    io.observe(svg);
  }
  sync();

  return {
    el: svg,
    play() {
      if (reduced) return;
      wantPlay = true;
      sync();
    },
    pause() {
      wantPlay = false;
      sync();
    },
    /** t ∈ [0,1]: một nhịp nén → hồi phục. */
    setProgress(t) {
      if (!tl) return;
      wantPlay = false;
      tl.pause();
      tl.progress(Math.min(0.9999, Math.max(0, Number(t) || 0)));
    },
    refresh: relayout,
    destroy() {
      if (tl) tl.kill();
      if (io) io.disconnect();
      if (ro) ro.disconnect();
      svg.remove();
    },
  };
}
