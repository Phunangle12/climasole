/* =========================================================
   CLIMASOLE — "Một thành phố – Hai mùa – Hai nhu cầu."
   Cảnh minh họa chia đôi mùa khô / mùa mưa, điều khiển bằng cuộn.

   mountSeasons(container, { reducedMotion }) →
     { setProgress(t), setActive(bool), destroy() }

   - Section chứa được ghim (ScrollTrigger) và gọi setProgress(t ∈ [0,1]) mỗi lần cuộn.
     t thô được làm mượt (damping) trên gsap.ticker.
   - t = 0 → đường chia ở 82% (mùa khô chiếm ưu thế), 0.5 → 50/50, 1 → 18% (mùa mưa).
   - Mỗi nửa là một cảnh hoàn chỉnh; biến CSS --split điều khiển clip-path của hai nửa.
   - Tay nắm kéo được (pointer events) / phím mũi tên (role="slider"); thả tay ~2 s
     thì đường chia tự trôi về vị trí theo cuộn.
   - Màn hình ≤ 760px: chia TRÊN (khô) / DƯỚI (mưa), đường chia ngang chỉ theo cuộn.
   - setActive(false) dừng toàn bộ công việc mỗi khung hình (mưa canvas, gợn nước…).
   - Chuyển động SVG chỉ dùng transform / opacity. Ngẫu nhiên tất định (mulberry32).
   ========================================================= */
import { clamp, lerp, damp, smoothstep, mulberry32 } from '../utils.js';

const SPLIT_START = 82; // % tại t = 0
const SPLIT_END = 18; // % tại t = 1
const SPLIT_MIN = 3;
const SPLIT_MAX = 97;
const FOLLOW = 6; // damping giá trị cuộn
const DRAG_FOLLOW = 22; // damping khi kéo tay nắm
const KEY_FOLLOW = 11; // damping khi bấm phím
const HOLD = 2; // giây giữ vị trí thủ công sau khi thả
const RETURN_DUR = 1.5; // giây trôi về vị trí theo cuộn
const STACK_BP = 760; // px — bố cục trên/dưới
const SHOE_VB = { x: 0, y: 14, w: 640, h: 266 }; // khung nhìn của chiếc giày
const SOLE_Y = 262; // đáy đế (đơn vị thiết kế)
const BODY_TOP = 62; // đỉnh lưỡi gà (đơn vị thiết kế)

const f1 = (n) => Math.round(n * 10) / 10;
const f2 = (n) => Math.round(n * 100) / 100;
const fract = (x) => x - Math.floor(x);
/** t → vị trí đường chia (%), hơi chậm ở hai đầu để có "điểm dừng". */
const easeT = (t) => lerp(t, t * t * (3 - 2 * t), 0.55);
const splitOf = (t) => lerp(SPLIT_START, SPLIT_END, easeT(t));
let uid = 0;

/* ---------- Nội dung (giữ nguyên văn) ---------- */
const COPY = {
  dry: {
    label: 'Mùa khô',
    text: 'Thời tiết nóng khiến người mang giày trong thời gian dài dễ cảm thấy bí bách, đổ mồ hôi và khó chịu.',
    need: 'sự thông thoáng',
  },
  rain: {
    label: 'Mùa mưa',
    text: 'Độ ẩm cao và nước mưa có thể khiến giày bị ẩm, lâu khô và khó vệ sinh.',
    need: 'quản lý độ ẩm và làm khô',
  },
  note: 'Đà Nẵng có sự khác biệt rõ rệt giữa mùa khô và mùa mưa.',
};

/* ---------- Biểu tượng nét (24×24) ---------- */
const ICON = {
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.35 5.35l1.55 1.55M17.1 17.1l1.55 1.55M5.35 18.65l1.55-1.55M17.1 6.9l1.55-1.55"/>',
  umbrella: '<path d="M3 12.2a9 9 0 0 1 18 0z"/><path d="M12 12.2v6.3a2.1 2.1 0 0 1-4.2 0"/><path d="M12 3.2V2.2"/>',
  wind: '<path d="M3 8.5h10.2a2.8 2.8 0 1 0-2.8-2.8"/><path d="M3 12.5h15.2a2.8 2.8 0 1 1-2.8 2.8"/><path d="M3 16.5h6.5"/>',
  drop: '<path d="M12 3.4c3.3 4.1 5.6 7.1 5.6 10.1a5.6 5.6 0 0 1-11.2 0c0-3 2.3-6 5.6-10.1z"/><path d="M9.4 14.2a2.7 2.7 0 0 0 2.4 2.6"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  chevL: '<path d="M9 2 4 7l5 5"/>',
  chevR: '<path d="M5 2l5 5-5 5"/>',
};
const ico = (name, cls = 'seasons-scene__ico') =>
  `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON[name]}</svg>`;

/* ---------- Hình chiếc giày (nhìn ngang, mũi bên phải) — đơn vị thiết kế 640×300 ---------- */
const SHOE = {
  sole: 'M52 220L602 216C614 220 616 236 608 246C600 256 586 260 568 260L86 262C64 262 50 254 48 240C47 230 48 224 52 220Z',
  upper:
    'M58 222C50 196 48 160 58 130C62 116 70 106 84 102L96 100C120 104 156 112 196 110C214 109 224 96 232 80C238 68 252 62 264 68C272 72 274 82 270 90C300 108 350 132 410 150C470 166 540 172 578 184C604 192 612 208 600 218Z',
  heel: 'M57 222C49 192 50 156 64 126C92 142 112 180 122 222Z',
  tab: 'M84 102C76 94 78 80 90 76L100 78C106 86 104 96 96 100Z',
  tongue: 'M232 80C238 68 252 62 264 68C272 72 274 82 270 90C262 97 246 99 236 96C232 92 230 86 232 80Z',
  eyestay: 'M270 90C300 108 350 132 410 150C446 160 478 166 504 170C482 178 452 178 420 172C352 156 292 130 236 97C248 99 262 96 270 90Z',
  toe: 'M600 218C612 208 604 192 578 184C552 176 526 176 508 182C524 194 534 206 536 219Z',
  collar: 'M100 109C126 114 162 121 202 118C216 117 224 108 229 99',
  win: 'M150 220L150 178C150 161 161 151 178 151C262 155 336 164 398 173C432 178 452 194 456 212L457 220Z',
  insole:
    'M70 207C70 199 92 195 132 195C204 195 262 199 330 198C420 197 518 193 574 198C594 200 600 208 592 212L84 214C75 214 70 211 70 207Z',
  stitch: 'M88 207C112 201 200 202 330 203C430 203 520 200 580 205',
  seam: 'M150 194C250 186 360 190 457 200',
  tide:
    'M30 230L30 205C70 199 108 210 150 203C200 195 240 208 290 202C340 196 380 208 430 201C480 194 530 206 570 199C600 194 622 203 640 206L640 232Z',
  damp: 'M190 205C204 197 242 196 268 199C302 197 340 199 358 205C346 212 302 214 258 213C222 214 196 212 190 205Z',
  dampCore: 'M226 206C238 201 262 201 280 203C300 202 318 204 326 207C312 211 282 211 258 211C240 211 230 209 226 206Z',
};
const EYELETS = [
  [282, 106],
  [311, 121],
  [341, 135],
  [371, 147],
  [401, 158],
];
// teardrop hướng lên, tâm ở gốc tọa độ
const TEAR = 'M0 -7.5C3 -3.6 4.6 -1 4.6 1.8A4.6 4.6 0 0 1 -4.6 1.8C-4.6 -1 -3 -3.6 0 -7.5Z';
const SQUIG_S = 'M0 0c-3.2 -5 3.2 -10 0 -15s3.2 -10 0 -15';
const SQUIG_L = 'M0 0c-5 -7 5 -14 0 -21s5 -14 0 -21';
const SWEAT = [
  [204, 182, 1.0],
  [250, 171, 0.78],
  [298, 181, 1.12],
  [346, 188, 0.82],
  [392, 194, 0.66],
];
const WET_BEADS = [
  [104, 152, 5.2],
  [88, 186, 4],
  [124, 200, 3.4],
  [176, 132, 3.6],
  [214, 128, 4.6],
  [444, 168, 3.6],
  [486, 192, 5.2],
  [528, 188, 4.2],
  [566, 202, 3.6],
  [506, 208, 3],
  [586, 206, 2.8],
];
const INNER_BEADS = [
  [186, 168, 2.6],
  [228, 164, 2.2],
  [318, 172, 2.8],
  [372, 180, 2.2],
  [418, 190, 2.4],
];
const DRIPS = [
  [596, 250, 0.0],
  [334, 262, 0.37],
  [76, 258, 0.71],
];

