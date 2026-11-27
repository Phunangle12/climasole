/* =========================================================
   CLIMASOLE — "Hút ẩm không đồng nghĩa với giữ chân khô" (DRY MODE)
   mountMoistureStages(container, opts) → { play, pause, setProgress, getStage, refresh, destroy }
   Ba giai đoạn: 01 Tiếp nhận · 02 Phân bố và lưu giữ · 03 Giải phóng.
   Một giọt ẩm đi theo một đường nối ba giai đoạn (MotionPathPlugin).
   Bố cục ngang khi khung ≥ 640px, xếp dọc khi hẹp hơn (dựng lại khi đổi cỡ).
   setProgress(t): [0, 1/3) → 01, [1/3, 2/3) → 02, [2/3, 1] → 03.
   Cần GSAP + MotionPathPlugin + DrawSVGPlugin nạp sẵn dạng global.
   ========================================================= */
import { mulberry32 } from '../utils.js';

const NS = 'http://www.w3.org/2000/svg';
const ARIA =
  'Sơ đồ ba giai đoạn của lớp DRY MODE — hút ẩm không đồng nghĩa với giữ chân khô. 01 Tiếp nhận độ ẩm: giọt ẩm rơi xuống lớp tiếp xúc và đi vào mạng sợi của lớp chức năng. 02 Phân bố và lưu giữ: độ ẩm lan rộng trong mạng sợi thay vì đọng trên bề mặt. 03 Giải phóng độ ẩm: lớp chức năng được tháo khỏi đế nền, để ngoài không khí, hơi ẩm bay lên và vùng ẩm nhạt dần.';
const STAGES = [
  { num: '01', title: 'Tiếp nhận độ ẩm' },
  { num: '02', title: 'Phân bố và lưu giữ' },
  { num: '03', title: 'Giải phóng độ ẩm' },
];
const HORIZONTAL_FROM = 640;
const D = 2; // thời lượng mỗi giai đoạn (s) — 3 đoạn bằng nhau để setProgress ánh xạ chuẩn
const HOLD = 1.4;
const TC = 18; // độ dày (phóng đại) lớp tiếp xúc
const TD = 56; // lớp DRY
const TB = 20; // đế nền

const C = {
  forest: 'var(--c-forest,#174C43)',
  cream: 'var(--c-cream,#F5F1E6)',
  rain: 'var(--c-rain,#76B6C9)',
  rainDeep: 'var(--c-rain-deep,#3F8FA8)',
  sage: 'var(--c-sage,#DDE9E1)',
  ink: 'var(--c-ink,#26332D)',
  white: 'var(--c-paper,#FFFDF8)',
  comfort: 'var(--c-layer-comfort,#EAD9BC)',
  comfortHi: 'var(--c-layer-comfort-hi,#F5EAD5)',
  dry: 'var(--c-layer-dry,#F2ECDF)',
  dryLine: 'var(--c-layer-dry-line,#D3C6AA)',
  fiber: 'var(--c-layer-dry-fiber,#C2AE88)',
  base: 'var(--c-layer-base,#8D928E)',
  baseDark: 'var(--c-layer-base-dark,#6F7571)',
};

const SW = (n) => `stroke-width:calc(${n}px * var(--k, 1))`;
const f1 = (n) => Math.round(n * 10) / 10;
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

