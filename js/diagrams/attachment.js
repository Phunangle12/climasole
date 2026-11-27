/* =========================================================
   CLIMASOLE — Sơ đồ cơ chế gắn lớp chức năng (mặt cắt ngang)
   mountAttachmentDiagram(container, { variant: 'pocket' | 'groove', ... })
   → { play, pause, setProgress, setVariant, getVariant, destroy }
   Cần GSAP + DrawSVGPlugin + MorphSVGPlugin (+ CustomEase) nạp sẵn dạng global.
   ========================================================= */
import { mulberry32 } from '../utils.js';

export const ATTACHMENT_CAPTIONS = {
  pocket: 'Túi vải ôm mép — giữ lớp chức năng bằng phần vải bao quanh.',
  groove: 'Rãnh giữ cơ học — dùng hình dạng tương thích để hạn chế dịch chuyển.',
};

const ARIA = {
  pocket:
    'Sơ đồ mặt cắt ba lớp CLIMASOLE, phương án túi vải ôm mép: lớp tiếp xúc bằng vải cotton kéo dài ôm quanh mép, tạo thành túi giữ lớp chức năng; lớp chức năng trượt ra khỏi túi rồi được đưa trở lại; đế nền nằm dưới cùng.',
  groove:
    'Sơ đồ mặt cắt ba lớp CLIMASOLE, phương án rãnh giữ cơ học: đế nền có gờ và rãnh, mép lớp chức năng có phần lưỡi tương thích; lớp chức năng được nhấc lên, căn thẳng rồi hạ xuống khớp vào rãnh; lớp tiếp xúc nằm trên cùng.',
};

const VARIANT_NAME = { pocket: 'Túi vải ôm mép', groove: 'Rãnh giữ cơ học' };

const NS = 'http://www.w3.org/2000/svg';
const W = 640;
const H = 270;
// Bố cục theo bề rộng khung: 'wide' (≥ 520px) và 'compact' (khung hẹp, chồng lớp thu nhỏ, tiêu đề phía trên)
const LAYOUTS = {
  wide: { w: W, h: H, s: 1, tx: 0, ty: 40, clickX: 72, clickY: 218, clickAnchor: 'middle', comfortY: 36 },
  compact: { w: 400, h: 240, s: 0.62, tx: 2, ty: 80, clickX: 20, clickY: 228, clickAnchor: 'start', comfortY: 32 },
};
const COMPACT_BELOW = 520;

const C = {
  forest: 'var(--c-forest,#174C43)',
  cream: 'var(--c-cream,#F5F1E6)',
  sun: 'var(--c-sun,#EBC64B)',
  ink: 'var(--c-ink,#26332D)',
  comfort: 'var(--c-layer-comfort,#EAD9BC)',
  comfortHi: 'var(--c-layer-comfort-hi,#F5EAD5)',
  comfortLine: 'var(--c-layer-comfort-line,#B2946A)',
  air: 'var(--c-layer-air,#9DC58B)',
  airVoid: 'var(--c-layer-air-void,#5E8A55)',
  airLine: 'var(--c-layer-air-line,#4E7848)',
  base: 'var(--c-layer-base,#8D928E)',
  baseDark: 'var(--c-layer-base-dark,#6F7571)',
};

const SW = (n) => `stroke-width:calc(${n}px * var(--k, 1))`;
const f1 = (n) => Math.round(n * 10) / 10;
let uid = 0;

/** Tạo phần tử SVG; giá trị dạng var(...) được gán qua style để biến CSS hoạt động. */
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

const rr = (x, y, w, hh, r) =>
  `M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + hh - r}Q${x + w} ${y + hh} ${x + w - r} ${y + hh}H${x + r}Q${x} ${y + hh} ${x} ${y + hh - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`;

/** Đường cong mượt (Catmull-Rom → Bézier) qua các điểm. */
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