function shoeMarkup(id, C, wet) {
  const k = `${id}${wet ? 'w' : 'd'}`;
  const upperFill = wet ? '#E5E8E1' : C.cream;
  const panel = wet ? '#DCE0D6' : C.cream2;
  const interior = wet ? '#B9C6C0' : '#DCCEAE';
  const S = `stroke="${C.forest}" stroke-linejoin="round" stroke-linecap="round"`;
  let s = `<defs>
    <clipPath id="${k}-sole"><path d="${SHOE.sole}"/></clipPath>
    <clipPath id="${k}-upper"><path d="${SHOE.upper}"/></clipPath>
    <clipPath id="${k}-win"><path d="${SHOE.win}"/></clipPath>
  </defs>`;
  // bóng đổ / phản chiếu
  s += wet
    ? `<ellipse cx="330" cy="265" rx="300" ry="10" fill="${C.rainDeep}" opacity=".5"/>`
    : `<ellipse cx="330" cy="265" rx="292" ry="9" fill="${C.forest}" opacity=".17"/>`;
  // hơi nóng bốc lên từ cổ giày (khô)
  if (!wet) {
    s += `<g data-heat fill="none" ${S} stroke-width="2.4">`;
    [130, 160, 190].forEach((x) => {
      s += `<path d="${SQUIG_L}" transform="translate(${x} 96)" opacity="0"/>`;
    });
    s += '</g>';
  }
  // đế
  s += `<path d="${SHOE.sole}" fill="${panel}" ${S} stroke-width="2.6"/>`;
  s += `<g clip-path="url(#${k}-sole)"><rect x="0" y="249" width="640" height="30" fill="${C.forest}"/></g>`;
  s += `<path d="M70 236L590 233" fill="none" ${S} stroke-width="1.5" stroke-dasharray="5 7" opacity=".5"/>`;
  // thân giày
  s += `<path d="${SHOE.upper}" fill="${upperFill}" ${S} stroke-width="2.6"/>`;
  if (wet) s += `<g clip-path="url(#${k}-upper)"><path d="${SHOE.tide}" fill="${C.rainDeep}" opacity=".2"/></g>`;
  s += `<path d="${SHOE.heel}" fill="${C.sage}" ${S} stroke-width="2.4"/>`;
  s += `<path d="M66 140C88 156 104 186 110 214" fill="none" ${S} stroke-width="1.4" stroke-dasharray="4 5" opacity=".55"/>`;
  s += `<path d="${SHOE.tab}" fill="${C.forest}" ${S} stroke-width="2"/>`;
  s += `<path d="${SHOE.collar}" fill="none" ${S} stroke-width="1.6" opacity=".5"/>`;
  s += `<path d="${SHOE.tongue}" fill="${panel}" ${S} stroke-width="2.2"/>`;
  s += `<path d="M246 74l15 4" fill="none" ${S} stroke-width="3"/>`;
  s += `<path d="${SHOE.eyestay}" fill="${panel}" ${S} stroke-width="2.2"/>`;
  s += `<path d="${SHOE.toe}" fill="${panel}" ${S} stroke-width="2.2"/>`;
  [
    [542, 197],
    [558, 194],
    [574, 195],
    [588, 200],
  ].forEach(([x, y]) => {
    s += `<circle cx="${x}" cy="${y}" r="1.9" fill="${C.forest}" opacity=".5"/>`;
  });
  // dây giày + lỗ xỏ
  EYELETS.forEach(([x, y]) => {
    s += `<path d="M${x} ${y}L${x - 17} ${y - 13}" fill="none" ${S} stroke-width="3.2"/>`;
  });
  EYELETS.forEach(([x, y]) => {
    s += `<circle cx="${x}" cy="${y}" r="3.8" fill="${C.cream}" ${S} stroke-width="1.7"/>`;
  });
  s += `<g fill="none" ${S} stroke-width="2.4">
    <path d="M266 90c-14 -12 -30 -6 -24 4c4 7 16 4 24 -4z"/>
    <path d="M266 90c4 -18 22 -20 24 -8c0 9 -14 10 -24 8z"/>
    <path d="M266 90c-4 16 -12 26 -22 33"/>
    <path d="M266 90c4 14 10 24 18 30"/>
  </g>`;
  // ô cắt lớp: nhìn vào bên trong thấy miếng lót
  s += `<g clip-path="url(#${k}-win)">
    <rect x="140" y="140" width="330" height="90" fill="${interior}"/>
    <path d="${SHOE.seam}" fill="none" ${S} stroke-width="1.3" stroke-dasharray="4 5" opacity=".3"/>
    <path d="${SHOE.insole}" fill="${C.cream}" ${S} stroke-width="1.6"/>
    <path d="${SHOE.stitch}" fill="none" ${S} stroke-width="1.2" stroke-dasharray="5 5" opacity=".45"/>
    <rect x="60" y="213.6" width="560" height="3.8" fill="${C.cream2}"/>
    <rect x="60" y="217.4" width="560" height="5" fill="#9FA49C"/>
    <path d="M60 217.4H620" stroke="${C.forest}" stroke-width=".8" opacity=".45"/>`;
  if (!wet) {
    s += `<g data-squig fill="none" ${S} stroke-width="1.7">`;
    [226, 322, 412].forEach((x) => {
      s += `<path d="${SQUIG_S}" transform="translate(${x} 194)" opacity="0"/>`;
    });
    s += '</g><g data-sweat>';
    SWEAT.forEach(([x, y, sc]) => {
      s += `<g transform="translate(${x} ${y}) scale(${sc})"><path d="${TEAR}" fill="#CFE6EE" ${S} stroke-width="1.4"/><circle cx="-1.5" cy="0.6" r="1.1" fill="#fff" opacity=".85"/></g>`;
    });
    s += '</g>';
  } else {
    s += `<path d="${SHOE.damp}" fill="${C.rainDeep}" opacity=".5"/>`;
    s += `<path d="${SHOE.dampCore}" fill="${C.forest}" opacity=".28"/>`;
    s += `<path d="${SHOE.damp}" fill="none" stroke="${C.rainDeep}" stroke-width="1.4" opacity=".8" stroke-dasharray="3 3"/>`;
    INNER_BEADS.forEach(([x, y, r]) => {
      s += `<circle cx="${x}" cy="${y}" r="${r}" fill="${C.rain}" stroke="${C.forest}" stroke-width="1" opacity=".9"/>`;
    });
  }
  s += `<path d="${SHOE.win}" fill="none" stroke="${panel}" stroke-width="10"/>
  </g>
  <path d="${SHOE.win}" fill="none" ${S} stroke-width="2.4"/>`;
  if (wet) {
    WET_BEADS.forEach(([x, y, r]) => {
      s += `<g transform="translate(${x} ${y})"><circle r="${r}" fill="${C.rain}" ${S} stroke-width="1.3"/><circle cx="${f2(-r * 0.34)}" cy="${f2(-r * 0.34)}" r="${f2(r * 0.34)}" fill="#fff" opacity=".85"/></g>`;
    });
    s += '<g data-drips>';
    DRIPS.forEach(([x, y]) => {
      s += `<g transform="translate(${x} ${y})" opacity="0"><path d="${TEAR}" transform="scale(.9)" fill="${C.rain}" ${S} stroke-width="1.3"/></g>`;
    });
    s += '</g>';
  }
  return s;
}