function handArrow(parent, pts, rnd, { color = C.forest, width = 1.6, size = 6.5 } = {}) {
  const p = pts.map((q, i) =>
    i === 0 || i === pts.length - 1 ? q : [q[0] + (rnd() - 0.5) * 1.6, q[1] + (rnd() - 0.5) * 1.6]
  );
  const g = h('g', { fill: 'none', stroke: color, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', style: SW(width) }, parent);
  const shaft = h('path', { d: smooth(p) }, g);
  const tip = p[p.length - 1];
  const prev = p[p.length - 2];
  const a = Math.atan2(tip[1] - prev[1], tip[0] - prev[0]);
  const a1 = a + Math.PI - 0.5;
  const a2 = a + Math.PI + 0.45;
  const head = h(
    'path',
    {
      d: `M${f1(tip[0] + Math.cos(a1) * size)} ${f1(tip[1] + Math.sin(a1) * size)}L${f1(tip[0])} ${f1(tip[1])}L${f1(tip[0] + Math.cos(a2) * size * 0.85)} ${f1(tip[1] + Math.sin(a2) * size * 0.85)}`,
    },
    g
  );
  return { g, parts: [shaft, head], shaft, head };
}

/** Hình học theo bố cục: 'h' (ngang) hoặc 'v' (dọc). */
function geometry(mode) {
  if (mode === 'h') {
    const PW = 288;
    const PH = 292;
    return {
      mode,
      W: 960,
      H: 340,
      PW,
      PH,
      BW: 240,
      lift: 70,
      wisp: 42,
      panels: [0, 1, 2].map((i) => ({ x: 24 + i * (PW + 24), y: 24 })),
      dropFrom: 82,
      vaporTo: 74,
    };
  }
  const PW = 372;
  const PH = 244;
  const gap = 16;
  return {
    mode,
    W: 420,
    H: 48 + 3 * PH + 2 * gap,
    PW,
    PH,
    BW: 300,
    lift: 52,
    wisp: 28,
    panels: [0, 1, 2].map((i) => ({ x: 24, y: 24 + i * (PH + gap) })),
    dropFrom: 64,
    vaporTo: 60,
  };
}

export function mountMoistureStages(container, options = {}) {
  const gsap = window.gsap;
  if (!gsap) throw new Error('[moisture-stages] Cần nạp GSAP trước.');
  gsap.registerPlugin(...[window.MotionPathPlugin, window.DrawSVGPlugin].filter(Boolean));
  const opts = { reducedMotion: false, autoplay: true, scrub: false, plate: true, onStageChange: null, ...options };
  const reduced = !!opts.reducedMotion;
  const id = `cs-mst-${++uid}`;

  let wantPlay = !reduced && !opts.scrub && opts.autoplay !== false;
  let inView = typeof IntersectionObserver === 'undefined';
  let stage = -1;
  let cur = null; // bản dựng hiện tại
  let mode = '';

  function emitStage(i) {
    if (i === stage) return;
    stage = i;
    if (typeof opts.onStageChange === 'function') opts.onStageChange(i);
  }

  // ---------- Dựng toàn bộ SVG cho một bố cục ----------
  function build(m) {
    const G = geometry(m);
    const { PW, PH, BW } = G;
    const bx = (PW - BW) / 2;
    const yC = PH - 30 - TC - TD - TB; // mặt trên lớp tiếp xúc
    const yDryT = yC + TC;
    const yDryB = yDryT + TD;
    const yD = yDryT + TD / 2; // tâm lớp DRY
    const yBaseT = yDryB;
    const rnd = mulberry32(31);

    const svg = h('svg', {
      viewBox: `0 0 ${G.W} ${G.H}`,
      role: 'img',
      'aria-label': ARIA,
      class: `cs-diagram cs-diagram--moisture is-${m === 'h' ? 'horizontal' : 'vertical'}`,
      style: 'display:block;width:100%;height:auto;font-family:inherit;overflow:hidden',
    });
    const defs = h('defs', {}, svg);
    const pid = `${id}-${m}`;

    const knit = h('pattern', { id: `${pid}-knit`, width: 10, height: 10, patternUnits: 'userSpaceOnUse' }, defs);
    h('rect', { width: 10, height: 10, fill: C.comfort }, knit);
    h('path', { d: 'M0 2.5h4.2M5.8 2.5H10M2.5 5v4.2M7.5 5v4.2', stroke: C.comfortHi, 'stroke-width': 2.4, 'stroke-linecap': 'round' }, knit);
    const quilt = h('pattern', { id: `${pid}-quilt`, width: 28, height: 28, x: bx, y: yDryT, patternUnits: 'userSpaceOnUse' }, defs);
    h('rect', { width: 28, height: 28, fill: C.dry }, quilt);
    h('path', { d: 'M0 0L14 14L28 0M0 28L14 14L28 28', fill: 'none', stroke: C.dryLine, 'stroke-width': 1.1 }, quilt);
    h('circle', { cx: 14, cy: 14, r: 1.1, fill: C.dryLine }, quilt);
    const eva = h('pattern', { id: `${pid}-eva`, width: 14, height: 12, patternUnits: 'userSpaceOnUse' }, defs);
    h('rect', { width: 14, height: 12, fill: C.base }, eva);
    h('circle', { cx: 3, cy: 3, r: 1.1, fill: C.baseDark, 'fill-opacity': 0.45 }, eva);
    h('circle', { cx: 10, cy: 8, r: 0.9, fill: C.baseDark, 'fill-opacity': 0.4 }, eva);
    const wet = h('radialGradient', { id: `${pid}-wet` }, defs);
    h('stop', { offset: 0, 'stop-color': C.rain, 'stop-opacity': 0.7 }, wet);
    h('stop', { offset: 0.6, 'stop-color': C.rain, 'stop-opacity': 0.42 }, wet);
    h('stop', { offset: 1, 'stop-color': C.rain, 'stop-opacity': 0 }, wet);
    const dryClipId = `${pid}-dryclip`;
    const dryClip = h('clipPath', { id: dryClipId, clipPathUnits: 'userSpaceOnUse' }, defs);
    h('rect', { x: bx, y: yDryT, width: BW, height: TD, rx: 3 }, dryClip);

    // Sợi cellulose (tất định): dùng chung cho cả ba khung
    const fibers = [];
    const nF = Math.round(BW / 15);
    for (let i = 0; i < nF; i++) {
      const len = 46 + rnd() * 70;
      const x0 = bx - 20 + rnd() * (BW + 10);
      const y0 = yDryT + 7 + rnd() * (TD - 14);
      const pts = [];
      const steps = 4;
      for (let s = 0; s <= steps; s++) {
        pts.push([x0 + (len * s) / steps, Math.max(yDryT + 3, Math.min(yDryB - 3, y0 + (rnd() - 0.5) * 14))]);
      }
      fibers.push(smooth(pts));
    }

    const plate = opts.plate
      ? h('rect', { x: 0.75, y: 0.75, width: G.W - 1.5, height: G.H - 1.5, rx: 18, fill: C.cream, stroke: C.ink, 'stroke-opacity': 0.12, 'stroke-width': 1.5 }, svg)
      : null;
    const content = h('g', {}, svg);

    // ---------- Ba khung ----------
    const P = G.panels.map((o, i) => {
      const g = h('g', { transform: `translate(${o.x} ${o.y})` }, content);
      h('rect', { x: 0, y: 0, width: PW, height: PH, rx: 14, fill: C.sage, 'fill-opacity': 0.55, stroke: C.ink, 'stroke-opacity': 0.08, style: SW(1) }, g);

      // Tiêu đề: huy hiệu số + tên giai đoạn
      const head = h('g', {}, g);
      const badgeOff = h('circle', { fill: 'none', stroke: C.forest, 'stroke-opacity': 0.45, style: SW(1.3) }, head);
      const badgeOn = h('circle', { fill: C.forest }, head);
      const numOff = h('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: C.forest, 'fill-opacity': 0.6, style: 'font-weight:700;letter-spacing:.04em', text: STAGES[i].num }, head);
      const numOn = h('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: C.cream, style: 'font-weight:700;letter-spacing:.04em', text: STAGES[i].num }, head);
      const title = h('text', { 'dominant-baseline': 'central', fill: C.forest, style: 'font-weight:600', text: STAGES[i].title }, head);

      const ill = h('g', {}, g);
      // Đế nền (giữ lại)
      h('rect', { x: bx, y: yBaseT, width: BW, height: TB, rx: 4, fill: `url(#${pid}-eva)`, stroke: C.ink, 'stroke-opacity': 0.6, style: SW(1.3) }, ill);
      const ghost =
        i === 2
          ? h('rect', { x: bx + 1, y: yDryT + 1, width: BW - 2, height: TD - 2, rx: 4, fill: 'none', stroke: C.forest, 'stroke-opacity': 0.45, 'stroke-dasharray': '4 4', style: SW(1.2), opacity: 0 }, ill)
          : null;

      // Lớp DRY + mạng sợi + vùng ẩm
      const dryG = h('g', {}, ill);
      h('rect', { x: bx, y: yDryT, width: BW, height: TD, rx: 4, fill: `url(#${pid}-quilt)` }, dryG);
      const fibG = h('g', { 'clip-path': `url(#${dryClipId})`, fill: 'none', 'stroke-linecap': 'round' }, dryG);
      fibers.forEach((d) => h('path', { d, stroke: C.fiber, 'stroke-opacity': 0.6, style: SW(1) }, fibG));
      const wetClipId = `${pid}-wet${i}`;
      const wetClip = h('clipPath', { id: wetClipId, clipPathUnits: 'userSpaceOnUse' }, defs);
      const wetClipE = h('ellipse', { cx: PW / 2, cy: yD, rx: 0, ry: 0 }, wetClip);
      const wetG = h('g', { 'clip-path': `url(#${dryClipId})` }, dryG);
      const wetE = h('ellipse', { cx: PW / 2, cy: yD, rx: 0, ry: 0, fill: `url(#${pid}-wet)` }, wetG);
      const wetFib = h('g', { 'clip-path': `url(#${wetClipId})`, fill: 'none', 'stroke-linecap': 'round' }, wetG);
      fibers.forEach((d) => h('path', { d, stroke: C.rainDeep, style: SW(1.5) }, wetFib));
      h('rect', { x: bx, y: yDryT, width: BW, height: TD, rx: 4, fill: 'none', stroke: C.ink, 'stroke-opacity': 0.6, style: SW(1.3) }, dryG);

      // Lớp tiếp xúc (khung 1–2)
      let comfort = null;
      if (i < 2) {
        comfort = h('rect', { x: bx, y: yC, width: BW, height: TC, rx: 4, fill: `url(#${pid}-knit)`, stroke: C.ink, 'stroke-opacity': 0.6, style: SW(1.3) }, ill);
      }
      return { g, head, badgeOn, numOn, numOff, badgeOff, title, ill, dryG, wetE, wetClipE, wetG, wetFib, comfort, ghost, origin: o };
    });

    // Chi tiết riêng từng giai đoạn
    const cx = PW / 2;
    // 01 — vệt thấm qua lớp vải
    const trickle = [-7, 0, 6].map((dx) => h('circle', { cx: cx + dx, cy: yC + 3, r: 2.2, fill: C.rain, opacity: 0 }, P[0].ill));
    // 02 — mũi tên lan toả trong mạng sợi
    const spreadL = handArrow(P[1].dryG, [[cx - 18, yD + 13], [cx - 44, yD + 11], [cx - 72, yD + 14]], rnd);
    const spreadR = handArrow(P[1].dryG, [[cx + 18, yD + 13], [cx + 44, yD + 11], [cx + 72, yD + 14]], rnd);
    // 03 — hơi ẩm bốc lên + gió lùa (gắn vào lớp đã nhấc)
    const liftTop = yDryT - G.lift;
    const vaporG = h('g', { fill: 'none', 'stroke-linecap': 'round' }, P[2].ill);
    const wisps = [-0.3, -0.1, 0.1, 0.3].map((k, j) => {
      const x = cx + k * BW + (rnd() - 0.5) * 6;
      const y = liftTop - 6;
      const hgt = G.wisp + (j % 2) * 6;
      return h(
        'path',
        {
          d: smooth([[x, y], [x - 5, y - hgt * 0.25], [x + 5, y - hgt * 0.5], [x - 4, y - hgt * 0.75], [x + 2, y - hgt]]),
          stroke: C.rain,
          style: SW(2),
          opacity: 0,
        },
        vaporG
      );
    });
    const breeze = [
      handArrow(P[2].ill, [[bx - 14, liftTop - 14], [bx + 26, liftTop - 20], [bx + 64, liftTop - 14]], rnd, { color: C.forest, width: 1.3, size: 5 }),
      handArrow(P[2].ill, [[bx + BW - 70, yDryT - 10], [bx + BW - 30, yDryT - 16], [bx + BW + 12, yDryT - 10]], rnd, { color: C.forest, width: 1.3, size: 5 }),
    ];
    breeze.forEach((b) => gsap.set(b.g, { opacity: 0 }));

    // ---------- Đường nối + giọt ẩm (toạ độ toàn cục) ----------
    const gx = (i) => G.panels[i].x + cx;
    const gy = (i, y) => G.panels[i].y + y;
    const yG = yD - 10; // đường đi hơi phía trên tâm để không đè mũi tên lan toả
    const segs = [];
    segs.push(`M${gx(0)} ${gy(0, G.dropFrom)}L${gx(0)} ${gy(0, yC)}`); // rơi xuống bề mặt
    segs.push(`L${gx(0)} ${gy(0, yG)}`); // thấm vào lớp DRY
    const link = (a, b) => {
      const ya = gy(a, yG);
      const yb = gy(b, yG);
      if (m === 'h') {
        const xr = G.panels[a].x + bx + BW;
        const xl = G.panels[b].x + bx;
        const mid = (xr + xl) / 2;
        const top = ya - 58;
        return `L${xr - 10} ${ya}C${xr + 12} ${ya} ${mid - 18} ${top} ${mid} ${top}C${mid + 18} ${top} ${xl - 12} ${yb} ${xl + 10} ${yb}L${gx(b)} ${yb}`;
      }
      const xr = G.panels[a].x + bx + BW;
      const xo = xr + 18;
      return `L${xr - 10} ${ya}C${xo} ${ya} ${xo} ${ya} ${xo} ${ya + 24}L${xo} ${yb - 24}C${xo} ${yb} ${xo} ${yb} ${xr - 10} ${yb}L${gx(b)} ${yb}`;
    };
    segs.push(link(0, 1));
    segs.push(link(1, 2));
    const yL = gy(2, yG) - G.lift;
    segs.push(`L${gx(2)} ${yL}`); // lớp được nhấc khỏi đế
    const vTop = gy(2, G.vaporTo);
    const span = yL - vTop;
    segs.push(
      `C${gx(2) - 12} ${yL - span * 0.3} ${gx(2) + 12} ${yL - span * 0.55} ${gx(2)} ${yL - span * 0.75}C${gx(2) - 7} ${yL - span * 0.85} ${gx(2) + 4} ${vTop + 4} ${gx(2)} ${vTop}`
    );
    const fullD = segs.join('');
    const guide = h('path', { d: fullD, fill: 'none', stroke: C.forest, 'stroke-opacity': 0.32, 'stroke-dasharray': '1.5 5', 'stroke-linecap': 'round', style: SW(1.6) }, content);
    const trail = h('path', { d: fullD, fill: 'none', stroke: C.forest, 'stroke-opacity': 0.5, 'stroke-linecap': 'round', style: SW(1.6) }, content);

    // Giọt ẩm (gốc toạ độ = đáy giọt)
    const token = h('g', {}, content);
    const drop = h('g', {}, token);
    h('path', { d: 'M0 -24C4 -18 9 -12.5 9 -7.5A9 9 0 0 1 -9 -7.5C-9 -12.5 -4 -18 0 -24Z', fill: C.rain, stroke: C.forest, 'stroke-opacity': 0.7, style: SW(1.3) }, drop);
    h('path', { d: 'M-3.6 -10.5Q-4.2 -6 -1.2 -4', fill: 'none', stroke: C.white, 'stroke-opacity': 0.9, 'stroke-linecap': 'round', style: SW(1.6) }, drop);
    const dot = h('circle', { cx: 0, cy: 0, r: 4.6, fill: C.rain, stroke: C.forest, 'stroke-opacity': 0.75, style: SW(1.3), opacity: 0 }, token);

    container.appendChild(svg);

    // Tỉ lệ độ dài từng đoạn trên đường nối (để giọt + vệt tiến trình khớp nhau)
    const lens = [];
    let acc = '';
    const probe = h('path', { fill: 'none', stroke: 'none' }, content);
    let prevLen = 0;
    segs.forEach((s) => {
      acc += s;
      probe.setAttribute('d', acc);
      const L = probe.getTotalLength();
      lens.push(L - prevLen);
      prevLen = L;
    });
    probe.remove();
    const total = prevLen || 1;
    const F = [0];
    lens.forEach((l) => F.push(F[F.length - 1] + l / total));
    // F: 0 bắt đầu · 1 chạm bề mặt · 2 trong lớp DRY (01) · 3 tâm khung 02 · 4 tâm khung 03 · 5 lớp đã nhấc · 6 đỉnh hơi ẩm
    const pct = (f) => `${f1(f * 1000) / 10}%`;

    // ---------- Trạng thái ban đầu ----------
    const rx1 = 30;
    const rxFull = BW * 0.54;
    function reset() {
      gsap.set(token, { x: gx(0), y: gy(0, G.dropFrom) });
      gsap.set(drop, { opacity: 1, scaleX: 1, scaleY: 1, transformOrigin: '50% 100%' });
      gsap.set(dot, { opacity: 0, scale: 1, transformOrigin: '50% 50%' });
      gsap.set(trail, { drawSVG: '0% 0%' });
      gsap.set(trickle, { opacity: 0, y: 0 });
      P.forEach((p, i) => {
        gsap.set([p.wetE, p.wetClipE], { attr: { rx: i === 0 ? 0 : i === 1 ? rx1 : rxFull, ry: i === 0 ? 0 : i === 1 ? 17 : 34 } });
        gsap.set([p.wetE, p.wetFib], { opacity: 1 });
        gsap.set([p.badgeOn, p.numOn], { opacity: 0 });
        gsap.set([p.title, p.numOff], { opacity: 0.55 });
        gsap.set(p.ill, { opacity: i === 0 ? 1 : 0.4 });
      });
      gsap.set(P[2].dryG, { x: 0, y: 0, rotation: 0, svgOrigin: `${cx} ${yD}` });
      gsap.set(P[2].ghost, { opacity: 0 });
      gsap.set([...spreadL.parts, ...spreadR.parts, ...wisps, ...breeze.flatMap((b) => b.parts)], { drawSVG: '0%' });
      gsap.set([spreadL.g, spreadR.g, ...breeze.map((b) => b.g)], { opacity: 0 });
      gsap.set(wisps, { opacity: 0, y: 0 });
    }

    const activate = (tl, i, at) => {
      if (i > 0) tl.to(P[i].ill, { opacity: 1, duration: 0.45, ease: 'power1.inOut' }, at);
      P.forEach((p, j) => {
        const on = j === i;
        tl.to([p.badgeOn, p.numOn], { opacity: on ? 1 : 0, duration: 0.35, ease: 'power1.inOut' }, at);
        tl.to([p.title], { opacity: on ? 1 : 0.55, duration: 0.35, ease: 'power1.inOut' }, at);
      });
    };

    function buildMain() {
      const tl = gsap.timeline({
        paused: true,
        onUpdate() {
          emitStage(Math.min(2, Math.floor(tl.progress() * 3)));
        },
      });
      // ---------- 01 · Tiếp nhận ----------
      activate(tl, 0, 0);
      tl.to(token, { motionPath: { path: guide, start: F[0], end: F[1] }, duration: 0.75, ease: 'power2.in' }, 0.15);
      tl.fromTo(trail, { drawSVG: '0% 0%' }, { drawSVG: `0% ${pct(F[1])}`, duration: 0.75, ease: 'power2.in', immediateRender: false }, 0.15);
      tl.to(drop, { scaleY: 0.6, scaleX: 1.32, duration: 0.12, ease: 'power1.out' }, 0.9);
      tl.to(drop, { opacity: 0, scale: 0.3, duration: 0.3, ease: 'power2.in' }, 1.02);
      tl.to(dot, { opacity: 1, duration: 0.2, ease: 'power1.out' }, 1.05);
      tl.to(token, { motionPath: { path: guide, start: F[1], end: F[2] }, duration: 0.5, ease: 'power1.inOut' }, 1.05);
      tl.to(trail, { drawSVG: `0% ${pct(F[2])}`, duration: 0.5, ease: 'power1.inOut' }, 1.05);
      tl.to(trickle, { opacity: 1, duration: 0.15, stagger: 0.1, ease: 'power1.out' }, 0.98);
      tl.to(trickle, { y: 22, duration: 0.6, stagger: 0.1, ease: 'power1.in' }, 1.0);
      tl.to(trickle, { opacity: 0, duration: 0.2, stagger: 0.1, ease: 'power1.in' }, 1.42);
      tl.to([P[0].wetE, P[0].wetClipE], { attr: { rx: rx1, ry: 17 }, duration: 0.85, ease: 'power2.out' }, 1.2);
      tl.to(dot, { opacity: 0, duration: 0.25, ease: 'power1.in' }, 1.6);
      // ---------- 02 · Phân bố và lưu giữ ----------
      activate(tl, 1, D);
      tl.set(dot, { opacity: 1 }, D + 0.02);
      tl.to(token, { motionPath: { path: guide, start: F[2], end: F[3] }, duration: 0.9, ease: 'power1.inOut' }, D + 0.02);
      tl.to(trail, { drawSVG: `0% ${pct(F[3])}`, duration: 0.9, ease: 'power1.inOut' }, D + 0.02);
      tl.to(dot, { opacity: 0, duration: 0.25, ease: 'power1.in' }, D + 0.85);
      tl.to([P[1].wetE, P[1].wetClipE], { attr: { rx: rxFull, ry: 34 }, duration: 1.15, ease: 'power2.out' }, D + 0.75);
      tl.set([spreadL.g, spreadR.g], { opacity: 1 }, D + 0.85);
      [spreadL, spreadR].forEach((a) => {
        tl.to(a.shaft, { drawSVG: '100%', duration: 0.5, ease: 'power1.inOut' }, D + 0.85);
        tl.to(a.head, { drawSVG: '100%', duration: 0.15, ease: 'power1.out' }, D + 1.32);
      });
      // ---------- 03 · Giải phóng ----------
      activate(tl, 2, 2 * D);
      tl.set(dot, { opacity: 1 }, 2 * D + 0.02);
      tl.to(token, { motionPath: { path: guide, start: F[3], end: F[4] }, duration: 0.7, ease: 'power1.inOut' }, 2 * D + 0.02);
      tl.to(trail, { drawSVG: `0% ${pct(F[4])}`, duration: 0.7, ease: 'power1.inOut' }, 2 * D + 0.02);
      tl.to(dot, { opacity: 0, duration: 0.15, ease: 'power1.in' }, 2 * D + 0.62);
      tl.to(P[2].dryG, { y: -G.lift, rotation: -3, duration: 0.75, ease: 'power2.inOut' }, 2 * D + 0.6);
      tl.to(P[2].ghost, { opacity: 1, duration: 0.4, ease: 'power1.out' }, 2 * D + 0.95);
      tl.to(trail, { drawSVG: `0% ${pct(F[5])}`, duration: 0.75, ease: 'power2.inOut' }, 2 * D + 0.6);
      breeze.forEach((b, j) => {
        tl.set(b.g, { opacity: 1 }, 2 * D + 1.15 + j * 0.2);
        tl.to(b.shaft, { drawSVG: '100%', duration: 0.5, ease: 'power1.inOut' }, 2 * D + 1.15 + j * 0.2);
        tl.to(b.head, { drawSVG: '100%', duration: 0.14, ease: 'power1.out' }, 2 * D + 1.6 + j * 0.2);
      });
      wisps.forEach((w, j) => {
        const at = 2 * D + 1.2 + j * 0.13;
        tl.set(w, { opacity: 0.95 }, at);
        tl.fromTo(w, { drawSVG: '0% 0%' }, { drawSVG: '0% 100%', duration: 0.6, ease: 'power1.out', immediateRender: false }, at);
        tl.to(w, { y: -6, opacity: 0.75, duration: 0.6, ease: 'sine.out' }, at + 0.1);
      });
      tl.to([P[2].wetE, P[2].wetFib], { opacity: 0.12, duration: 0.75, ease: 'power1.inOut' }, 2 * D + 1.2);
      tl.set(dot, { opacity: 1, scale: 1 }, 2 * D + 1.35);
      tl.to(token, { motionPath: { path: guide, start: F[5], end: F[6] }, duration: 0.6, ease: 'power1.out' }, 2 * D + 1.35);
      tl.to(trail, { drawSVG: `0% ${pct(F[6])}`, duration: 0.6, ease: 'power1.out' }, 2 * D + 1.35);
      tl.to(dot, { scale: 2.2, opacity: 0, duration: 0.6, ease: 'power1.in' }, 2 * D + 1.35);
      tl.set({}, {}, 3 * D);
      return tl;
    }

    function applyStatic() {
      // Mỗi khung ở trạng thái giải thích đầy đủ; mọi tiêu đề đều sáng.
      gsap.set(trail, { drawSVG: '0% 100%' });
      gsap.set(token, { x: gx(0), y: gy(0, yC - 10) });
      gsap.set(drop, { opacity: 1 });
      gsap.set(dot, { opacity: 0 });
      gsap.set(trickle, { opacity: 0.9, y: 8 });
      gsap.set([P[0].wetE, P[0].wetClipE], { attr: { rx: rx1, ry: 17 } });
      gsap.set([P[1].wetE, P[1].wetClipE], { attr: { rx: rxFull, ry: 34 } });
      gsap.set([spreadL.g, spreadR.g, ...breeze.map((b) => b.g)], { opacity: 1 });
      gsap.set([...spreadL.parts, ...spreadR.parts, ...breeze.flatMap((b) => b.parts), ...wisps], { drawSVG: '100%' });
      gsap.set(P[2].dryG, { y: -G.lift, rotation: -3 });
      gsap.set(P[2].ghost, { opacity: 1 });
      gsap.set([P[2].wetE, P[2].wetFib], { opacity: 0.3 });
      gsap.set(wisps, { opacity: 0.85, y: -4 });
      P.forEach((p) => {
        gsap.set([p.badgeOn, p.numOn, p.title, p.ill], { opacity: 1 });
      });
    }

    // Cỡ chữ theo bề rộng thực
    function fonts(wpx) {
      const u = G.W / wpx;
      const k = Math.min(1.9, Math.max(1, u * 0.9));
      svg.style.setProperty('--k', k.toFixed(3));
      const tfs = Math.max(13.5, 12.5 * u);
      const nfs = Math.max(11, 11 * u);
      const r = Math.max(14, nfs * 1.25);
      P.forEach((p) => {
        const cy = 18 + r;
        [p.badgeOn, p.badgeOff].forEach((c) => {
          c.setAttribute('cx', f1(16 + r));
          c.setAttribute('cy', f1(cy));
          c.setAttribute('r', f1(r));
        });
        [p.numOn, p.numOff].forEach((t) => {
          t.setAttribute('x', f1(16 + r));
          t.setAttribute('y', f1(cy + 0.5));
          t.setAttribute('font-size', f1(nfs));
        });
        p.title.setAttribute('x', f1(16 + 2 * r + tfs * 0.6));
        p.title.setAttribute('y', f1(cy));
        p.title.setAttribute('font-size', f1(tfs));
      });
      const dotR = f1(Math.max(4.6, 4 * k));
      dot.setAttribute('r', dotR);
    }

    let main = null;
    let loop = null;
    if (reduced) {
      reset();
      applyStatic();
    } else {
      reset();
      main = buildMain();
      main.progress(0);
      // Vòng lặp: chạy 3 giai đoạn → nghỉ để đọc → mờ đi → về đầu (khi đang ẩn) → hiện lại.
      // Đặt phần "về đầu + hiện lại" ở cuối chu kỳ để lần phát đầu tiên không bị nháy.
      const dur = main.duration();
      loop = gsap.timeline({ paused: true, repeat: -1 });
      loop.add(main.tweenFromTo(0, dur, { ease: 'none' }), 0);
      loop.to(content, { opacity: 0, duration: 0.45, ease: 'power1.in' }, dur + HOLD);
      loop.call(() => main.progress(0), null, dur + HOLD + 0.47);
      loop.to(content, { opacity: 1, duration: 0.45, ease: 'power1.out' }, dur + HOLD + 0.5);
    }

    return {
      svg,
      content,
      main,
      loop,
      fonts,
      kill() {
        if (loop) loop.kill();
        if (main) main.kill();
        svg.remove();
      },
    };
  }

  // ---------- Điều khiển ----------
  function sync() {
    if (!cur || !cur.loop) return;
    if (wantPlay && inView) cur.loop.play();
    else cur.loop.pause();
  }

  function relayout() {
    const wpx = container.clientWidth || (cur && cur.svg.getBoundingClientRect().width);
    if (!wpx) return;
    const m = wpx >= HORIZONTAL_FROM ? 'h' : 'v';
    if (m !== mode) {
      // Dựng lại, giữ tiến trình hiện tại
      let t = 0;
      let loopT = 0;
      if (cur && cur.main) {
        t = cur.main.progress();
        loopT = cur.loop.time();
      }
      if (cur) cur.kill();
      mode = m;
      cur = build(m);
      if (cur.main) {
        if (wantPlay) {
          cur.loop.time(loopT);
        } else {
          cur.main.progress(t);
        }
      }
      cur.fonts(wpx);
      sync();
      return;
    }
    cur.fonts(wpx);
  }

  relayout();
  if (!cur) {
    // Khung chưa có bề rộng (đang ẩn): dựng tạm theo bố cục ngang
    mode = 'h';
    cur = build('h');
    cur.fonts(960);
  }
  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => relayout());
    ro.observe(container);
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
    io.observe(container);
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => cur && cur.svg.isConnected && relayout());
  sync();
  if (!reduced && !wantPlay) emitStage(0);

  return {
    get el() {
      return cur ? cur.svg : null;
    },
    play() {
      if (reduced || !cur || !cur.main) return;
      if (!wantPlay) {
        // tiếp tục từ vị trí hiện tại của timeline chính
        cur.loop.time(cur.main.time());
        gsap.set(cur.content, { opacity: 1 });
      }
      wantPlay = true;
      sync();
    },
    pause() {
      wantPlay = false;
      sync();
    },
    /** t ∈ [0,1] → ba giai đoạn bằng nhau (dùng cho ScrollTrigger scrub). */
    setProgress(t) {
      if (reduced || !cur || !cur.main) return;
      wantPlay = false;
      cur.loop.pause();
      gsap.set(cur.content, { opacity: 1 });
      cur.main.progress(Math.min(1, Math.max(0, Number(t) || 0)));
    },
    getStage: () => Math.max(0, stage),
    refresh: relayout,
    destroy() {
      if (cur) cur.kill();
      cur = null;
      if (ro) ro.disconnect();
      if (io) io.disconnect();
    },
  };
}
