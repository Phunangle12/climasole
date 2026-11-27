/* =========================================================
   Cẩm nang 3D — cuốn sách CSS 3D nghiêng theo con trỏ, bìa mở quanh gáy.

   mountHandbookBook(container, { reducedMotion = false, onToggle })
     → { setProgress(t), open(), close(), destroy() }

   t = 0  sách đóng, nằm nghiêng về phía người xem
   t ≈ .3 sách được "nhấc lên", xoay thẳng về phía người xem
   t = 1  bìa mở ~155°, lộ trang mục lục; vài tờ giấy rung nhẹ theo

   - setProgress(t) chỉ đặt đích; giá trị hiển thị bám theo bằng giảm chấn
     trên gsap.ticker (mượt khi ScrollTrigger scrub).
   - Chỉ ghi transform/opacity. Ticker tự ngủ khi mọi thứ đã đứng yên
     hoặc khi cuốn sách ra khỏi màn hình.
   - Cần window.gsap (classic script nạp trước module). Ease 'climaOut'
     nếu đã đăng ký, nếu không dùng 'expo.out'.
   ========================================================= */

/* Hình học, đơn vị cqi (= 1% bề rộng sách) — khớp --hb-t / --hb-rx trong handbook-book.css */
const GEO = { T: 5, RX: 1.6, FACETS: 5, GAP: 0.12, XO: 0.42, RATIO: 1.414 };
const OPEN_DEG = 155;
const DEG = Math.PI / 180;
const OPEN_SPAN = 1 - Math.cos(OPEN_DEG * DEG); // phục vụ chuẩn hoá độ dịch khi mở
const TILT_MAX = 12;
/* Lớp phủ động (bóng, ánh sáng) là các mặt phẳng 3D riêng nằm sát trên mặt của nó,
   KHÔNG lồng trong mặt: lớp con được composite bên trong một mặt 3D buộc Chrome tạo
   render surface và khi sách bị cuộn khuất một phần sẽ mất cả mảng bìa. */
const Z_OVL = '0.04cqi'; // khớp .hb-ovl trong CSS
const Z_SHEEN = '0.43cqi'; // = --hb-c / 2 + 0.08cqi

const TOC = [
  ['01', 'Lời mở đầu'],
  ['02', 'Hai mùa, hai nhu cầu'],
  ['05', 'Tính cấp thiết của đề tài'],
  ['12', '<mark>CLIMASOLE là gì?</mark>'],
  ['13', 'Kiến trúc ba lớp'],
  ['19', 'Cấu hình thông thoáng'],
  ['21', 'Cấu hình quản lý ẩm'],
  ['31', 'Không chỉ là một miếng lót giày'],
  ['39', 'Tính khả thi'],
  ['41', 'Lộ trình hiện thực hóa'],
];

/* Ba tờ trên cùng của khối trang (0 = trang mục lục) rung nhẹ khi bìa mở hết */
const LEAVES = [
  { start: 0.66, amp: 15, rest: 1.1, k: 150, zeta: 0.3 },
  { start: 0.71, amp: 10, rest: 0.65, k: 118, zeta: 0.3 },
  { start: 0.76, amp: 6.5, rest: 0.3, k: 92, zeta: 0.32 },
];

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, v) => {
  const x = clamp((v - a) / (b - a));
  return x * x * (3 - 2 * x);
};
const easeOutCubic = (x) => 1 - (1 - x) ** 3;
const easeInOutSine = (x) => 0.5 - 0.5 * Math.cos(Math.PI * x);
const damp = (dt, lambda) => 1 - Math.exp(-lambda * dt);
const r3 = (v) => Math.round(v * 1000) / 1000;

