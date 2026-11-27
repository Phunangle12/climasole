/* =========================================================
   CLIMASOLE — Vi khí hậu bên trong giày kín
   mountMicroclimate(container, opts) → { play, pause, setProgress, refresh, destroy }
   Mặt cắt dọc giày kín có bàn chân: nhiệt độ, độ ẩm, lưu thông không khí, mồ hôi.
   Vòng lặp êm (~7 s) điều khiển bằng một biến pha duy nhất → scrub được.
   Cần GSAP nạp sẵn dạng global.
   ========================================================= */
import { mulberry32 } from '../utils.js';

const NS = 'http://www.w3.org/2000/svg';
const ARIA =
  'Sơ đồ vi khí hậu bên trong một chiếc giày kín: mặt cắt dọc giày với bàn chân. Các yếu tố gồm nhiệt độ tỏa ra quanh bàn chân, độ ẩm dưới dạng hơi nước, lưu thông không khí bị hạn chế vì cổ giày ôm kín, và mồ hôi trên da. Thông điệp: mùi khó chịu chỉ là một biểu hiện.';
const MESSAGE = 'Mùi khó chịu chỉ là một biểu hiện.';
const LOOP = 7;

const C = {
  forest: 'var(--c-forest,#174C43)',
  cream: 'var(--c-cream,#F5F1E6)',
  sun: 'var(--c-sun,#EBC64B)',
  rain: 'var(--c-rain,#76B6C9)',
  rainDeep: 'var(--c-rain-deep,#3F8FA8)',
  beige: 'var(--c-beige,#B89A76)',
  sage: 'var(--c-sage,#DDE9E1)',
  ink: 'var(--c-ink,#26332D)',
  white: 'var(--c-paper,#FFFDF8)',
  comfort: 'var(--c-layer-comfort,#EAD9BC)',
  comfortHi: 'var(--c-layer-comfort-hi,#F5EAD5)',
};

const LAYOUTS = {
  wide: { w: 640, s: 1, tx: 0, ty: 16, compact: false },
  compact: { w: 420, s: 0.64, tx: 5, ty: 0, compact: true },
};
const COMPACT_BELOW = 520;

// Hình học cảnh (toạ độ gốc 640 rộng) — giày rộng rãi hơn, cổ giày ôm sát cổ chân
const UPPER =
  'M40 328C24 298 26 258 50 236C68 220 92 210 118 204C162 196 204 188 246 176C300 160 348 138 388 114C404 104 418 98 432 94';
const COUNTER = 'M606 328C614 290 613 248 604 216C596 186 580 156 556 128';
const COUNTER_REV = 'C580 156 596 186 604 216C613 248 614 290 606 328';
const FOOT =
  'M70 252C66 260 72 266 84 266H268C300 266 330 252 372 252C412 252 440 266 470 266H556C578 266 590 252 589 232C588 212 572 194 562 176C552 158 546 130 545 100L544 30H436C434 70 430 96 424 112C418 128 404 140 386 152C340 180 280 198 230 210C180 222 140 230 112 233C92 236 78 240 72 246C69 248 69 250 70 252Z';
// Luồng khí quẩn lại trong giày (đi một đoạn rồi cuộn ngược)
const FLOWS = [
  'M66 262C70 236 96 222 140 214C200 204 262 192 318 172C346 162 362 170 352 184C344 196 322 192 318 182',
  'M300 196C340 182 372 166 398 140C410 128 420 118 422 110C424 100 410 100 404 110C400 118 406 126 414 124',
  'M598 300C602 270 600 236 590 206C582 180 568 158 556 144C548 136 540 146 548 154C554 160 562 156 562 150',
];

const SW = (n) => `stroke-width:calc(${n}px * var(--k, 1))`;
const f1 = (n) => Math.round(n * 10) / 10;
const f2 = (n) => Number(n).toFixed(2);
const TAU = Math.PI * 2;
const frac = (v) => v - Math.floor(v);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const sstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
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