/* ---------- Mặt trời: đĩa + vòng tia ngắn (viewBox ±120, bán kính đĩa 60) ---------- */
function sunMarkup(C) {
  let ticks = '';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ticks += `M${f2(Math.cos(a) * 73)} ${f2(Math.sin(a) * 73)}L${f2(Math.cos(a) * 90)} ${f2(Math.sin(a) * 90)}`;
  }
  return `<svg viewBox="-120 -120 240 240" aria-hidden="true" focusable="false">
    <circle r="88" fill="${C.sunSoft}" opacity=".38"/>
    <path d="${ticks}" fill="none" stroke="${C.forest}" stroke-width="2.6" stroke-linecap="round" opacity=".5"/>
    <circle r="60" fill="${C.sunSoft}"/>
    <circle cx="4" cy="3" r="60" fill="none" stroke="${C.forest}" stroke-width="2.2"/>
    <circle r="45" fill="none" stroke="${C.forest}" stroke-width="2" stroke-dasharray="0.1 7.5" stroke-linecap="round" opacity=".45"/>
  </svg>`;
}

function raysMarkup(count = 28) {
  let s = '<svg class="seasons-scene__rays" viewBox="-100 -100 200 200" aria-hidden="true" focusable="false">';
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const w = 0.052;
    const r1 = 22;
    const r2 = 100;
    s += `<polygon points="${f2(Math.cos(a) * r1)},${f2(Math.sin(a) * r1)} ${f2(Math.cos(a - w) * r2)},${f2(Math.sin(a - w) * r2)} ${f2(Math.cos(a + w) * r2)},${f2(Math.sin(a + w) * r2)}"/>`;
  }
  return `${s}</svg>`;
}

/* ---------- Đám mây (viewBox 460×200) ---------- */
const CLOUD =
  'M58 140C30 140 16 120 22 100C26 84 42 76 58 78C58 52 82 34 108 40C122 18 156 10 182 26C198 14 228 18 240 42C268 38 294 58 290 86C308 92 312 118 296 132C290 138 280 140 270 140Z';
function cloudMarkup(C) {
  return `<svg viewBox="0 0 460 200" aria-hidden="true" focusable="false">
    <g transform="translate(196 0) scale(.7)"><path d="${CLOUD}" fill="${C.cream}" opacity=".42"/></g>
    <g transform="translate(0 34)">
      <path d="${CLOUD}" transform="translate(9 11)" fill="${C.rainDeep}" opacity=".55"/>
      <path d="${CLOUD}" fill="${C.cream}" stroke="${C.forest}" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M72 122C92 130 120 130 140 121M168 114C190 125 222 125 244 112M118 64C126 56 138 52 150 54" fill="none" stroke="${C.forest}" stroke-width="1.8" stroke-linecap="round" opacity=".38"/>
    </g>
  </svg>`;
}

/* =========================================================
   mountSeasons
   ========================================================= */