function spineFacets() {
  // Gáy = nửa elip chia thành vài mặt phẳng, lùi XO (cqi) khỏi bản lề để mặt phẳng kéo dài
  // của mặt gáy không cắt qua bìa; các mặt cách nhau GAP (xem ghi chú --hb-e trong CSS).
  const { T, RX, FACETS, GAP, XO } = GEO;
  const rz = T / 2 - GAP;
  const light = { x: -0.55, z: 0.83 };
  const base = [233, 225, 207]; // #e9e1cf
  let html = '';
  for (let i = 0; i < FACETS; i++) {
    const a0 = Math.PI / 2 - (Math.PI * i) / FACETS;
    const a1 = Math.PI / 2 - (Math.PI * (i + 1)) / FACETS;
    const x0 = -XO - RX * Math.cos(a0), z0 = rz * Math.sin(a0);
    const x1 = -XO - RX * Math.cos(a1), z1 = rz * Math.sin(a1);
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    const nx = dz / len, nz = -dx / len; // pháp tuyến hướng ra ngoài
    const beta = Math.atan2(nx, nz);
    const w = Math.max(0.1, len - 2 * GAP);
    const lit = clamp(nx * light.x + nz * light.z, 0, 1);
    const k = 0.84 + lit * 0.2;
    const rgb = base.map((c) => Math.round(clamp(c * k, 0, 255))).join(',');
    html += '<div class="hb-face hb-spine__facet" style="width:' + r3(w) + 'cqi;margin-left:' + r3(-w / 2) + 'cqi;'
      + 'transform:translate3d(' + r3((x0 + x1) / 2) + 'cqi,0,' + r3((z0 + z1) / 2) + 'cqi) rotateY(' + r3(beta / DEG) + 'deg);'
      + 'background-color:rgb(' + rgb + ')"></div>';
  }
  return html;
}