/** Mũi tên chú thích kiểu vẽ tay (hơi lệch, đầu mũi tên không đối xứng). */
function handArrow(parent, pts, rnd, { color = C.forest, width = 1.8, size = 9, both = false } = {}) {
  const p = pts.map((q, i) =>
    i === 0 || i === pts.length - 1 ? q : [q[0] + (rnd() - 0.5) * 2.4, q[1] + (rnd() - 0.5) * 2.4]
  );
  const g = h('g', { fill: 'none', stroke: color, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', style: SW(width) }, parent);
  const shaft = h('path', { d: smooth(p) }, g);
  const head = (tip, prev) => {
    const a = Math.atan2(tip[1] - prev[1], tip[0] - prev[0]);
    const a1 = a + Math.PI - 0.5;
    const a2 = a + Math.PI + 0.42;
    return `M${f1(tip[0] + Math.cos(a1) * size)} ${f1(tip[1] + Math.sin(a1) * size)}L${f1(tip[0])} ${f1(tip[1])}L${f1(tip[0] + Math.cos(a2) * size * 0.85)} ${f1(tip[1] + Math.sin(a2) * size * 0.85)}`;
  };
  const heads = [h('path', { d: head(p[p.length - 1], p[p.length - 2]) }, g)];
  if (both) heads.push(h('path', { d: head(p[0], p[1]) }, g));
  return { g, shaft, heads, parts: [shaft, ...heads] };
}

/** Nhãn dạng viên thuốc (chữ in hoa giãn cách) — tự đo lại khi đổi cỡ chữ. */
function makePill(parent, label, { x, y, tick = null }) {
  const g = h('g', {}, parent);
  const line =
    tick == null
      ? null
      : h('line', { x1: x, x2: x, y1: y, y2: tick, stroke: C.ink, 'stroke-opacity': 0.5, 'stroke-linecap': 'round', style: SW(1.2) }, g);
  const rect = h('rect', { fill: C.cream, stroke: C.ink, 'stroke-opacity': 0.22, style: SW(1) }, g);
  const text = h(
    'text',
    {
      x,
      y,
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
      fill: C.ink,
      style: 'font-weight:600;letter-spacing:.09em',
      text: label.toLocaleUpperCase('vi'),
    },
    g
  );
  function layout(fs) {
    text.setAttribute('font-size', f1(fs));
    let w = 0;
    try {
      w = text.getComputedTextLength();
    } catch {
      w = 0;
    }
    if (!w) w = label.length * fs * 0.68;
    const ph = fs * 1.62;
    const pw = w + fs * 1.4;
    rect.setAttribute('x', f1(x - pw / 2));
    rect.setAttribute('y', f1(y - ph / 2));
    rect.setAttribute('width', f1(pw));
    rect.setAttribute('height', f1(ph));
    rect.setAttribute('rx', f1(ph / 2));
    if (line) line.setAttribute('y1', f1(y + ph / 2));
  }
  function setY(v) {
    y = v;
    text.setAttribute('y', v);
  }
  return { g, layout, setY };
}

function makeNote(parent, str, x, y) {
  return h(
    'text',
    { x, y, 'text-anchor': 'middle', fill: C.forest, style: 'font-style:italic;font-weight:500', text: str },
    parent
  );
}

// ---------- Hình học (toạ độ trong nhóm chồng lớp, trước khi dịch OY) ----------
const SHAPES = {
  pocket: {
    comfort:
      'M158 62H586C606 62 618 80 618 108C618 134 606 154 586 154H160Q150 154 150 149Q150 146 156 146H584C594 146 598 134 598 121C598 106 594 96 582 96H172C162 96 156 99 154 103Q152 107 149 105C146 101 146 92 146 78Q146 62 158 62Z',
    func: rr(164, 96, 426, 50, 10),
    base: rr(140, 158, 480, 42, 14),
  },
  groove: {
    comfort: rr(146, 62, 468, 34, 12),
    func: 'M160 96H600Q610 96 610 104V106Q610 110 606 110H600V131Q600 134 597 134H593Q590 134 590 131V110H578Q574 110 574 114V136Q574 146 564 146H196Q186 146 186 136V114Q186 110 182 110H170V131Q170 134 167 134H163Q160 134 160 131V110H154Q150 110 150 106V104Q150 96 160 96Z',
    base: 'M148 112H158V134Q158 138 162 138H168Q172 138 172 134V112H180Q184 112 184 116V146H576V116Q576 112 580 112H588V134Q588 138 592 138H598Q602 138 602 134V112H612Q620 112 620 120V188Q620 200 608 200H152Q140 200 140 188V120Q140 112 148 112Z',
  },
};
const STITCH = 'M164 69H586C603 69 611 86 611 108C611 130 603 150 586 150H166';
const SLOTS = [
  'M158 112V134Q158 138 162 138H168Q172 138 172 134V112',
  'M588 112V134Q588 138 592 138H598Q602 138 602 134V112',
];

export function mountAttachmentDiagram(container, options = {}) {
  const gsap = window.gsap;
  if (!gsap) throw new Error('[attachment] Cần nạp GSAP trước.');
  gsap.registerPlugin(...[window.DrawSVGPlugin, window.MorphSVGPlugin, window.CustomEase].filter(Boolean));
  const opts = { variant: 'pocket', reducedMotion: false, autoplay: true, scrub: false, plate: true, ...options };
  const reduced = !!opts.reducedMotion;
  const id = `cs-att-${++uid}`;
  const rnd = mulberry32(1127);
  let variant = opts.variant === 'groove' ? 'groove' : 'pocket';

  const settle = window.CustomEase
    ? window.CustomEase.create(`${id}-settle`, 'M0,0 C0.38,0 0.56,1.045 0.74,1.025 0.86,1.01 0.92,1 1,1')
    : 'power3.inOut';

  // ---------- SVG gốc ----------
  const svg = h('svg', {
    viewBox: `0 0 ${W} ${H}`,
    role: 'img',
    'aria-label': ARIA[variant],
    class: 'cs-diagram cs-diagram--attachment',
    style: 'display:block;width:100%;height:auto;font-family:inherit;overflow:hidden',
  });
  const defs = h('defs', {}, svg);

  const knit = h('pattern', { id: `${id}-knit`, width: 10, height: 10, patternUnits: 'userSpaceOnUse' }, defs);
  h('rect', { width: 10, height: 10, fill: C.comfort }, knit);
  h('path', { d: 'M0 2.5h4.2M5.8 2.5H10M2.5 5v4.2M7.5 5v4.2', stroke: C.comfortHi, 'stroke-width': 2.4, 'stroke-linecap': 'round' }, knit);

  // Cấu trúc rỗng: khoang tròn nối với nhau bằng kênh dẫn khí
  const air = h('pattern', { id: `${id}-air`, width: 32, height: 50, x: 168, y: 96, patternUnits: 'userSpaceOnUse' }, defs);
  h('rect', { width: 32, height: 50, fill: C.air }, air);
  h(
    'path',
    { d: 'M0 13H32M0 37H32M8 13L24 37M24 37L40 13M-8 13L8 37', stroke: C.airVoid, 'stroke-opacity': 0.5, 'stroke-width': 2.2, 'stroke-linecap': 'round', fill: 'none' },
    air
  );
  h('ellipse', { cx: 8, cy: 13, rx: 6.4, ry: 5.2, fill: C.airVoid }, air);
  h('ellipse', { cx: 24, cy: 37, rx: 6.4, ry: 5.2, fill: C.airVoid }, air);

  const eva = h('pattern', { id: `${id}-eva`, width: 14, height: 12, patternUnits: 'userSpaceOnUse' }, defs);
  h('rect', { width: 14, height: 12, fill: C.base }, eva);
  h('circle', { cx: 3, cy: 3, r: 1.1, fill: C.baseDark, 'fill-opacity': 0.45 }, eva);
  h('circle', { cx: 10, cy: 8, r: 0.9, fill: C.baseDark, 'fill-opacity': 0.4 }, eva);
  h('circle', { cx: 7, cy: 11, r: 0.6, fill: C.cream, 'fill-opacity': 0.25 }, eva);

  const plate = opts.plate
    ? h('rect', { x: 0.75, y: 0.75, width: W - 1.5, height: H - 1.5, rx: 18, fill: C.cream, stroke: C.ink, 'stroke-opacity': 0.12, 'stroke-width': 1.5 }, svg)
    : null;

  // Tiêu đề kỹ thuật góc trái (kiểu bản vẽ mặt cắt)
  const head = h('g', {}, svg);
  const headKicker = h('text', { x: 26, y: 34, fill: C.forest, style: 'font-weight:600;letter-spacing:.14em', text: 'MẶT CẮT A–A' }, head);
  const headName = h('text', { x: 26, y: 56, fill: C.ink, 'fill-opacity': 0.72, style: 'font-style:italic;font-weight:500', text: VARIANT_NAME[variant] }, head);

  const stack = h('g', { transform: 'translate(0 40)' }, svg);

  // Lớp phía sau: lòng túi (chỉ thấy khi lớp chức năng trượt ra)
  const pocketBack = h('g', {}, stack);
  h('path', { d: rr(150, 96, 448, 50, 8), fill: C.ink, 'fill-opacity': 0.09 }, pocketBack);

  const outline = { stroke: C.ink, 'stroke-opacity': 0.78, 'stroke-linejoin': 'round', style: SW(1.6) };
  const basePath = h('path', { d: SHAPES[variant].base, fill: `url(#${id}-eva)`, ...outline }, stack);
  const baseLabel = makePill(stack, 'Đế nền', { x: 380, y: 179 });

  const grooveBack = h('g', {}, stack);
  const slotHL = SLOTS.map((d) =>
    h('path', { d, fill: 'none', stroke: C.sun, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', style: SW(2.8) }, grooveBack)
  );

  const funcG = h('g', {}, stack);
  const funcPath = h('path', { d: SHAPES[variant].func, fill: `url(#${id}-air)`, ...outline }, funcG);
  const funcLabel = makePill(funcG, 'Lớp chức năng', { x: 330, y: 121 });

  const comfortG = h('g', {}, stack);
  const comfortPath = h('path', { d: SHAPES[variant].comfort, fill: `url(#${id}-knit)`, ...outline }, comfortG);
  const stitch = h(
    'path',
    { d: STITCH, fill: 'none', stroke: C.comfortLine, 'stroke-dasharray': '5 4', 'stroke-linecap': 'round', style: SW(1.3) },
    comfortG
  );
  const comfortLabel = makePill(comfortG, 'Lớp tiếp xúc', { x: 470, y: 36, tick: 62 });

  // Chú thích phía trước
  const pocketFront = h('g', {}, stack);
  const arrOut = handArrow(pocketFront, [[138, 86], [104, 77], [66, 78], [32, 88]], rnd);
  const txtOut = makeNote(pocketFront, 'rút ra', 86, 56);
  const arrIn = handArrow(pocketFront, [[30, 80], [68, 73], [106, 75], [140, 86]], rnd);
  const txtIn = makeNote(pocketFront, 'đưa vào', 86, 56);
  const arrBoth = handArrow(pocketFront, [[32, 84], [70, 76], [106, 77], [138, 86]], rnd, { both: true });
  const txtBoth = makeNote(pocketFront, 'trượt ra / vào', 86, 54);

  const grooveFront = h('g', {}, stack);
  const rings = [165, 595].map((cx) =>
    h('circle', { cx, cy: 112, r: 4, fill: 'none', stroke: C.sun, style: SW(2.2) }, grooveFront)
  );
  const arrClick = handArrow(grooveFront, [[98, 194], [120, 178], [138, 156], [151, 131]], rnd);
  const txtClick = makeNote(grooveFront, 'khớp vào rãnh', 72, 218);
  const arrDown = handArrow(grooveFront, [[110, 50], [122, 72], [138, 92], [152, 106]], rnd);

  const notes = [txtOut, txtIn, txtBoth, txtClick];
  const pills = [baseLabel, funcLabel, comfortLabel];
  const extras = { pocket: [pocketBack, pocketFront, stitch], groove: [grooveBack, grooveFront] };
  const allArrows = [arrOut, arrIn, arrBoth, arrClick, arrDown];

  container.appendChild(svg);

  // ---------- Trạng thái ----------
  function resetState() {
    gsap.set([funcG, comfortG], { x: 0, y: 0 });
    gsap.set(allArrows.flatMap((a) => a.parts), { drawSVG: '0%' });
    gsap.set([...allArrows.map((a) => a.g), ...notes, ...rings, ...slotHL], { opacity: 0 });
    gsap.set(slotHL, { drawSVG: '0%' });
    gsap.set(rings, { attr: { r: 4 } });
  }

  function applyVariant(v) {
    basePath.setAttribute('d', SHAPES[v].base);
    funcPath.setAttribute('d', SHAPES[v].func);
    comfortPath.setAttribute('d', SHAPES[v].comfort);
    gsap.set(extras[v], { opacity: 1 });
    gsap.set(extras[v === 'pocket' ? 'groove' : 'pocket'], { opacity: 0 });
    gsap.set(baseLabel.g, { y: v === 'groove' ? -6 : 0 });
  }

  const show = (a) => {
    gsap.set(a.g, { opacity: 1 });
    gsap.set(a.parts, { drawSVG: '100%' });
  };

  function applyStatic(v) {
    resetState();
    if (v === 'pocket') {
      gsap.set(funcG, { x: -72 });
      show(arrBoth);
      gsap.set(txtBoth, { opacity: 1 });
    } else {
      gsap.set(funcG, { y: -34 });
      gsap.set(comfortG, { y: -46 });
      gsap.set(slotHL, { opacity: 1, drawSVG: '100%' });
      show(arrDown);
      show(arrClick);
      gsap.set(txtClick, { opacity: 1 });
    }
  }

  // ---------- Timeline từng phương án (một chu kỳ, lặp) ----------
  function drawArrow(tl, a, at, dur = 0.6) {
    tl.set(a.g, { opacity: 1 }, at);
    tl.to(a.shaft, { drawSVG: '100%', duration: dur, ease: 'power1.inOut' }, at);
    tl.to(a.heads, { drawSVG: '100%', duration: 0.18, ease: 'power1.out' }, at + dur - 0.04);
  }

  function buildPocket() {
    const tl = gsap.timeline({ paused: true, repeat: -1, defaults: { ease: 'power2.inOut' } });
    tl.set(funcG, { x: 0 }, 0)
      .set(comfortG, { y: 0 }, 0)
      .set([arrOut.g, arrIn.g, txtOut, txtIn], { opacity: 0 }, 0)
      .set([...arrOut.parts, ...arrIn.parts], { drawSVG: '0%' }, 0);
    // Trượt ra
    tl.to(funcG, { x: -140, duration: 1.45 }, 0.6);
    drawArrow(tl, arrOut, 0.75);
    tl.to(txtOut, { opacity: 1, duration: 0.4, ease: 'power1.out' }, 0.9);
    // Dừng để thấy lòng túi trống, rồi đưa vào
    tl.to([arrOut.g, txtOut], { opacity: 0, duration: 0.35, ease: 'power1.in' }, 3.0);
    drawArrow(tl, arrIn, 3.2);
    tl.to(txtIn, { opacity: 1, duration: 0.4, ease: 'power1.out' }, 3.3);
    tl.to(funcG, { x: 0, duration: 1.5, ease: settle }, 3.2);
    // Vải "ôm" lại khi lớp chức năng vào chỗ
    tl.to(comfortG, { y: 1.4, duration: 0.14, ease: 'power1.out' }, 4.3).to(comfortG, { y: 0, duration: 0.5, ease: 'power2.out' }, 4.44);
    tl.to([arrIn.g, txtIn], { opacity: 0, duration: 0.4, ease: 'power1.in' }, 5.4);
    tl.set({}, {}, 6.4);
    return tl;
  }

  function buildGroove() {
    const tl = gsap.timeline({ paused: true, repeat: -1, defaults: { ease: 'power2.inOut' } });
    tl.set([funcG, comfortG], { x: 0, y: 0 }, 0)
      .set([...slotHL, ...rings, arrClick.g, txtClick], { opacity: 0 }, 0)
      .set([...slotHL, ...arrClick.parts], { drawSVG: '0%' }, 0)
      .set(rings, { attr: { r: 4 } }, 0);
    // Nhấc lên
    tl.to(funcG, { y: -34, duration: 0.85 }, 0.6);
    tl.to(comfortG, { y: -46, duration: 0.85 }, 0.68);
    // Lệch sang bên (khi chưa khớp, lớp có thể xê dịch)
    tl.to([funcG, comfortG], { x: -22, duration: 0.75 }, 1.4);
    // Rãnh trên đế sáng lên
    tl.set(slotHL, { opacity: 1 }, 2.0);
    tl.to(slotHL, { drawSVG: '100%', duration: 0.6, ease: 'power1.inOut' }, 2.0);
    // Căn thẳng
    tl.to([funcG, comfortG], { x: 0, duration: 0.8 }, 2.6);
    // Hạ xuống + "tách" nhẹ
    tl.to(funcG, { y: 0, duration: 0.42, ease: 'power3.in' }, 3.5);
    tl.to(funcG, { y: -1.8, duration: 0.07, ease: 'power1.out' }, 3.92).to(funcG, { y: 0, duration: 0.32, ease: 'power2.out' }, 3.99);
    tl.set(rings, { opacity: 1 }, 3.92).to(rings, { attr: { r: 22 }, opacity: 0, duration: 0.75, ease: 'power2.out' }, 3.92);
    tl.to(comfortG, { y: 0, duration: 0.65, ease: 'power3.inOut' }, 3.66);
    drawArrow(tl, arrClick, 4.05, 0.5);
    tl.to(txtClick, { opacity: 1, duration: 0.4, ease: 'power1.out' }, 4.1);
    tl.to(slotHL, { opacity: 0, duration: 0.6, ease: 'power1.inOut' }, 4.5);
    tl.to([arrClick.g, txtClick], { opacity: 0, duration: 0.4, ease: 'power1.in' }, 5.9);
    tl.set({}, {}, 6.6);
    return tl;
  }

  // ---------- Điều khiển phát ----------
  let tls = null;
  let wantPlay = !reduced && !opts.scrub && opts.autoplay !== false;
  let inView = typeof IntersectionObserver === 'undefined';
  let switching = null;

  applyVariant(variant);
  if (reduced) {
    applyStatic(variant);
  } else {
    resetState();
    tls = { pocket: buildPocket(), groove: buildGroove() };
    tls[variant].progress(0);
  }

  function sync() {
    if (!tls || switching) return;
    const tl = tls[variant];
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

  // ---------- Cỡ chữ / nét theo bề rộng thực (≥ 12px khi khung hẹp) ----------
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
      stack.setAttribute('transform', `translate(${L.tx} ${L.ty}) scale(${L.s})`);
      txtClick.setAttribute('x', L.clickX);
      txtClick.setAttribute('y', L.clickY);
      comfortLabel.setY(L.comfortY);
      txtClick.setAttribute('text-anchor', L.clickAnchor);
    }
    const u = L.w / wpx; // đơn vị viewBox trên mỗi pixel
    svg.style.setProperty('--k', (Math.min(1.9, Math.max(1, u * 0.9)) / L.s).toFixed(3));
    const fs = Math.max(11.5, 12 * u);
    pills.forEach((p) => p.layout(fs / L.s));
    const nfs = Math.max(12.5, 12.5 * u);
    notes.forEach((t) => t.setAttribute('font-size', f1(nfs / L.s)));
    const kfs = Math.max(11, 11.5 * u);
    headKicker.setAttribute('font-size', f1(kfs));
    headKicker.setAttribute('y', f1(16 + kfs));
    headName.setAttribute('font-size', f1(nfs));
    headName.setAttribute('y', f1(16 + kfs + nfs * 1.35));
  }
  relayout();
  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => relayout());
    ro.observe(container);
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => svg.isConnected && relayout());

  sync();

  // ---------- API ----------
  function setVariant(v) {
    v = v === 'groove' ? 'groove' : 'pocket';
    if (v === variant) return;
    const prev = variant;
    variant = v;
    svg.setAttribute('aria-label', ARIA[v]);
    if (reduced) {
      headName.textContent = VARIANT_NAME[v];
      applyVariant(v);
      applyStatic(v);
      return;
    }
    tls[prev].pause();
    if (switching) switching.kill();
    const tl = gsap.timeline({
      defaults: { ease: 'power2.inOut' },
      onComplete: () => {
        switching = null;
        resetState();
        tls[v].progress(0);
        sync();
      },
    });
    switching = tl;
    tl.to([funcG, comfortG], { x: 0, y: 0, duration: 0.4 }, 0);
    tl.to(extras[prev], { opacity: 0, duration: 0.35, ease: 'power1.in' }, 0);
    tl.to(headName, { opacity: 0, duration: 0.3, ease: 'power1.in' }, 0);
    tl.call(() => { headName.textContent = VARIANT_NAME[v]; }, null, 0.32);
    tl.to(headName, { opacity: 1, duration: 0.4, ease: 'power1.out' }, 0.34);
    tl.to(basePath, { morphSVG: SHAPES[v].base, duration: 0.85 }, 0.3);
    tl.to(funcPath, { morphSVG: SHAPES[v].func, duration: 0.85 }, 0.36);
    tl.to(comfortPath, { morphSVG: SHAPES[v].comfort, duration: 0.85 }, 0.42);
    tl.to(baseLabel.g, { y: v === 'groove' ? -6 : 0, duration: 0.85 }, 0.3);
    tl.call(() => resetState(), null, 0.9);
    tl.to(extras[v], { opacity: 1, duration: 0.4, ease: 'power1.out' }, 0.95);
  }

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
    /** t ∈ [0,1] ánh xạ một chu kỳ của phương án hiện tại (dùng cho ScrollTrigger scrub). */
    setProgress(t) {
      if (reduced || !tls) return;
      wantPlay = false;
      if (switching) {
        switching.progress(1);
      }
      const tl = tls[variant];
      tl.pause();
      tl.progress(Math.min(0.9999, Math.max(0, Number(t) || 0)));
    },
    setVariant,
    getVariant: () => variant,
    /** Đo lại bề rộng khung và cập nhật bố cục/cỡ chữ (tự gọi qua ResizeObserver). */
    refresh: relayout,
    destroy() {
      if (switching) switching.kill();
      if (tls) Object.values(tls).forEach((tl) => tl.kill());
      if (io) io.disconnect();
      if (ro) ro.disconnect();
      svg.remove();
    },
  };
}