export function mountSeasons(container, options = {}) {
  const { reducedMotion = false } = options;
  const { gsap } = window;
  if (!gsap) throw new Error('[seasons] Cần nạp GSAP trước (window.gsap).');
  if (!container) throw new Error('[seasons] Thiếu phần tử container.');

  const id = `ss${++uid}`;
  const css = getComputedStyle(container);
  const tok = (name, fb) => (css.getPropertyValue(name) || '').trim() || fb;
  const C = {
    forest: tok('--c-forest', '#174C43'),
    cream: tok('--c-cream', '#F5F1E6'),
    cream2: tok('--c-cream-2', '#ECE5D4'),
    sun: tok('--c-sun', '#EBC64B'),
    sunSoft: tok('--c-sun-soft', '#F3DC8A'),
    rain: tok('--c-rain', '#76B6C9'),
    rainDeep: tok('--c-rain-deep', '#3F8AA1'),
    beige: tok('--c-beige', '#B89A76'),
    sage: tok('--c-sage', '#DDE9E1'),
    ink: tok('--c-ink', '#26332D'),
  };
  const coarse = window.matchMedia ? window.matchMedia('(pointer: coarse)').matches : false;

  /* ---------- DOM ---------- */
  const root = document.createElement('div');
  root.className = `seasons-scene${reducedMotion ? ' is-reduced' : ''}`;
  const titleId = `${id}-title`;
  root.innerHTML = `
    <h2 class="seasons-scene__title" id="${titleId}">
      <span class="seasons-scene__title-line">Một thành phố –</span>
      <span class="seasons-scene__title-line"><em>Hai mùa<svg class="seasons-scene__scribble" viewBox="0 0 200 20" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M3 13C48 5 118 3 197 9"/></svg></em> – Hai nhu cầu.</span>
    </h2>
    <div class="seasons-scene__half seasons-scene__half--dry">
      ${raysMarkup()}
      <div class="seasons-scene__sun" aria-hidden="true">${sunMarkup(C)}</div>
      <svg class="seasons-scene__layer" data-ground aria-hidden="true" focusable="false"></svg>
      <svg class="seasons-scene__layer" data-fx aria-hidden="true" focusable="false"></svg>
      <svg class="seasons-scene__shoe" viewBox="${SHOE_VB.x} ${SHOE_VB.y} ${SHOE_VB.w} ${SHOE_VB.h}" aria-hidden="true" focusable="false">${shoeMarkup(id, C, false)}</svg>
      <div class="seasons-scene__copy seasons-scene__copy--dry">
        <h3 class="seasons-scene__label">${COPY.dry.label}</h3>
        <p class="seasons-scene__text">${COPY.dry.text}</p>
        <p class="seasons-scene__tag">${ico('wind')}<span><b>Cần:</b> ${COPY.dry.need}</span></p>
      </div>
    </div>
    <div class="seasons-scene__half seasons-scene__half--rain">
      <svg class="seasons-scene__layer" data-ground aria-hidden="true" focusable="false"></svg>
      <svg class="seasons-scene__layer" data-fx aria-hidden="true" focusable="false"></svg>
      <svg class="seasons-scene__shoe" viewBox="${SHOE_VB.x} ${SHOE_VB.y} ${SHOE_VB.w} ${SHOE_VB.h}" aria-hidden="true" focusable="false">${shoeMarkup(id, C, true)}</svg>
      <canvas class="seasons-scene__rain" aria-hidden="true"></canvas>
      <div class="seasons-scene__cloud" aria-hidden="true">${cloudMarkup(C)}</div>
      <div class="seasons-scene__copy seasons-scene__copy--rain">
        <h3 class="seasons-scene__label">${COPY.rain.label}</h3>
        <p class="seasons-scene__text">${COPY.rain.text}</p>
        <p class="seasons-scene__tag">${ico('drop')}<span><b>Cần:</b> ${COPY.rain.need}</span></p>
      </div>
    </div>
    <div class="seasons-scene__divider" aria-hidden="true"></div>
    <div class="seasons-scene__handle" role="slider" tabindex="0" aria-label="So sánh mùa khô và mùa mưa"
      aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" aria-orientation="horizontal">
      <span class="seasons-scene__knob">${ico('sun')}<i></i>${ico('umbrella')}</span>
      <svg class="seasons-scene__chev seasons-scene__chev--a" viewBox="0 0 14 14" aria-hidden="true" focusable="false">${ICON.chevL}</svg>
      <svg class="seasons-scene__chev seasons-scene__chev--b" viewBox="0 0 14 14" aria-hidden="true" focusable="false">${ICON.chevR}</svg>
    </div>
    <p class="seasons-scene__note">${ico('pin')}<span>${COPY.note}</span></p>`;
  container.appendChild(root);

  const q = (sel, ctx = root) => ctx.querySelector(sel);
  const halfDry = q('.seasons-scene__half--dry');
  const halfRain = q('.seasons-scene__half--rain');
  const title = q('.seasons-scene__title');
  const note = q('.seasons-scene__note');
  const divider = q('.seasons-scene__divider');
  const handle = q('.seasons-scene__handle');
  const raysEl = q('.seasons-scene__rays', halfDry);
  const sunEl = q('.seasons-scene__sun', halfDry);
  const cloudEl = q('.seasons-scene__cloud', halfRain);
  const groundDry = q('[data-ground]', halfDry);
  const groundRain = q('[data-ground]', halfRain);
  const fxDry = q('[data-fx]', halfDry);
  const fxRain = q('[data-fx]', halfRain);
  const shoeDry = q('.seasons-scene__shoe', halfDry);
  const shoeWet = q('.seasons-scene__shoe', halfRain);
  const copyDry = q('.seasons-scene__copy--dry');
  const copyRain = q('.seasons-scene__copy--rain');
  const canvas = q('.seasons-scene__rain');
  const ctx = canvas.getContext('2d');
  const heatEls = [...shoeDry.querySelectorAll('[data-heat] path')];
  const squigEls = [...shoeDry.querySelectorAll('[data-squig] path')];
  const sweatEls = [...shoeDry.querySelectorAll('[data-sweat] > g')];
  const dripEls = [...shoeWet.querySelectorAll('[data-drips] > g')];

  /* ---------- Trạng thái ---------- */
  let W = 1;
  let H = 1;
  let stacked = false;
  let dpr = 1;
  let target = 0;
  let cur = 0;
  let hasTarget = false;
  let split = reducedMotion ? 50 : SPLIT_START; // vị trí hiển thị (%)
  let manual = split; // vị trí thủ công (kéo / phím)
  let manualShown = split;
  let override = 0; // 0 = theo cuộn, 1 = thủ công
  let dragging = false;
  let keyHold = false;
  let pointerId = null;
  let grabOffset = 0;
  let holdUntil = 0;
  let tAtRelease = 0;
  let returnT = -1; // < 0: chưa trôi về
  let time = 0;
  let raysAngle = 0;
  let active = false;
  let visible = true;
  let ticking = false;
  let destroyed = false;

  // Bố cục (px) — tính trong layout()
  const L = {
    horizon: 0,
    soleY: 0,
    shoeX: 0,
    shoeY: 0,
    shoeW: 0,
    shoeH: 0,
    sunX: 0,
    sunY: 0,
    sunR: 0,
    sunDrop: 0,
    cloudX: 0,
    cloudY: 0,
    cloudW: 0,
    cloudTravel: 0,
    handleX: 0,
    handleY: 0,
    dryEdge: 0.33,
    rainEdge: 0.67,
  };
  let shimmer = []; // { el, x, y, rise, sp, off }
  let ripples = []; // { el, x, y, sp, off }
  let drops = [];
  const rand = mulberry32(17);

  /* ---------- Dựng lớp nền (tĩnh) theo kích thước thật ---------- */
  function crack(x0, y0, sc, r) {
    let d = `M${f1(x0)} ${f1(y0)}`;
    let x = x0;
    let y = y0;
    let a = (r() - 0.5) * Math.PI * 0.9 + (r() < 0.5 ? 0 : Math.PI);
    let branch = '';
    const segs = 4 + Math.floor(r() * 3);
    for (let i = 0; i < segs; i++) {
      a += (r() - 0.5) * 1.1;
      const len = (9 + r() * 16) * sc;
      x += Math.cos(a) * len;
      y += Math.sin(a) * len * 0.42;
      d += `L${f1(x)} ${f1(y)}`;
      if (i === 1 || (i === 3 && r() < 0.6)) {
        let bx = x;
        let by = y;
        let ba = a + (r() < 0.5 ? 1 : -1) * (0.7 + r() * 0.6);
        branch += `M${f1(bx)} ${f1(by)}`;
        for (let j = 0; j < 2; j++) {
          ba += (r() - 0.5) * 0.8;
          const bl = (6 + r() * 10) * sc;
          bx += Math.cos(ba) * bl;
          by += Math.sin(ba) * bl * 0.42;
          branch += `L${f1(bx)} ${f1(by)}`;
        }
      }
    }
    return d + branch;
  }

  function buildGround() {
    const { horizon: hz, soleY } = L;
    const vb = `0 0 ${f1(W)} ${f1(H)}`;
    const bandH = Math.max(0, H - hz);
    const r = mulberry32(101);
    const shoeL = L.shoeX + L.shoeW * 0.04;
    const shoeR = L.shoeX + L.shoeW * 0.98;

    // --- mùa khô: nền đất ấm, vết nứt, lớp hơi nóng ---
    let d = `<rect x="0" y="${f1(hz)}" width="${f1(W)}" height="${f1(bandH)}" fill="${C.beige}" fill-opacity=".27"/>`;
    for (let i = 0; i < 3; i++) {
      const y = hz - 8 - i * 9;
      d += `<line x1="-20" y1="${f1(y)}" x2="${f1(W + 20)}" y2="${f1(y)}" stroke="${C.sunSoft}" stroke-width="${2.4 - i * 0.5}" stroke-linecap="round" stroke-dasharray="${f1(36 + r() * 70)} ${f1(16 + r() * 34)} ${f1(10 + r() * 20)} ${f1(20 + r() * 30)}" stroke-dashoffset="${f1(r() * 90)}" opacity="${f2(0.95 - i * 0.25)}"/>`;
    }
    d += `<line x1="0" y1="${f1(hz)}" x2="${f1(W)}" y2="${f1(hz)}" stroke="${C.forest}" stroke-opacity=".4" stroke-width="1.5"/>`;
    let cracks = '';
    const nCracks = Math.round(clamp(W / 120, 4, 14) * clamp(bandH / 160, 0.6, 1.6));
    for (let i = 0; i < nCracks; i++) {
      const x0 = ((i + 0.15 + r() * 0.7) / nCracks) * W;
      const y0 = hz + 12 + r() * Math.max(10, bandH - 30);
      if (x0 > shoeL && x0 < shoeR && y0 < soleY + 14) continue; // không vẽ dưới chân giày
      const depth = clamp((y0 - hz) / Math.max(1, bandH), 0, 1);
      cracks += crack(x0, y0, 0.7 + depth * 0.9, r);
    }
    d += `<path d="${cracks}" fill="none" stroke="${C.forest}" stroke-opacity=".3" stroke-width="1.35" stroke-linejoin="round" stroke-linecap="round"/>`;
    let pebbles = '';
    for (let i = 0; i < Math.round(W / 70); i++) {
      const x = r() * W;
      const y = hz + 6 + r() * Math.max(6, bandH - 12);
      const rr = 1.2 + r() * 2.2;
      pebbles += `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(rr * 1.6)}" ry="${f1(rr * 0.8)}"/>`;
    }
    d += `<g fill="${C.forest}" opacity=".18">${pebbles}</g>`;
    groundDry.setAttribute('viewBox', vb);
    groundDry.innerHTML = d;

    // Vệt hơi nóng (động)
    let fx = `<g fill="none" stroke="${C.sunSoft}" stroke-width="2.6" stroke-linecap="round">`;
    const nShim = stacked ? 5 : 8;
    const shimData = [];
    for (let i = 0; i < nShim; i++) {
      const x = ((i + 0.2 + r() * 0.6) / nShim) * W;
      const y = hz - 6 - r() * Math.min(H * 0.12, 90);
      shimData.push({ x, y, rise: 40 + r() * 50, sp: 0.16 + r() * 0.14, off: r() });
      fx += `<path d="${SQUIG_L}" opacity="0"/>`;
    }
    fx += '</g>';
    fxDry.setAttribute('viewBox', vb);
    fxDry.innerHTML = fx;
    shimmer = [...fxDry.querySelectorAll('path')].map((el, i) => ({ el, ...shimData[i] }));

    // --- mùa mưa: nền ướt, vũng nước, gợn sóng ---
    let g = `<rect x="0" y="${f1(hz)}" width="${f1(W)}" height="${f1(bandH)}" fill="${C.rainDeep}" fill-opacity=".26"/>`;
    g += `<line x1="0" y1="${f1(hz)}" x2="${f1(W)}" y2="${f1(hz)}" stroke="${C.forest}" stroke-opacity=".38" stroke-width="1.5"/>`;
    const bottomLimit = stacked ? Math.max(soleY + 26, copyRain.offsetTop - 8) : H - 24;
    const puddles = [];
    const addPuddle = (cx, cy, rx, ry) => {
      if (cy - ry < hz + 2 || cy + ry > bottomLimit) return;
      puddles.push({ cx, cy, rx, ry });
    };
    const sw = L.shoeW;
    addPuddle(W / 2 + sw * 0.4, soleY + clamp((bottomLimit - soleY) * 0.32, 8, 46), sw * 0.32, sw * 0.042);
    addPuddle(W / 2 - sw * 0.5, soleY + clamp((bottomLimit - soleY) * 0.55, 14, 70), sw * 0.2, sw * 0.03);
    if (!stacked) {
      addPuddle(W * 0.9, hz + bandH * 0.42, Math.min(W * 0.075, 120), Math.min(W * 0.075, 120) * 0.15);
      addPuddle(W * 0.09, hz + bandH * 0.62, Math.min(W * 0.06, 96), Math.min(W * 0.06, 96) * 0.15);
    }
    puddles.forEach((p) => {
      g += `<ellipse cx="${f1(p.cx)}" cy="${f1(p.cy)}" rx="${f1(p.rx)}" ry="${f1(p.ry)}" fill="${C.rainDeep}" fill-opacity=".55"/>`;
      g += `<path d="M${f1(p.cx - p.rx * 0.7)} ${f1(p.cy - p.ry * 0.25)}Q${f1(p.cx - p.rx * 0.2)} ${f1(p.cy - p.ry * 0.9)} ${f1(p.cx + p.rx * 0.35)} ${f1(p.cy - p.ry * 0.62)}" fill="none" stroke="${C.cream}" stroke-opacity=".6" stroke-width="1.6" stroke-linecap="round"/>`;
      g += `<path d="M${f1(p.cx + p.rx * 0.1)} ${f1(p.cy + p.ry * 0.25)}h${f1(p.rx * 0.32)}M${f1(p.cx - p.rx * 0.4)} ${f1(p.cy + p.ry * 0.4)}h${f1(p.rx * 0.18)}" stroke="${C.cream}" stroke-opacity=".35" stroke-width="1.4" stroke-linecap="round"/>`;
    });
    // giọt mưa rải rác trên mặt đất (tĩnh)
    let dots = '';
    for (let i = 0; i < Math.round(W / 46); i++) {
      const x = r() * W;
      const y = hz + 5 + r() * Math.max(6, Math.min(bottomLimit, H) - hz - 10);
      dots += `<path d="M${f1(x - 3)} ${f1(y)}h6"/>`;
    }
    g += `<g stroke="${C.cream}" stroke-opacity=".45" stroke-width="1.4" stroke-linecap="round">${dots}</g>`;
    groundRain.setAttribute('viewBox', vb);
    groundRain.innerHTML = g;

    // Gợn sóng (động): mỗi vũng vài vòng elip; vài vòng lẻ trên mặt đất
    let rf = `<g fill="none" stroke="${C.cream}" stroke-width="1.5">`;
    const ripData = [];
    puddles.forEach((p) => {
      const n = p.rx > 60 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const R = Math.min(p.rx * (0.42 + r() * 0.2), 70);
        ripData.push({
          x: p.cx + (r() - 0.5) * p.rx * 0.9,
          y: p.cy + (r() - 0.5) * p.ry * 0.5,
          R,
          sp: 0.38 + r() * 0.22,
          off: r(),
        });
      }
    });
    const nFree = stacked ? 1 : 4;
    for (let i = 0; i < nFree; i++) {
      const x = r() * W;
      const y = hz + 10 + r() * Math.max(10, Math.min(bottomLimit, H) - hz - 20);
      if (x > shoeL && x < shoeR && y < soleY + 10) continue;
      ripData.push({ x, y, R: 10 + r() * 10, sp: 0.5 + r() * 0.3, off: r() });
    }
    ripData.forEach((d0) => {
      rf += `<ellipse rx="${f1(d0.R)}" ry="${f1(d0.R * 0.28)}" vector-effect="non-scaling-stroke" opacity="0"/>`;
    });
    rf += '</g>';
    fxRain.setAttribute('viewBox', vb);
    fxRain.innerHTML = rf;
    ripples = [...fxRain.querySelectorAll('ellipse')].map((el, i) => ({ el, ...ripData[i] }));
  }

  /* ---------- Mưa canvas ---------- */
  function resizeCanvas() {
    dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2);
    canvas.width = Math.max(1, Math.round(W * dpr));
    canvas.height = Math.max(1, Math.round(H * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(clamp((W * H) / 6200, 48, 260));
    const r = mulberry32(29);
    drops = Array.from({ length: n }, () => ({
      x: r() * W * 1.3,
      y: r() * H,
      len: 13 + r() * 22,
      speed: 640 + r() * 520,
    }));
  }
  const RAIN_ALPHA = [0.26, 0.42, 0.62];
  function drawRain(dt, intensity) {
    const span = W * 1.3;
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      d.y += d.speed * dt;
      d.x -= d.speed * dt * 0.26;
      if (d.y > H + d.len) {
        d.y = -d.len - rand() * 40;
        d.x = rand() * span;
      }
      if (d.x < -40) d.x += span;
    }
    ctx.clearRect(0, 0, W, H);
    const n = Math.round(drops.length * intensity);
    const sx = stacked ? -1e9 : (split / 100) * W - 12;
    const sy = stacked ? (split / 100) * H - 40 : -1e9;
    ctx.strokeStyle = C.cream;
    ctx.lineWidth = 1.25;
    ctx.lineCap = 'round';
    for (let b = 0; b < 3; b++) {
      ctx.globalAlpha = RAIN_ALPHA[b];
      ctx.beginPath();
      for (let i = b; i < n; i += 3) {
        const d = drops[i];
        const x2 = d.x + d.len * 0.26;
        if (x2 < sx || d.y < sy) continue; // phần bị che bởi nửa mùa khô
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(x2, d.y - d.len);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- Bố cục ---------- */
  function layout() {
    const rect = root.getBoundingClientRect();
    W = Math.max(1, rect.width);
    H = Math.max(1, rect.height);
    stacked = W <= STACK_BP;
    root.classList.toggle('is-stacked', stacked);
    handle.setAttribute('aria-orientation', stacked ? 'vertical' : 'horizontal');

    root.style.setProperty('--ss-title-b', `${f1(title.offsetTop + title.offsetHeight)}px`);
    root.style.setProperty('--ss-note-h', `${f1(note.offsetHeight)}px`);

    const aspect = SHOE_VB.w / SHOE_VB.h;
    const unit = (y) => (y - SHOE_VB.y) / SHOE_VB.h; // tỉ lệ dọc trong khung giày
    if (stacked) {
      const top = copyDry.offsetTop + copyDry.offsetHeight + 6;
      const bottom = copyRain.offsetTop - 4;
      const avail = Math.max(70, bottom - top);
      L.shoeW = Math.min(W * 0.86, 400, avail * 0.98 * aspect);
      L.shoeH = L.shoeW / aspect;
      const bodyH = L.shoeH * (unit(SOLE_Y) - unit(BODY_TOP));
      // tâm thân giày ở giữa màn hình (để đường chia 50% cắt qua giày), nhưng không chạm chữ
      let bodyC = H * 0.5;
      bodyC = clamp(bodyC, top + bodyH * 0.5 + L.shoeH * 0.12, Math.max(top + bodyH * 0.5, bottom - bodyH * 0.5 - L.shoeH * 0.06));
      L.shoeY = bodyC - L.shoeH * (unit(BODY_TOP) + unit(SOLE_Y)) * 0.5;
      L.soleY = L.shoeY + L.shoeH * unit(SOLE_Y);
      L.horizon = L.soleY - L.shoeH * 0.13;
    } else {
      L.horizon = H * 0.77;
      L.shoeW = Math.min(W * 0.4, H * 0.36 * aspect, 720);
      L.shoeH = L.shoeW / aspect;
      L.soleY = L.horizon + Math.min(H * 0.05, L.shoeH * 0.2);
      L.shoeY = L.soleY - L.shoeH * unit(SOLE_Y);
    }
    L.shoeX = (W - L.shoeW) / 2;
    [shoeDry, shoeWet].forEach((svg) => {
      svg.style.width = `${f1(L.shoeW)}px`;
      svg.style.height = `${f1(L.shoeH)}px`;
      svg.style.transform = `translate3d(${f1(L.shoeX)}px, ${f1(L.shoeY)}px, 0)`;
    });

    // Mặt trời & mây
    const m = Math.min(W, H);
    if (stacked) {
      L.sunR = clamp(m * 0.13, 34, 58);
      L.sunX = W - L.sunR * 0.55;
      L.sunY = copyDry.offsetTop + copyDry.offsetHeight - L.sunR * 0.2;
      L.sunDrop = H * 0.08;
      L.cloudW = clamp(W * 0.58, 180, 300);
      L.cloudX = W * 0.66 - L.cloudW * 0.5;
      L.cloudY = Math.max(title.offsetTop + title.offsetHeight + 10, H * 0.2);
    } else {
      L.sunR = clamp(m * 0.095, 40, 110);
      L.sunX = Math.max(W * 0.1, L.sunR * 1.1);
      L.sunY = Math.max(H * 0.155, L.sunR * 1.05);
      L.sunDrop = H * 0.12;
      L.cloudW = clamp(W * 0.25, 190, 420);
      L.cloudX = W * 0.85 - L.cloudW * 0.5;
      L.cloudY = H * 0.1;
    }
    const sunBox = L.sunR * 4;
    sunEl.style.width = `${f1(sunBox)}px`;
    sunEl.style.height = `${f1(sunBox)}px`;
    sunEl.style.left = `${f1(L.sunX - sunBox / 2)}px`;
    sunEl.style.top = `${f1(L.sunY - sunBox / 2)}px`;
    const raysBox = L.sunR * 7.2;
    raysEl.style.width = `${f1(raysBox)}px`;
    raysEl.style.height = `${f1(raysBox)}px`;
    raysEl.style.left = `${f1(L.sunX - raysBox / 2)}px`;
    raysEl.style.top = `${f1(L.sunY - raysBox / 2)}px`;
    const cloudH = (L.cloudW * 200) / 460;
    cloudEl.style.width = `${f1(L.cloudW)}px`;
    cloudEl.style.height = `${f1(cloudH)}px`;
    cloudEl.style.left = `${f1(L.cloudX)}px`;
    cloudEl.style.top = `${f1(L.cloudY)}px`;
    // lúc t = 0 chỉ ló ~40% đám mây ở mép phải
    L.cloudTravel = Math.max(0, W - L.cloudX - L.cloudW * 0.4);

    // Tay nắm
    L.handleX = W - 14 - 26;
    L.handleY = H * 0.5;

    // Ngưỡng hiện / ẩn chữ: mép trong của từng khối chữ (tỉ lệ 0..1)
    if (stacked) {
      L.dryEdge = (copyDry.offsetTop + copyDry.offsetHeight) / H;
      L.rainEdge = copyRain.offsetTop / H;
    } else {
      L.dryEdge = (copyDry.offsetLeft + copyDry.offsetWidth) / W;
      L.rainEdge = copyRain.offsetLeft / W;
    }

    buildGround();
    resizeCanvas();
    lastSplit = -1;
    lastCopy.dry = -1;
    lastCopy.rain = -1;
  }

  /* ---------- Vẽ mỗi khung ---------- */
  let lastSplit = -1;
  let lastAria = -1;
  const lastCopy = { dry: -1, rain: -1, s: -1 };

  function applySplit() {
    if (Math.abs(split - lastSplit) > 0.004) {
      lastSplit = split;
      root.style.setProperty('--split', `${split.toFixed(3)}%`);
      if (stacked) {
        const py = (split / 100) * H;
        divider.style.transform = `translate3d(0, ${f1(py)}px, 0)`;
        handle.style.transform = `translate3d(${f1(L.handleX)}px, ${f1(py)}px, 0)`;
      } else {
        const px = (split / 100) * W;
        divider.style.transform = `translate3d(${f1(px)}px, 0, 0)`;
        handle.style.transform = `translate3d(${f1(px)}px, ${f1(L.handleY)}px, 0)`;
      }
    }
    const v = Math.round(split);
    if (v !== lastAria) {
      lastAria = v;
      handle.setAttribute('aria-valuenow', String(v));
      handle.setAttribute(
        'aria-valuetext',
        v >= 60 ? 'Nghiêng về mùa khô' : v <= 40 ? 'Nghiêng về mùa mưa' : 'Cân bằng hai mùa'
      );
    }
  }

  function renderCopy(s) {
    const vDry = smoothstep(L.dryEdge - 0.16, L.dryEdge + 0.012, s);
    const vRain = 1 - smoothstep(L.rainEdge - 0.012, L.rainEdge + 0.16, s);
    const sShift = (s - 0.5) * (stacked ? 0 : 26);
    if (Math.abs(vDry - lastCopy.dry) > 0.001 || Math.abs(s - lastCopy.s) > 0.0005) {
      lastCopy.dry = vDry;
      const off = (1 - vDry) * (stacked ? 26 : 44);
      copyDry.style.transform = stacked
        ? `translate3d(0, ${f1(-off)}px, 0) scale(${f2(0.94 + 0.06 * vDry)})`
        : `translate3d(${f1(sShift - off)}px, 0, 0) scale(${f2(0.92 + 0.08 * vDry)})`;
      copyDry.style.opacity = f2(vDry * vDry * (3 - 2 * vDry));
    }
    if (Math.abs(vRain - lastCopy.rain) > 0.001 || Math.abs(s - lastCopy.s) > 0.0005) {
      lastCopy.rain = vRain;
      const off = (1 - vRain) * (stacked ? 26 : 44);
      copyRain.style.transform = stacked
        ? `translate3d(0, ${f1(off)}px, 0) scale(${f2(0.94 + 0.06 * vRain)})`
        : `translate3d(${f1(sShift + off)}px, 0, 0) scale(${f2(0.92 + 0.08 * vRain)})`;
      copyRain.style.opacity = f2(vRain * vRain * (3 - 2 * vRain));
    }
    lastCopy.s = s;
  }

  function renderSky(k) {
    const dy = k * L.sunDrop;
    sunEl.style.transform = `translate3d(0, ${f1(dy)}px, 0) scale(${f2(1 - 0.1 * k)}) rotate(${f1(-raysAngle * 0.6)}deg)`;
    sunEl.style.opacity = f2(1 - 0.3 * k);
    raysEl.style.transform = `translate3d(0, ${f1(dy)}px, 0) rotate(${f2(raysAngle)}deg)`;
    raysEl.style.opacity = f2(0.62 * (1 - 0.5 * k));
    const ci = reducedMotion ? 1 : smoothstep(0.02, 0.92, k);
    const bob = reducedMotion ? 0 : Math.sin(time * 0.55) * 4;
    const drift = reducedMotion ? 0 : Math.sin(time * 0.23) * 8;
    cloudEl.style.transform = `translate3d(${f1((1 - ci) * L.cloudTravel + drift)}px, ${f1(bob)}px, 0) scale(${f2(0.9 + 0.1 * ci)})`;
  }

  function renderDryFx(heat) {
    for (let i = 0; i < shimmer.length; i++) {
      const sh = shimmer[i];
      const p = fract(time * sh.sp + sh.off);
      const a = Math.pow(Math.sin(Math.PI * p), 1.5) * 0.9 * heat;
      sh.el.setAttribute('transform', `translate(${f1(sh.x)} ${f1(sh.y - p * sh.rise)})`);
      sh.el.setAttribute('opacity', f2(a));
    }
    for (let i = 0; i < heatEls.length; i++) {
      const p = fract(time * 0.42 + i * 0.33);
      heatEls[i].setAttribute('transform', `translate(${130 + i * 30} ${f1(96 - p * 34)})`);
      heatEls[i].setAttribute('opacity', f2(Math.sin(Math.PI * p) * 0.5 * heat));
    }
    for (let i = 0; i < squigEls.length; i++) {
      const p = fract(time * 0.55 + i * 0.37);
      squigEls[i].setAttribute('transform', `translate(${[226, 322, 412][i]} ${f1(196 - p * 24)})`);
      squigEls[i].setAttribute('opacity', f2(Math.sin(Math.PI * p) * 0.75 * (0.5 + 0.5 * heat)));
    }
    for (let i = 0; i < sweatEls.length; i++) {
      const [x, y, sc] = SWEAT[i];
      const b = Math.sin(time * 1.7 + i * 1.3);
      sweatEls[i].setAttribute('transform', `translate(${x} ${f1(y + b * 1.8)}) scale(${f2(sc * (1 + 0.05 * b))})`);
    }
  }

  function renderRainFx() {
    for (let i = 0; i < ripples.length; i++) {
      const rp = ripples[i];
      const p = fract(time * rp.sp + rp.off);
      rp.el.setAttribute('transform', `translate(${f1(rp.x)} ${f1(rp.y)}) scale(${f2(0.12 + 0.88 * p)})`);
      rp.el.setAttribute('opacity', f2(Math.pow(1 - p, 1.4) * 0.8));
    }
    for (let i = 0; i < dripEls.length; i++) {
      const [x, y, off] = DRIPS[i];
      const p = fract(time * 0.4 + off);
      let sc = 1;
      let dy = 0;
      let a = 1;
      if (p < 0.55) {
        sc = smoothstep(0, 0.55, p);
      } else {
        const qd = (p - 0.55) / 0.45;
        dy = qd * qd * 40;
        a = 1 - smoothstep(0.55, 1, qd);
      }
      dripEls[i].setAttribute('transform', `translate(${x} ${f1(y + 4 + dy)}) scale(${f2(Math.max(0.05, sc))})`);
      dripEls[i].setAttribute('opacity', f2(a));
    }
  }

  function frame(dt) {
    applySplit();
    const s = split / 100;
    const k = clamp((SPLIT_START - split) / (SPLIT_START - SPLIT_END), 0, 1); // 0 khô → 1 mưa
    renderSky(k);
    renderCopy(s);
    if (split > 0.3) renderDryFx(1 - 0.55 * k);
    if (split < 99.7) {
      renderRainFx();
      drawRain(dt, 0.55 + 0.45 * k);
    }
  }

  function renderStatic() {
    // Giảm chuyển động: một khung tĩnh, đầy đủ thông tin
    time = 1.35;
    raysAngle = 0;
    frame(0);
  }

  /* ---------- Vòng lặp ---------- */
  function tick(_t, deltaMs) {
    const dt = Math.min((deltaMs || 16.7) / 1000, 0.05);
    time += dt;
    raysAngle = (raysAngle + dt * 3.3) % 360;
    cur = damp(cur, target, FOLLOW, dt);
    if (Math.abs(cur - target) < 1e-5) cur = target;

    const now = performance.now() / 1000;
    // Đang giữ bằng phím mà người dùng cuộn đi xa → trả quyền cho cuộn ngay
    if (keyHold && !dragging && Math.abs(target - tAtRelease) > 0.12) {
      keyHold = false;
      holdUntil = 0;
    }
    if (dragging || keyHold) {
      override = 1;
      returnT = -1;
    } else if (override > 0) {
      if (returnT < 0 && (now >= holdUntil || Math.abs(target - tAtRelease) > 0.12)) returnT = 0;
      if (returnT >= 0) {
        returnT += dt / RETURN_DUR;
        override = 1 - smoothstep(0, 1, returnT);
        if (returnT >= 1) {
          override = 0;
          returnT = -1;
        }
      }
    }
    manualShown = damp(manualShown, manual, dragging ? DRAG_FOLLOW : KEY_FOLLOW, dt);
    split = override > 0 ? lerp(splitOf(cur), manualShown, override) : splitOf(cur);
    frame(dt);
  }

  function updateTicking() {
    const should = active && visible && !reducedMotion && !destroyed;
    if (should === ticking) return;
    ticking = should;
    if (should) {
      if (Math.abs(cur - target) > 0.08) cur = target; // không "đuổi" lại một đoạn dài
      gsap.ticker.add(tick);
    } else {
      gsap.ticker.remove(tick);
    }
  }

  /* ---------- Tương tác: kéo tay nắm ---------- */
  function beginManual() {
    // bắt đầu từ đúng vị trí đang hiển thị → không giật
    manual = split;
    manualShown = split;
    override = 1;
    returnT = -1;
  }
  function releaseManual() {
    holdUntil = performance.now() / 1000 + HOLD;
    tAtRelease = target;
  }
  function pointerToSplit(e) {
    const rect = root.getBoundingClientRect();
    const x = e.clientX - rect.left + grabOffset;
    return clamp((x / Math.max(1, rect.width)) * 100, SPLIT_MIN, SPLIT_MAX);
  }
  function onPointerDown(e) {
    if (stacked || destroyed) return; // điện thoại: đường chia chỉ theo cuộn
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    try {
      handle.setPointerCapture(e.pointerId);
    } catch {
      /* bỏ qua */
    }
    pointerId = e.pointerId;
    dragging = true;
    root.classList.add('is-dragging');
    const rect = root.getBoundingClientRect();
    grabOffset = (split / 100) * rect.width - (e.clientX - rect.left);
    beginManual();
    handle.focus({ preventScroll: true });
    if (reducedMotion) renderNow();
  }
  function onPointerMove(e) {
    if (!dragging || e.pointerId !== pointerId) return;
    manual = pointerToSplit(e);
    if (reducedMotion || !ticking) {
      manualShown = manual;
      split = manual;
      renderNow();
    }
  }
  function onPointerUp(e) {
    if (!dragging || (e && e.pointerId !== pointerId)) return;
    dragging = false;
    pointerId = null;
    root.classList.remove('is-dragging');
    try {
      handle.releasePointerCapture(e.pointerId);
    } catch {
      /* bỏ qua */
    }
    releaseManual();
  }

  /* ---------- Tương tác: bàn phím ---------- */
  function onKeyDown(e) {
    const step = e.shiftKey ? 10 : 4;
    let v = null;
    switch (e.key) {
      case 'ArrowLeft':
      case 'ArrowUp':
        v = (override > 0 ? manual : split) - step;
        break;
      case 'ArrowRight':
      case 'ArrowDown':
        v = (override > 0 ? manual : split) + step;
        break;
      case 'Home':
        v = SPLIT_MIN;
        break;
      case 'End':
        v = SPLIT_MAX;
        break;
      default:
        return;
    }
    e.preventDefault();
    if (override === 0) beginManual();
    keyHold = true;
    tAtRelease = target;
    override = 1;
    returnT = -1;
    manual = clamp(v, SPLIT_MIN, SPLIT_MAX);
    if (reducedMotion || !ticking) {
      manualShown = manual;
      split = manual;
      renderNow();
    }
  }
  function onBlur() {
    if (!keyHold) return;
    keyHold = false;
    releaseManual();
  }

  function renderNow() {
    if (!destroyed) frame(0);
  }

  handle.addEventListener('pointerdown', onPointerDown);
  handle.addEventListener('pointermove', onPointerMove);
  handle.addEventListener('pointerup', onPointerUp);
  handle.addEventListener('pointercancel', onPointerUp);
  handle.addEventListener('lostpointercapture', onPointerUp);
  handle.addEventListener('keydown', onKeyDown);
  handle.addEventListener('blur', onBlur);

  /* ---------- Khởi tạo ---------- */
  function relayoutAndRender() {
    if (destroyed) return;
    layout();
    if (reducedMotion) renderStatic();
    else frame(0);
  }

  layout();
  if (reducedMotion) renderStatic();
  else frame(0);

  let laidW = W;
  let laidH = H;
  const ro = new ResizeObserver(() => {
    const r = root.getBoundingClientRect();
    if (Math.abs(r.width - laidW) > 0.5 || Math.abs(r.height - laidH) > 0.5) {
      laidW = r.width;
      laidH = r.height;
      relayoutAndRender();
    }
  });
  ro.observe(root);

  const io = new IntersectionObserver(
    (entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      updateTicking();
    },
    { threshold: 0 }
  );
  io.observe(root);

  const onFonts = () => relayoutAndRender();
  if (document.fonts) {
    document.fonts.ready.then(onFonts);
    document.fonts.addEventListener?.('loadingdone', onFonts);
  }

  /* ---------- API ---------- */
  function setActive(on) {
    active = !!on && !destroyed;
    root.classList.toggle('is-paused', !active);
    updateTicking();
  }

  function setProgress(t) {
    if (destroyed) return;
    const v = clamp(Number(t) || 0, 0, 1);
    target = v;
    if (reducedMotion) return; // đường chia cố định 50%
    if (!hasTarget) {
      hasTarget = true;
      cur = v;
      if (override === 0) split = splitOf(cur);
      frame(0);
    } else if (!ticking && visible) {
      // đang tạm dừng nhưng vẫn trong khung nhìn → cập nhật tĩnh một lần
      cur = v;
      if (override === 0) split = splitOf(cur);
      frame(0);
    }
  }

  function destroy() {
    if (destroyed) return;
    setActive(false);
    destroyed = true;
    gsap.ticker.remove(tick);
    ro.disconnect();
    io.disconnect();
    document.fonts?.removeEventListener?.('loadingdone', onFonts);
    handle.removeEventListener('pointerdown', onPointerDown);
    handle.removeEventListener('pointermove', onPointerMove);
    handle.removeEventListener('pointerup', onPointerUp);
    handle.removeEventListener('pointercancel', onPointerUp);
    handle.removeEventListener('lostpointercapture', onPointerUp);
    handle.removeEventListener('keydown', onKeyDown);
    handle.removeEventListener('blur', onBlur);
    root.remove();
  }

  setActive(true);

  return { setProgress, setActive, destroy };
}