function template(imgSrc) {
  const toc = TOC.map(([n, t]) => `<li><span class="hb-toc__n">${n}</span><span class="hb-toc__t">${t}</span></li>`).join('');
  return `
  <div class="hb-scene">
    <div class="hb-shadow" aria-hidden="true"><i class="hb-shadow__soft"></i><i class="hb-shadow__tight"></i></div>
    <div class="hb-rig">
      <div class="hb-face hb-back" aria-hidden="true"></div>
      <div class="hb-face hb-back-edge--r" aria-hidden="true"></div>
      <div class="hb-face hb-back-edge--t" aria-hidden="true"></div>
      <div class="hb-face hb-back-edge--b" aria-hidden="true"></div>
      <div class="hb-g hb-spine" aria-hidden="true"><div class="hb-face hb-spine__back"></div>${spineFacets()}<div class="hb-face hb-spine__cap hb-spine__cap--t"></div><div class="hb-face hb-spine__cap hb-spine__cap--b"></div></div>

      <div class="hb-face hb-edge hb-edge--fore" aria-hidden="true"></div>
      <div class="hb-face hb-edge hb-edge--top" aria-hidden="true"></div>
      <div class="hb-face hb-edge hb-edge--bottom" aria-hidden="true"></div>

      <div class="hb-leaf-pos hb-leaf-pos--base" aria-hidden="true">
        <div class="hb-face hb-leaf__face hb-leaf__face--base"></div>
        <i class="hb-face hb-ovl hb-ovl--ao" data-shade="base"></i>
      </div>
      <div class="hb-leaf-pos hb-leaf-pos--2" aria-hidden="true">
        <div class="hb-leaf" data-leaf="2">
          <div class="hb-face hb-leaf__face hb-leaf__face--b2"></div>
          <i class="hb-face hb-ovl hb-ovl--ao" data-shade="2"></i>
        </div>
      </div>
      <div class="hb-leaf-pos hb-leaf-pos--1" aria-hidden="true">
        <div class="hb-leaf" data-leaf="1">
          <div class="hb-face hb-leaf__face hb-leaf__face--b1"></div>
          <i class="hb-face hb-ovl hb-ovl--ao" data-shade="1"></i>
        </div>
      </div>
      <div class="hb-leaf-pos hb-leaf-pos--0">
        <div class="hb-leaf" data-leaf="0">
          <div class="hb-face hb-leaf__face hb-page">
            <p class="hb-page__kicker">Mục lục</p>
            <p class="hb-page__title">Hành trình <em>khám phá</em></p>
            <span class="hb-split" aria-hidden="true"><i></i><i></i></span>
            <ol class="hb-toc">${toc}</ol>
            <p class="hb-page__foot"><span>45 trang · Cẩm nang khám phá</span><em aria-hidden="true">i</em></p>
          </div>
          <i class="hb-face hb-ovl hb-cast" aria-hidden="true"></i>
        </div>
      </div>

      <div class="hb-cover-pos">
        <div class="hb-cover">
          <div class="hb-face hb-cover__back" aria-hidden="true"></div>
          <i class="hb-face hb-ovl hb-ovl--back" aria-hidden="true"></i>
          <div class="hb-endleaf-pos">
            <div class="hb-endleaf">
              <div class="hb-face hb-endleaf__a" aria-hidden="true"></div>
              <i class="hb-face hb-ovl hb-ovl--ea" aria-hidden="true"></i>
              <div class="hb-face hb-endleaf__b">
                <p class="hb-endleaf__mark"><span class="hb-split" aria-hidden="true"><i></i><i></i></span><span>SOLEUTION — SOLE + SOLUTION</span></p>
              </div>
              <i class="hb-face hb-ovl hb-ovl--eb" aria-hidden="true"></i>
            </div>
          </div>
          <div class="hb-face hb-cover__edge--r" aria-hidden="true"></div>
          <div class="hb-face hb-cover__edge--t" aria-hidden="true"></div>
          <div class="hb-face hb-cover__edge--b" aria-hidden="true"></div>
          <div class="hb-face hb-cover__front">
            <p class="hb-kicker"><span>Green Innovation</span><i aria-hidden="true">/</i><span>2026</span></p>
            <span class="hb-split" aria-hidden="true"><i></i><i></i></span>
            <p class="hb-logo"><span>CLIMA</span><span>SOLE.</span></p>
            <p class="hb-tagline">Một đế nền. Hai chế độ. <em>Nhiều vòng đời.</em></p>
            <svg class="hb-scribble" viewBox="0 0 200 14" aria-hidden="true"><path d="M3 9c28-5 61-7 98-5 34 2 64 3 96-2"/></svg>
            <svg class="hb-doodle hb-doodle--sun" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="7.5"/><path d="M20 4.5v5M20 30.5v5M4.5 20h5M30.5 20h5M9 9l3.4 3.4M27.6 27.6 31 31M9 31l3.4-3.4M27.6 12.4 31 9"/></svg>
            <svg class="hb-doodle hb-doodle--drop" viewBox="0 0 32 40" aria-hidden="true"><path d="M16 4c5 8 11 14.5 11 21.5A11 11 0 0 1 5 25.5C5 18.5 11 12 16 4Z"/><path d="M10.5 26.5a5.6 5.6 0 0 0 4 5"/></svg>
            <svg class="hb-doodle hb-doodle--arrow" viewBox="0 0 60 40" aria-hidden="true"><path d="M3 10c14-8 34-6 44 9 3 4 4 8 4 12"/><path d="M44 26.5 51.5 33l5-8.5"/></svg>
            <figure class="hb-polaroid">
              <span class="hb-tape" aria-hidden="true"></span>
              <span class="hb-polaroid__photo"><img src="${imgSrc}" alt="Minh họa ba lớp của miếng lót CLIMASOLE tách rời" width="1000" height="620" decoding="async" draggable="false"></span>
              <figcaption>Minh họa thiết kế đề xuất</figcaption>
            </figure>
            <div class="hb-cover__foot">
              <p class="hb-authors">Ngô Khánh Vi<b aria-hidden="true">•</b><span class="hb-sr">và</span>Hoàng Phương Vy</p>
              <p class="hb-school">THPT FPT Đà Nẵng<i aria-hidden="true">/</i>Cẩm nang khám phá</p>
            </div>
          </div>
          <i class="hb-face hb-ovl hb-ovl--front" aria-hidden="true"></i>
          <i class="hb-face hb-sheen" aria-hidden="true"></i>
        </div>
      </div>
    </div>
  </div>
  <button class="hb-toggle" type="button" aria-pressed="false"><span class="hb-sr">Mở cẩm nang</span></button>`;
}