/** Biểu tượng 20×20 (tâm 0,0) cho từng yếu tố. */
function drawIcon(parent, kind) {
  const st = { fill: 'none', stroke: C.ink, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', style: SW(1.5) };
  if (kind === 'heat') {
    h('path', { d: 'M-1.9 2.2V-6.2A1.9 1.9 0 0 1 1.9 -6.2V2.2A3.9 3.9 0 1 1 -1.9 2.2Z', ...st }, parent);
    h('path', { d: 'M0 5V-2.5', ...st, style: SW(2) }, parent);
    h('path', { d: 'M4.6 -5.4H6.6M4.6 -2.2H6.2', ...st, style: SW(1.2) }, parent);
  } else if (kind === 'humid') {
    h('path', { d: 'M0 -6.8C2.4 -3.4 4.8 -1 4.8 1.9A4.8 4.8 0 0 1 -4.8 1.9C-4.8 -1 -2.4 -3.4 0 -6.8Z', ...st }, parent);
    h('circle', { cx: 6.4, cy: -5.4, r: 1.2, fill: C.ink }, parent);
    h('circle', { cx: -6.6, cy: -2.6, r: 1, fill: C.ink }, parent);
    h('circle', { cx: 6.6, cy: 3.6, r: 0.9, fill: C.ink }, parent);
  } else if (kind === 'air') {
    h('path', { d: 'M-7 -3.2H2.6C5.4 -3.2 6.2 -6.4 3.6 -7.2M-7 0.8H5.8M-7 4.8H1.6C4.4 4.8 5.2 8 2.6 8.6', ...st }, parent);
  } else {
    h('path', { d: 'M-2 -6.4C0 -3.6 2.2 -1.6 2.2 1A4.2 4.2 0 0 1 -6.2 1C-6.2 -1.6 -4 -3.6 -2 -6.4Z', fill: C.rainDeep, stroke: C.ink, 'stroke-width': 1.1 }, parent);
    h('path', { d: 'M4.6 -1.6C5.5 -0.3 6.6 0.6 6.6 1.8A2 2 0 0 1 2.6 1.8C2.6 0.6 3.7 -0.3 4.6 -1.6Z', fill: C.rainDeep, stroke: C.ink, 'stroke-width': 0.9 }, parent);
  }
}

const FACTORS = [
  { key: 'heat', label: 'Nhiệt độ', fill: C.sun, badge: [262, 126], to: [258, 180] },
  { key: 'humid', label: 'Độ ẩm', fill: C.rain, badge: [624, 166], to: [597, 196] },
  { key: 'air', label: 'Lưu thông không khí', fill: C.sage, badge: [372, 66], to: [372, 128] },
  { key: 'sweat', label: 'Mồ hôi', fill: C.white, badge: [56, 176], to: [92, 232] },
];

export function mountMicroclimate(container, options = {}) {
  const gsap = window.gsap;
  if (!gsap) throw new Error('[microclimate] Cần nạp GSAP trước.');
  const opts = { reducedMotion: false, autoplay: true, scrub: false, plate: true, ...options };
  const reduced = !!opts.reducedMotion;
  const id = `cs-mc-${++uid}`;
  const rnd = mulberry32(509);

  const svg = h('svg', {
    viewBox: '0 0 640 440',
    role: 'img',
    'aria-label': ARIA,
    class: 'cs-diagram cs-diagram--microclimate',
    style: 'display:block;width:100%;height:auto;font-family:inherit;overflow:hidden',
  });
  const defs = h('defs', {}, svg);
  const knit = h('pattern', { id: `${id}-knit`, width: 10, height: 10, patternUnits: 'userSpaceOnUse' }, defs);
  h('rect', { width: 10, height: 10, fill: C.comfort }, knit);
  h('path', { d: 'M0 2.5h4.2M5.8 2.5H10M2.5 5v4.2M7.5 5v4.2', stroke: C.comfortHi, 'stroke-width': 2.4, 'stroke-linecap': 'round' }, knit);
  const gFoot = h('linearGradient', { id: `${id}-foot`, x1: 0, y1: 30, x2: 0, y2: 270, gradientUnits: 'userSpaceOnUse' }, defs);
  h('stop', { offset: 0, 'stop-color': C.beige, 'stop-opacity': 0 }, gFoot);
  h('stop', { offset: 0.42, 'stop-color': C.beige, 'stop-opacity': 0.32 }, gFoot);
  h('stop', { offset: 1, 'stop-color': C.beige, 'stop-opacity': 0.45 }, gFoot);
  const gFootLine = h('linearGradient', { id: `${id}-footline`, x1: 0, y1: 40, x2: 0, y2: 270, gradientUnits: 'userSpaceOnUse' }, defs);
  h('stop', { offset: 0, 'stop-color': C.ink, 'stop-opacity': 0 }, gFootLine);
  h('stop', { offset: 0.45, 'stop-color': C.ink, 'stop-opacity': 0.4 }, gFootLine);
  h('stop', { offset: 1, 'stop-color': C.ink, 'stop-opacity': 0.55 }, gFootLine);
  const gWarm = h('radialGradient', { id: `${id}-warm` }, defs);
  h('stop', { offset: 0, 'stop-color': C.sun, 'stop-opacity': 0.5 }, gWarm);
  h('stop', { offset: 0.55, 'stop-color': C.sun, 'stop-opacity': 0.2 }, gWarm);
  h('stop', { offset: 1, 'stop-color': C.sun, 'stop-opacity': 0 }, gWarm);
  const interiorD = `${UPPER}L556 128${COUNTER_REV}Z`;
  const clip = h('clipPath', { id: `${id}-inside`, clipPathUnits: 'userSpaceOnUse' }, defs);
  h('path', { d: interiorD }, clip);

  const plate = opts.plate
    ? h('rect', { x: 0.75, y: 0.75, width: 638.5, height: 438.5, rx: 18, fill: C.cream, stroke: C.ink, 'stroke-opacity': 0.12, 'stroke-width': 1.5 }, svg)
    : null;

  // ---------- Cảnh ----------
  const scene = h('g', {}, svg);
  h('path', { d: interiorD, fill: C.sage, 'fill-opacity': 0.8 }, scene);
  const inside = h('g', { 'clip-path': `url(#${id}-inside)` }, scene);
  const warm = h('ellipse', { cx: 270, cy: 206, rx: 230, ry: 70, fill: `url(#${id}-warm)` }, inside);

  // Đế ngoài + đế giữa + lót giày (chung chung, không phải CLIMASOLE)
  h('path', { d: 'M52 326H592Q610 326 610 342Q610 358 592 358H78Q44 358 34 344Q28 334 40 328Q46 326 52 326Z', fill: C.ink, 'fill-opacity': 0.86 }, scene);
  h('rect', { x: 56, y: 284, width: 538, height: 42, rx: 6, fill: C.beige, 'fill-opacity': 0.35, stroke: C.ink, 'stroke-opacity': 0.5, style: SW(1.3) }, scene);
  h('rect', { x: 58, y: 266, width: 534, height: 18, rx: 4, fill: `url(#${id}-knit)`, stroke: C.ink, 'stroke-opacity': 0.55, style: SW(1.3) }, scene);

  // Luồng khí (vệt ngắn chạy rồi khựng lại)
  const flowG = h('g', { fill: 'none', 'stroke-linecap': 'round' }, inside);
  const flows = FLOWS.map((d) => {
    const el = h('path', { d, stroke: C.forest, 'stroke-opacity': 0.7, style: SW(1.8) }, flowG);
    const tip = h('path', { stroke: C.forest, 'stroke-opacity': 0.8, 'stroke-linejoin': 'round', style: SW(1.8) }, flowG);
    return { el, tip, len: 0 };
  });

  // Bàn chân
  h('path', { d: FOOT, fill: `url(#${id}-foot)`, stroke: `url(#${id}-footline)`, 'stroke-linejoin': 'round', style: SW(1.4) }, scene);

  // Hơi nóng (đường lượn sóng phía trên mu bàn chân)
  const shimmerG = h('g', { fill: 'none', 'stroke-linecap': 'round' }, inside);
  const FOOT_TOP = [[112, 233], [180, 222], [230, 210], [300, 189], [386, 152]];
  const footTop = (x) => {
    for (let i = 0; i < FOOT_TOP.length - 1; i++) {
      const [x0, y0] = FOOT_TOP[i];
      const [x1, y1] = FOOT_TOP[i + 1];
      if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
    return FOOT_TOP[FOOT_TOP.length - 1][1];
  };
  const shimmer = [140, 188, 236, 284, 332].map((x, i) => {
    const under = h('path', { stroke: C.ink, 'stroke-opacity': 0.25, style: SW(3.4) }, shimmerG);
    const top = h('path', { stroke: C.sun, style: SW(2) }, shimmerG);
    return { x, base: footTop(x) - 5, under, top, off: i * 0.19 }; // sát mặt da mu bàn chân
  });

  // Hơi ẩm (chấm trôi chậm)
  const vaporG = h('g', {}, inside);
  const VAPOR_AT = [
    [104, 222], [138, 218], [176, 206], [214, 198], [262, 186], [306, 172], [350, 152], [390, 128],
    [596, 268], [598, 236], [590, 206], [574, 176], [160, 226], [236, 194],
  ];
  const vapor = VAPOR_AT.map(([x, y], i) => ({
    x,
    y,
    r: 2 + rnd() * 1.4,
    ph: rnd(),
    sp: 0.7 + rnd() * 0.6,
    el: h('circle', { r: 2.4, fill: C.rain, stroke: C.forest, 'stroke-opacity': 0.35, style: SW(0.8) }, vaporG),
    i,
  }));

  // Mồ hôi (giọt nhỏ trên da)
  const sweatG = h('g', {}, scene);
  const SWEAT_AT = [
    [84, 241, 0.0], [118, 231, 0.33], [168, 222, 0.62], [224, 209, 0.15], [76, 258, 0.5], [300, 190, 0.82],
  ];
  const sweat = SWEAT_AT.map(([x, y, ph]) => {
    const g = h('g', { transform: `translate(${x} ${y})` }, sweatG);
    const el = h('path', { d: 'M0 -5.2C1.6 -3 3.2 -1.4 3.2 0.8A3.2 3.2 0 0 1 -3.2 0.8C-3.2 -1.4 -1.6 -3 0 -5.2Z', fill: C.rainDeep, stroke: C.white, 'stroke-opacity': 0.8, style: SW(0.8) }, g);
    return { g, el, x, y, ph };
  });

  // Thân giày (cổ giày ôm sát → khí khó thoát)
  [UPPER, COUNTER].forEach((d) => {
    h('path', { d, fill: 'none', stroke: C.ink, 'stroke-opacity': 0.55, 'stroke-linecap': 'round', style: SW(11) }, scene);
    h('path', { d, fill: 'none', stroke: C.beige, 'stroke-linecap': 'round', style: SW(8.4) }, scene);
  });
  // Đệm cổ giày ôm cổ chân
  h('circle', { cx: 433, cy: 95, r: 6.5, fill: C.beige, stroke: C.ink, 'stroke-opacity': 0.55, style: SW(1.2) }, scene);
  h('circle', { cx: 552, cy: 126, r: 6.5, fill: C.beige, stroke: C.ink, 'stroke-opacity': 0.55, style: SW(1.2) }, scene);

  // Huy hiệu biểu tượng trong cảnh + đường dẫn
  const badges = FACTORS.map((fct) => {
    const lead = h(
      'path',
      { d: `M${fct.badge[0]} ${fct.badge[1]}L${fct.to[0]} ${fct.to[1]}`, fill: 'none', stroke: C.ink, 'stroke-opacity': 0.45, 'stroke-dasharray': '2 3.5', 'stroke-linecap': 'round', style: SW(1.2) },
      scene
    );
    const dotEnd = h('circle', { cx: fct.to[0], cy: fct.to[1], r: 2.2, fill: C.ink, 'fill-opacity': 0.55 }, scene);
    const g = h('g', { transform: `translate(${fct.badge[0]} ${fct.badge[1]})` }, scene);
    const inner = h('g', {}, g);
    h('circle', { r: 12, fill: fct.fill, stroke: C.ink, 'stroke-opacity': 0.55, style: SW(1.2) }, inner);
    drawIcon(inner, fct.key);
    return { g, inner, lead, dotEnd };
  });

  // ---------- Lớp chữ (toàn cục) ----------
  const ui = h('g', {}, svg);
  const kicker = h('text', { fill: C.forest, style: 'font-weight:600;letter-spacing:.14em', text: 'VI KHÍ HẬU TRONG GIÀY KÍN' }, ui);
  const msgG = h('g', {}, ui);
  const chipsG = h('g', {}, ui);
  const chips = FACTORS.map((fct) => {
    const g = h('g', {}, chipsG);
    const rect = h('rect', { fill: C.white, 'fill-opacity': 0.7, stroke: C.ink, 'stroke-opacity': 0.22, style: SW(1) }, g);
    const iconG = h('g', {}, g);
    const circ = h('circle', { r: 12, fill: fct.fill, stroke: C.ink, 'stroke-opacity': 0.5, style: SW(1.1) }, iconG);
    drawIcon(iconG, fct.key);
    const text = h('text', { 'dominant-baseline': 'central', fill: C.ink, style: 'font-weight:600;letter-spacing:.08em', text: fct.label.toLocaleUpperCase('vi') }, g);
    return { g, rect, iconG, circ, text, label: fct.label };
  });

  container.appendChild(svg);

  /** Đầu mũi tên nhỏ tại vị trí len trên path, theo hướng tiếp tuyến. */
  function chevron(path, len) {
    const p1 = path.getPointAtLength(len);
    const p0 = path.getPointAtLength(Math.max(0, len - 3));
    const a = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    const s = 5;
    const l = [p1.x + Math.cos(a + 2.5) * s, p1.y + Math.sin(a + 2.5) * s];
    const r = [p1.x + Math.cos(a - 2.5) * s, p1.y + Math.sin(a - 2.5) * s];
    return `M${f1(l[0])} ${f1(l[1])}L${f1(p1.x)} ${f1(p1.y)}L${f1(r[0])} ${f1(r[1])}`;
  }

  // ---------- Vẽ theo pha ----------
  const st = { phase: 0 };
  function render() {
    const p = st.phase;
    // Vầng ấm thở chậm
    warm.setAttribute('opacity', f2(0.72 + 0.18 * Math.sin(TAU * p)));
    // Hơi nóng lượn sóng
    shimmer.forEach((s) => {
      const q = frac(p * 2 + s.off);
      const rise = 5 * q;
      const a = Math.sin(Math.PI * q);
      let d = '';
      for (let j = 0; j <= 10; j++) {
        const yy = s.base - rise - j * 1.6;
        const xx = s.x + Math.sin(TAU * (j / 10) * 1.5 + TAU * (p * 2 + s.off)) * 2.4;
        d += `${j ? 'L' : 'M'}${f1(xx)} ${f1(yy)}`;
      }
      s.under.setAttribute('d', d);
      s.top.setAttribute('d', d);
      s.under.setAttribute('opacity', f2(a));
      s.top.setAttribute('opacity', f2(a));
    });
    // Hơi ẩm trôi
    vapor.forEach((v) => {
      const q = frac(p * v.sp + v.ph);
      const ang = TAU * (p + v.ph);
      const x = v.x + Math.cos(ang) * 3.5;
      const y = v.y - 9 * q + Math.sin(ang * 2) * 1.5;
      v.el.setAttribute('cx', f1(x));
      v.el.setAttribute('cy', f1(y));
      v.el.setAttribute('r', f1(v.r));
      v.el.setAttribute('opacity', f2(Math.sin(Math.PI * q) * 0.9));
    });
    // Mồ hôi: hình thành, lăn nhẹ, mờ đi
    sweat.forEach((s) => {
      const q = frac(p + s.ph);
      const grow = sstep(0, 0.3, q);
      const fade = 1 - sstep(0.75, 1, q);
      const dy = 5 * sstep(0.35, 0.9, q);
      s.g.setAttribute('transform', `translate(${s.x} ${f1(s.y + dy)}) scale(${f2(0.35 + 0.65 * grow)})`);
      s.el.setAttribute('opacity', f2(grow * fade));
    });
    // Luồng khí: vệt chạy chậm dần rồi tan — không thoát ra được
    flows.forEach((fl, i) => {
      if (!fl.len) fl.len = fl.el.getTotalLength();
      const q = frac(p + i / 3);
      const head = 0.12 + 0.8 * (1 - Math.pow(1 - q, 2.2));
      const tail = Math.max(0, head - 0.3 + 0.12 * q);
      const L = fl.len;
      const a = tail * L;
      const b = head * L;
      fl.el.setAttribute('stroke-dasharray', `0 ${f1(a)} ${f1(b - a)} ${f1(L + 10)}`);
      const op = f2(sstep(0, 0.12, q) * (1 - sstep(0.7, 1, q)));
      fl.el.setAttribute('opacity', op);
      fl.tip.setAttribute('d', chevron(fl.el, b));
      fl.tip.setAttribute('opacity', op);
    });
  }

  let tl = null;
  if (reduced) {
    st.phase = 0.3;
    render();
    // Trạng thái tĩnh: hiện đủ mọi yếu tố
    shimmer.forEach((s) => {
      s.under.setAttribute('opacity', 0.9);
      s.top.setAttribute('opacity', 0.9);
    });
    sweat.forEach((s) => {
      s.g.setAttribute('transform', `translate(${s.x} ${s.y})`);
      s.el.setAttribute('opacity', 1);
    });
    vapor.forEach((v) => v.el.setAttribute('opacity', 0.75));
    flows.forEach((fl) => {
      fl.el.setAttribute('stroke-dasharray', `0 ${f1(fl.len * 0.08)} ${f1(fl.len * 0.84)} ${f1(fl.len + 10)}`);
      fl.el.setAttribute('opacity', 0.75);
      fl.tip.setAttribute('d', chevron(fl.el, fl.len * 0.92));
      fl.tip.setAttribute('opacity', 0.8);
    });
  } else {
    render();
    tl = gsap.timeline({ paused: true, repeat: -1, onUpdate: render });
    tl.fromTo(st, { phase: 0 }, { phase: 1, duration: LOOP, ease: 'none' });
  }

  // ---------- Bố cục / chữ ----------
  let mode = '';
  function relayout() {
    const wpx = container.clientWidth || svg.getBoundingClientRect().width;
    if (!wpx) return;
    const m = wpx < COMPACT_BELOW ? 'compact' : 'wide';
    const L = LAYOUTS[m];
    mode = m;
    const u = L.w / wpx;
    const k = Math.min(1.9, Math.max(1, u * 0.9));
    svg.style.setProperty('--k', (k / L.s).toFixed(3));
    ui.style.setProperty('--k', k.toFixed(3));
    const pad = L.compact ? 18 : 24;
    const kfs = Math.max(11, 11.5 * u);
    const mfs = Math.max(17, 15 * u);
    const cfs = Math.max(11, 11.5 * u);

    // Tiêu đề + thông điệp (bút dạ quang)
    kicker.setAttribute('font-size', f1(kfs));
    kicker.setAttribute('x', pad);
    kicker.setAttribute('y', f1(pad + kfs * 0.8));
    while (msgG.firstChild) msgG.firstChild.remove();
    const lines = L.compact ? ['Mùi khó chịu', 'chỉ là một biểu hiện.'] : [MESSAGE];
    let y = pad + kfs * 0.8 + mfs * 1.55;
    const marks = [];
    lines.forEach((ln) => {
      const mark = h('path', { fill: C.sun, 'fill-opacity': 0.9 }, msgG);
      const t = h('text', { x: pad, y: f1(y), fill: C.forest, 'font-size': f1(mfs), style: 'font-weight:700', text: ln }, msgG);
      marks.push({ mark, t, y });
      y += mfs * 1.3;
    });
    marks.forEach(({ mark, t, y: by }) => {
      let w = 0;
      try {
        w = t.getComputedTextLength();
      } catch {
        w = 0;
      }
      if (!w) w = t.textContent.length * mfs * 0.55;
      const x0 = pad - 4;
      const x1 = pad + w + 5;
      const top = by - mfs * 0.42;
      const bot = by + mfs * 0.22;
      mark.setAttribute(
        'd',
        `M${f1(x0)} ${f1(top + 1.5)}Q${f1((x0 + x1) / 2)} ${f1(top - 1)} ${f1(x1)} ${f1(top + 0.5)}L${f1(x1 - 2)} ${f1(bot)}Q${f1((x0 + x1) / 2)} ${f1(bot + 1.5)} ${f1(x0 + 1)} ${f1(bot - 0.5)}Z`
      );
    });
    const textBottom = y - mfs * 1.3 + mfs * 0.3;

    // Cảnh
    const ty = L.compact ? textBottom + 14 - 56 * L.s : L.ty;
    scene.setAttribute('transform', `translate(${L.tx} ${f1(ty)}) scale(${L.s})`);
    const bs = Math.max(1, k / L.s) * (L.compact ? 0.9 : 1);
    badges.forEach((b) => b.inner.setAttribute('transform', `scale(${f2(bs)})`));
    const sceneBottom = ty + 362 * L.s;

    // Chú giải dạng thẻ (tự xuống dòng)
    const chipH = cfs * 2.3;
    const gap = cfs * 0.7;
    let cx = pad;
    let cy = sceneBottom + 16 + chipH / 2;
    const maxX = L.w - pad;
    chips.forEach((c) => {
      c.text.setAttribute('font-size', f1(cfs));
      let w = 0;
      try {
        w = c.text.getComputedTextLength();
      } catch {
        w = 0;
      }
      if (!w) w = c.label.length * cfs * 0.72;
      const ir = cfs * 0.82;
      const cw = cfs * 0.45 + ir * 2 + cfs * 0.55 + w + cfs * 0.9;
      if (cx + cw > maxX && cx > pad) {
        cx = pad;
        cy += chipH + gap;
      }
      c.rect.setAttribute('x', f1(cx));
      c.rect.setAttribute('y', f1(cy - chipH / 2));
      c.rect.setAttribute('width', f1(cw));
      c.rect.setAttribute('height', f1(chipH));
      c.rect.setAttribute('rx', f1(chipH / 2));
      c.iconG.setAttribute('transform', `translate(${f1(cx + cfs * 0.45 + ir)} ${f1(cy)}) scale(${f2(ir / 12)})`);
      c.text.setAttribute('x', f1(cx + cfs * 0.45 + ir * 2 + cfs * 0.55));
      c.text.setAttribute('y', f1(cy));
      cx += cw + gap;
    });
    const H = Math.ceil(cy + chipH / 2 + pad);
    svg.setAttribute('viewBox', `0 0 ${L.w} ${H}`);
    if (plate) {
      plate.setAttribute('width', L.w - 1.5);
      plate.setAttribute('height', H - 1.5);
    }
  }
  relayout();
  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    let lastW = 0;
    ro = new ResizeObserver(() => {
      const w = container.clientWidth;
      if (w === lastW) return; // bỏ qua thay đổi chiều cao do chính SVG gây ra
      lastW = w;
      relayout();
    });
    ro.observe(container);
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => svg.isConnected && relayout());

  // ---------- Phát / dừng ----------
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
    /** t ∈ [0,1]: một vòng của chuyển động nền. */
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