export function mountHandbookBook(container, options = {}) {
  const { reducedMotion = false, onToggle } = options;
  const gsap = window.gsap;
  const reduced = !!reducedMotion;
  const finePointer = window.matchMedia?.('(hover: hover) and (pointer: fine)').matches ?? false;
  const sway = !reduced && !finePointer;

  const imgSrc = new URL('../../assets/img/insole-air.svg', import.meta.url).href;
  const root = document.createElement('div');
  root.className = 'hb-book';
  root.setAttribute('role', 'group');
  root.setAttribute('aria-roledescription', 'cuốn sách');
  root.setAttribute('aria-label', 'Cẩm nang khám phá CLIMASOLE');
  root.dataset.state = 'closed';
  root.dataset.cursor = 'Mở';
  root.innerHTML = template(imgSrc);
  container.appendChild(root);

  const $ = (s) => root.querySelector(s);
  const el = {
    rig: $('.hb-rig'),
    spine: $('.hb-spine'),
    cover: $('.hb-cover'),
    endleaf: $('.hb-endleaf'),
    leaves: [0, 1, 2].map((i) => $(`[data-leaf="${i}"]`)),
    // bóng của tờ i đổ lên tờ ngay dưới (1, 2, rồi khối trang)
    leafShade: ['1', '2', 'base'].map((k) => $(`[data-shade="${k}"]`)),
    cast: $('.hb-cast'),
    frontShade: $('.hb-ovl--front'),
    sheen: $('.hb-sheen'),
    backShade: $('.hb-ovl--back'),
    endShadeA: $('.hb-ovl--ea'),
    endShadeB: $('.hb-ovl--eb'),
    shadow: $('.hb-shadow'),
    shadowSoft: $('.hb-shadow__soft'),
    shadowTight: $('.hb-shadow__tight'),
    toggle: $('.hb-toggle'),
    toggleLabel: $('.hb-toggle .hb-sr'),
  };

  const st = {
    goal: 0, // đích do setProgress/open/close đặt
    p: 0, // giá trị hiển thị (đã giảm chấn)
    tiltX: 0, tiltY: 0, // -1..1 đã giảm chấn
    angle: 0, coverVel: 0,
    dir: 1, prevP: 0, // dir: +1 đang mở, -1 đang đóng (đã làm mượt)
    leaves: LEAVES.map(() => ({ a: 0, v: 0 })),
    W: 0, sOpen: 0.84,
    clock: 0,
    opened: false,
    spineOn: true,
  };
  const ptr = { x: 0, y: 0, active: false };
  let tween = null;
  let ticking = false;
  let visible = true;
  let destroyed = false;

  /* ---------- đo đạc & co giãn khi mở ---------- */
  function measure() {
    const r = root.getBoundingClientRect();
    st.W = r.width || 300;
    // Khi mở, trang đôi rộng ~2.2W (bìa nhô về phía người xem nên phóng to theo phối cảnh).
    // Thu nhỏ để không tràn khỏi màn hình.
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const cx = r.left + r.width / 2;
    const half = Math.min(cx, vw - cx) - 12;
    st.sOpen = clamp(half / (st.W * 1.1), 0.5, 0.84);
  }

  /* ---------- dựng khung hình ---------- */
  function render(dt) {
    const p = st.p;
    const W = st.W;
    const H = W * GEO.RATIO;

    // Pha 1: nhấc sách lên + xoay về phía người xem
    const lift = easeOutCubic(clamp(p / 0.32));
    // Pha 2: bìa mở quanh gáy
    const u = clamp((p - 0.22) / 0.68);
    const angle = OPEN_DEG * easeInOutSine(u);
    const openness = (1 - Math.cos(angle * DEG)) / OPEN_SPAN; // 0..1, theo bề ngang chiếu

    if (dt > 0) {
      const vel = (angle - st.angle) / dt;
      st.coverVel += (vel - st.coverVel) * damp(dt, 12);
    } else st.coverVel = 0;
    st.angle = angle;

    // Tư thế toàn cuốn
    const tiltK = lerp(1, 0.6, openness);
    let rx = lerp(20, 8, lift) + 6 * openness + st.tiltX * TILT_MAX * tiltK;
    let ry = lerp(-33, -7, lift) - 2 * openness + st.tiltY * TILT_MAX * tiltK;
    const rz = lerp(-3.5, 0, lift) * (1 - openness);
    let bob = 0;
    if (sway) {
      const c = st.clock;
      ry += 2.6 * Math.sin(c * 0.55);
      rx += 1.5 * Math.sin(c * 0.43 + 1.2);
      bob = 0.6 * Math.sin(c * 0.7 + 0.4);
    }
    const s = lerp(1, st.sOpen, smoothstep(0, 1, openness));
    const ty = -3.2 * lift + 4.5 * openness + bob; // % chiều cao
    const tz = (0.1 * lift - 0.05 * openness) * W;
    const shift = 52 * openness; // % bề rộng: đưa tâm trang đôi (kể cả phần phóng to do phối cảnh) về giữa khung

    el.rig.style.transform = `translate3d(0,${r3(ty)}%,${r3(tz)}px) scale(${r3(s)}) `
      + `rotateX(${r3(rx)}deg) rotateY(${r3(ry)}deg) rotateZ(${r3(rz)}deg) translate3d(${r3(shift)}%,0,0)`;

    // Bìa + tờ lót trễ nhịp (ảo giác bìa uốn)
    el.cover.style.transform = `rotateY(${r3(-angle)}deg)`;
    // Gáy chỉ nhìn thấy khi sách đóng. Khi bìa đã nhấc, mặt phẳng gáy kéo dài sẽ cắt qua
    // bìa đang mở (Chrome bỏ raster mảng bìa bị cắt) → ẩn bằng visibility (không làm phẳng 3D).
    const spineOn = angle < 2;
    if (spineOn !== st.spineOn) { st.spineOn = spineOn; el.spine.style.visibility = spineOn ? '' : 'hidden'; }
    const lag = 3 * Math.sin(Math.PI * u) + clamp(Math.abs(st.coverVel) * 0.016, 0, 6);
    const endAngle = clamp(angle - lag * Math.min(1, angle / 12), 0, angle);
    el.endleaf.style.transform = `rotateY(${r3(angle - endAngle)}deg)`; // tương đối so với bìa

    // Ánh sáng trên bìa
    const a90 = Math.min(angle, 90) * DEG;
    el.frontShade.style.opacity = r3(0.3 * Math.sin(a90) ** 2);
    const innerShade = 0.5 * (1 - smoothstep(88, OPEN_DEG, angle));
    el.backShade.style.opacity = r3(innerShade + 0.1);
    el.endShadeB.style.opacity = r3(innerShade);
    el.endShadeA.style.opacity = r3(0.12 * Math.sin(Math.min(endAngle, 90) * DEG));
    const coverYaw = ry - angle;
    const sheenX = clamp(-coverYaw / 34, -1, 1) * 12; // % bề rộng vệt sáng
    const sheenY = clamp((rx - 12) / 22, -1, 1) * 40 + 10; // % chiều cao vệt sáng (bìa ngửa lên → vệt trượt xuống)
    el.sheen.style.transform = `translateZ(${Z_SHEEN}) translate(${r3(sheenX)}%,${r3(sheenY)}%) rotate(${r3(-24 - sheenX * 0.25)}deg) scale(1,0.55)`;
    el.sheen.style.opacity = r3((0.5 + 0.5 * Math.min(1, Math.hypot(st.tiltX, st.tiltY) + (1 - lift) * 0.6)) * (1 - smoothstep(55, 95, angle)));

    // Bóng bìa đổ lên trang mục lục
    const castK = angle > 0.01 ? (1 - smoothstep(10, 125, angle)) * Math.min(1, angle / 6) : 0;
    el.cast.style.opacity = r3(castK);
    el.cast.style.transform = `translateZ(${Z_OVL}) scaleX(${r3(Math.max(0.05, 1 - angle / 150))})`;

    // Tờ giấy rung (lò xo thiếu giảm chấn → rung tự nhiên, so le).
    // Rung mạnh khi đang mở, chỉ còn nhẹ khi đóng lại.
    if (dt > 0) {
      const pv = (p - st.prevP) / dt;
      st.dir += ((pv > 0.02 ? 1 : pv < -0.02 ? -1 : st.dir) - st.dir) * damp(dt, 8);
    }
    st.prevP = p;
    const flutter = reduced ? 1 : 0.3 + 0.7 * clamp((st.dir + 1) / 2);
    const pull = smoothstep(0.5, 0.9, p) * clamp(Math.max(0, st.coverVel) * 0.022, 0, 8);
    let ceiling = 90;
    for (let i = 0; i < LEAVES.length; i++) {
      const L = LEAVES[i];
      const leaf = st.leaves[i];
      const x = clamp((p - L.start) / (1 - L.start));
      const target = L.amp * flutter * Math.sin(Math.PI * x) + L.rest * smoothstep(0.86, 1, p) + pull * (1 - i * 0.28);
      if (reduced || dt <= 0) {
        leaf.a = target; leaf.v = 0;
      } else {
        const steps = Math.ceil(dt / (1 / 120));
        const h = dt / steps;
        const c = 2 * L.zeta * Math.sqrt(L.k);
        for (let k = 0; k < steps; k++) {
          leaf.v += (L.k * (target - leaf.a) - c * leaf.v) * h;
          leaf.a += leaf.v * h;
        }
      }
      if (leaf.a < 0) { leaf.a = 0; if (leaf.v < 0) leaf.v *= -0.2; }
      if (leaf.a > ceiling) { leaf.a = ceiling; leaf.v = Math.min(leaf.v, 0); }
      ceiling = leaf.a; // tờ dưới không vượt tờ trên
      el.leaves[i].style.transform = `rotateY(${r3(-leaf.a)}deg)`;
      el.leafShade[i].style.opacity = r3(clamp(leaf.a / 14) * 0.5);
    }

    // Bóng tiếp xúc dưới sách
    const spread = 1 + 0.93 * openness;
    const tiltMag = Math.abs(st.tiltY) + Math.abs(st.tiltX) * 0.5;
    const shX = (-ry * 0.0035 - st.tiltY * 0.03) * W;
    const shY = (ty / 100) * H + s * (H / 2) * Math.cos(rx * DEG) + 0.012 * W + tz * 0.15;
    const sx = s * spread * (1 + tiltMag * 0.12 + lift * 0.06);
    const sy = 1 + lift * 0.35 + Math.abs(st.tiltX) * 0.25;
    el.shadow.style.transform = `translate3d(${r3(shX)}px,${r3(shY)}px,0) scale(${r3(sx)},${r3(sy)})`;
    el.shadowTight.style.opacity = r3(0.95 - lift * 0.62 - tiltMag * 0.15);
    el.shadowSoft.style.opacity = r3(0.55 + lift * 0.35);

    // Trạng thái ngữ nghĩa
    const opened = st.goal >= 0.5;
    if (opened !== st.opened) {
      st.opened = opened;
      root.dataset.state = opened ? 'open' : 'closed';
      root.dataset.cursor = opened ? 'Đóng' : 'Mở';
      el.toggle.setAttribute('aria-pressed', String(opened));
      el.toggleLabel.textContent = opened ? 'Đóng cẩm nang' : 'Mở cẩm nang';
    }
  }

  /* ---------- vòng lặp ---------- */
  function readPointer() {
    if (!finePointer || reduced || !ptr.active) return [0, 0];
    const r = root.getBoundingClientRect();
    const nx = clamp((ptr.x - (r.left + r.width / 2)) / (window.innerWidth * 0.5), -1, 1);
    const ny = clamp((ptr.y - (r.top + r.height / 2)) / (window.innerHeight * 0.5), -1, 1);
    const soft = (v) => Math.tanh(1.7 * v) / Math.tanh(1.7);
    return [-soft(ny), soft(nx)]; // con trỏ phía trên → rotateX dương (mặt sách hướng lên)
  }

  function tick(time, deltaMs) {
    if (destroyed) return;
    const dt = Math.min((deltaMs || 16.7) / 1000, 1 / 20);
    st.clock += dt;
    st.p += (st.goal - st.p) * damp(dt, 7);
    if (Math.abs(st.goal - st.p) < 2e-4) st.p = st.goal;
    const [tx, ty] = readPointer();
    st.tiltX += (tx - st.tiltX) * damp(dt, 5.5);
    st.tiltY += (ty - st.tiltY) * damp(dt, 5.5);
    render(dt);

    const leavesIdle = st.leaves.every((l) => Math.abs(l.v) < 0.02);
    const settled = st.p === st.goal && !tween
      && Math.abs(tx - st.tiltX) < 1e-3 && Math.abs(ty - st.tiltY) < 1e-3
      && leavesIdle && Math.abs(st.coverVel) < 0.05;
    if (settled && !sway) sleep();
  }

  function wake() {
    if (destroyed) return;
    if (reduced || !gsap) { renderNow(); return; }
    if (ticking || !visible) return;
    ticking = true;
    root.classList.add('is-live');
    gsap.ticker.add(tick);
  }
  function sleep() {
    if (!ticking) return;
    ticking = false;
    root.classList.remove('is-live');
    gsap.ticker.remove(tick);
  }
  function renderNow() {
    st.p = st.goal;
    st.tiltX = st.tiltY = 0;
    render(0);
  }

  /* ---------- API ---------- */
  function killTween() {
    if (tween) { tween.kill(); tween = null; }
  }
  /* Hai nhịp gối nhau: nhấc sách lên (ease 'climaOut' của site) rồi bìa quay
     quanh gáy (đường cong S: tăng tốc từ nghỉ, hãm lại khi nằm xuống).
     Đóng thì ngược lại. Giảm chấn trên ticker làm liền mạch chỗ nối. */
  const LIFT_END = 0.3;
  function animateTo(v) {
    killTween();
    if (reduced || !gsap) { st.goal = v; renderNow(); return; }
    const from = st.goal;
    if (Math.abs(v - from) < 1e-4) { wake(); return; }
    const liftEase = gsap.parseEase('climaOut') ? 'climaOut' : 'expo.out';
    const hingeEase = 'none'; // đường cong S đã nằm trong ánh xạ t → góc bìa
    const tl = gsap.timeline({ onUpdate: wake, onComplete: () => { tween = null; wake(); } });
    if (v > from) {
      let at = 0;
      if (from < LIFT_END) {
        const d = 0.45 + 0.5 * (LIFT_END - from) / LIFT_END;
        tl.to(st, { goal: LIFT_END, duration: d, ease: liftEase }, 0);
        at = d * 0.45;
      }
      const a = Math.max(from, LIFT_END);
      if (v > a) tl.to(st, { goal: v, duration: 0.4 + 1.5 * (v - a) / (1 - LIFT_END), ease: hingeEase }, at);
    } else {
      let at = 0;
      if (from > LIFT_END) {
        const d = 0.4 + 1.3 * (from - Math.max(v, LIFT_END)) / (1 - LIFT_END);
        tl.to(st, { goal: Math.max(v, LIFT_END), duration: d, ease: hingeEase }, 0);
        at = d * 0.9;
      }
      if (v < LIFT_END) tl.to(st, { goal: v, duration: 0.5 + 0.5 * (Math.min(from, LIFT_END) - v) / LIFT_END, ease: liftEase }, at);
    }
    tween = tl;
    wake();
  }

  function setProgress(t) {
    if (destroyed) return;
    const v = clamp(Number(t) || 0);
    killTween();
    st.goal = v;
    if (reduced || !gsap) renderNow();
    else wake();
  }
  const open = () => { if (!destroyed) animateTo(1); };
  const close = () => { if (!destroyed) animateTo(0); };

  /* ---------- sự kiện ---------- */
  const onClick = () => {
    const willOpen = st.goal < 0.5;
    if (willOpen) open(); else close();
    if (typeof onToggle === 'function') onToggle(willOpen);
  };
  const onPointerMove = (e) => {
    if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.active = true;
    wake();
  };
  const onPointerOut = () => { ptr.active = false; wake(); };
  const onResize = () => { measure(); if (reduced || !gsap) renderNow(); else wake(); };

  root.addEventListener('click', onClick);
  const tiltOn = finePointer && !reduced;
  if (tiltOn) {
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.documentElement.addEventListener('mouseleave', onPointerOut);
    window.addEventListener('blur', onPointerOut);
  }
  window.addEventListener('resize', onResize);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(onResize) : null;
  ro?.observe(root);
  const io = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      if (visible) wake(); else sleep();
    }, { rootMargin: '160px 0px' })
    : null;
  io?.observe(root);

  measure();
  renderNow();
  if (sway) wake();

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    killTween();
    sleep();
    root.removeEventListener('click', onClick);
    if (tiltOn) {
      window.removeEventListener('pointermove', onPointerMove);
      document.documentElement.removeEventListener('mouseleave', onPointerOut);
      window.removeEventListener('blur', onPointerOut);
    }
    window.removeEventListener('resize', onResize);
    ro?.disconnect();
    io?.disconnect();
    root.remove();
  }

  return { setProgress, open, close, destroy };
}
