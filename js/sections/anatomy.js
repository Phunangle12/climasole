/* =========================================================
   SECTION 05 — EXPLORE THE ANATOMY (khu vực tương tác cao nhất)
   Ghim màn hình: cuộn → miếng lót xoay 360° → tách 3 lớp, đường chú thích tự nối tới
   từng lớp. Kéo để xoay, chạm vào lớp (hoặc thẻ) để mở thông tin.
   ========================================================= */
import { clamp, smoothstep } from '../utils.js';
import { easeInOutCubic } from './decor.js';

const { gsap, ScrollTrigger } = window;
const LAYERS = ['comfort', 'functional', 'base'];
const CAPTIONS = {
  pocket: 'Túi vải ôm mép — giữ lớp chức năng bằng phần vải bao quanh.',
  groove: 'Rãnh giữ cơ học — dùng hình dạng tương thích để hạn chế dịch chuyển.',
};

export function initAnatomy({ stage, reduced }) {
  const sec = document.querySelector('.anatomy');
  const anchor = sec.querySelector('[data-insole-anchor="anatomy"]');
  const list = sec.querySelector('.layer-list');
  const cards = [...sec.querySelectorAll('.layer-card')];
  const details = Object.fromEntries([...sec.querySelectorAll('[data-layer-detail]')].map((d) => [d.dataset.layerDetail, d]));
  const svg = sec.querySelector('.anatomy__lines');
  const paths = Object.fromEntries(LAYERS.map((n) => [n, svg.querySelector(`[data-line="${n}"]`)]));
  const dots = Object.fromEntries(LAYERS.map((n) => [n, svg.querySelector(`[data-dot="${n}"]`)]));
  const mqMobile = window.matchMedia('(max-width: 760px)');

  const prog = { p: reduced ? 1 : 0 };
  let open = null;
  let override = null;

  // --- Tư thế miếng lót theo tiến trình cuộn trong đoạn ghim
  const spinOf = (p) => easeInOutCubic(clamp(p / 0.45, 0, 1));
  const explodeOf = (p) => easeInOutCubic(clamp((p - 0.45) / 0.35, 0, 1));
  stage.registerAnchor(anchor, ({ rect, time }) => {
    let cy = rect.top + rect.height * 0.5;
    let size = Math.min(rect.width * 0.92, rect.height * 1.75);
    if (open && mqMobile.matches) {
      cy -= rect.height * 0.2;
      size *= 0.72;
    }
    return {
      cx: rect.left + rect.width * 0.5,
      cy,
      size,
      tilt: 0.6 + (reduced ? 0 : Math.sin(time * 0.5) * 0.025),
      roll: 0,
      yaw: 0,
      spin: -0.25 + spinOf(prog.p) * Math.PI * 2,
      explode: explodeOf(prog.p),
      fx: 0,
    };
  }, { reach: 0.42 });

  stage.enableDrag(anchor, { onPick: (layer) => (layer ? openDetail(layer) : closeDetail()) });

  // --- Ghim + cuộn
  ScrollTrigger.create({
    trigger: sec,
    start: 'top top',
    end: () => `+=${window.innerHeight * (mqMobile.matches ? 1.1 : 1.6)}`,
    pin: true,
    anticipatePin: 1,
    invalidateOnRefresh: true,
    onUpdate: (self) => { if (!reduced) prog.p = self.progress; },
    onLeave: resetManual,
    onLeaveBack: resetManual,
  });
  function resetManual() {
    override = null;
    stage.setExplodeOverride(null);
  }

  // Thẻ và chữ xuất hiện khi section vào màn hình
  gsap.from(cards, {
    x: 40, opacity: 0, rotationY: -25, transformPerspective: 900, duration: 1.1, ease: 'climaOut', stagger: 0.1,
    clearProps: 'transform,opacity', // trả lại hiệu ứng hover bằng CSS
    scrollTrigger: { trigger: sec, start: 'top 65%', once: true },
  });
  gsap.from(sec.querySelectorAll('.anatomy__controls > *, .anatomy__hint'), {
    y: 20, opacity: 0, duration: 0.9, ease: 'climaOut', stagger: 0.06,
    scrollTrigger: { trigger: sec, start: 'top 55%', once: true },
  });
  const arrow = sec.querySelector('.scribble--arrow path');
  if (arrow) gsap.from(arrow, { drawSVG: '0%', duration: 1.2, ease: 'power2.inOut', scrollTrigger: { trigger: sec, start: 'top 40%', once: true } });
  gsap.fromTo(sec.querySelector('.bignum'), { yPercent: 20 }, { yPercent: -20, ease: 'none', scrollTrigger: { trigger: sec, start: 'top bottom', end: 'bottom top', scrub: true } });

  // --- Tách lớp / Lắp lại
  sec.querySelectorAll('[data-explode]').forEach((btn) => btn.addEventListener('click', () => {
    override = Number(btn.dataset.explode);
    stage.setExplodeOverride(override);
  }));
  cards.forEach((card) => card.addEventListener('click', () => {
    const name = card.dataset.layer;
    if (open === name) closeDetail(); else openDetail(name);
  }));
  sec.querySelectorAll('[data-detail-close]').forEach((b) => b.addEventListener('click', closeDetail));

  // --- Bảng thông tin từng lớp
  function openDetail(name) {
    if (!details[name] || open === name) return;
    const prev = open && details[open];
    open = name;
    stage.setFocus(name);
    cards.forEach((c) => c.classList.toggle('is-active', c.dataset.layer === name));
    const el = details[name];
    if (prev) {
      gsap.to(prev, { opacity: 0, y: -16, duration: 0.3, ease: 'power2.in', onComplete: () => prev.classList.remove('is-open') });
    } else {
      gsap.to(list, { opacity: 0, x: mqMobile.matches ? 0 : 30, y: mqMobile.matches ? 20 : 0, duration: 0.4, ease: 'power2.in' });
      list.style.pointerEvents = 'none';
    }
    el.classList.add('is-open');
    gsap.killTweensOf(el);
    gsap.fromTo(el, { opacity: 0, y: 34, rotationX: -18, transformPerspective: 900, transformOrigin: '50% 0%' },
      { opacity: 1, y: 0, rotationX: 0, duration: 0.85, ease: 'climaOut', delay: prev ? 0.15 : 0.25 });
    gsap.from(el.querySelectorAll('h3, p, li, a'), { y: 14, opacity: 0, duration: 0.6, ease: 'climaOut', stagger: 0.04, delay: 0.35 });
  }

  function closeDetail() {
    if (!open) return;
    const el = details[open];
    open = null;
    stage.setFocus(null);
    cards.forEach((c) => c.classList.remove('is-active'));
    gsap.to(el, { opacity: 0, y: 24, duration: 0.35, ease: 'power2.in', onComplete: () => el.classList.remove('is-open') });
    gsap.to(list, { opacity: 1, x: 0, y: 0, duration: 0.7, ease: 'climaOut', delay: 0.2 });
    list.style.pointerEvents = '';
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDetail(); });

  // --- Đường chú thích nối thẻ → lớp (cập nhật mỗi khung hình sau khi vẽ 3D)
  stage.onAfterRender(() => {
    const secRect = sec.getBoundingClientRect();
    if (secRect.bottom < 0 || secRect.top > window.innerHeight) return;
    const exp = override !== null ? override : explodeOf(prog.p);
    const base = smoothstep(0.55, 0.95, exp) * (open ? 0 : 1);
    for (const name of LAYERS) {
      const pt = stage.projectLayer(name);
      const card = cards.find((c) => c.dataset.layer === name);
      if (!pt || !card) continue;
      const r = card.getBoundingClientRect();
      const amount = base * pt.opacity;
      const ex = pt.x - secRect.left;
      const ey = pt.y - secRect.top;
      let sx;
      let sy;
      let d;
      if (r.left > pt.x) {
        // thẻ nằm bên phải: đường cong nằm ngang
        sx = r.left - secRect.left - 8;
        sy = r.top + r.height / 2 - secRect.top;
        const mx = (sx + ex) / 2;
        d = `M${sx} ${sy}C${mx} ${sy} ${mx} ${ey} ${ex} ${ey}`;
      } else {
        // thẻ nằm bên dưới: đường cong thẳng đứng
        sx = r.left + r.width / 2 - secRect.left;
        sy = r.top - secRect.top - 6;
        const my = (sy + ey) / 2;
        d = `M${sx} ${sy}C${sx} ${my} ${ex} ${my} ${ex} ${ey}`;
      }
      paths[name].setAttribute('d', d);
      paths[name].style.opacity = amount.toFixed(3);
      dots[name].setAttribute('cx', ex.toFixed(1));
      dots[name].setAttribute('cy', ey.toFixed(1));
      dots[name].style.opacity = amount.toFixed(3);
    }
  });

  // --- Cơ cấu tháo lắp (sơ đồ do module riêng vẽ, nạp khi mở lần đầu)
  const toggle = sec.querySelector('[data-attach-toggle]');
  const panel = sec.querySelector('#attach-panel');
  const caption = panel.querySelector('[data-attach-caption]');
  const tabs = [...panel.querySelectorAll('[data-variant]')];
  let diagram = null;
  let variant = 'pocket';
  toggle.addEventListener('click', async () => {
    const willOpen = panel.hidden;
    toggle.setAttribute('aria-expanded', String(willOpen));
    if (willOpen) {
      panel.hidden = false;
      gsap.fromTo(panel, { opacity: 0, y: 20, scale: 0.97 }, { opacity: 1, y: 0, scale: 1, duration: 0.6, ease: 'climaOut' });
      if (!diagram) {
        try {
          const mod = await import('../diagrams/attachment.js');
          diagram = mod.mountAttachmentDiagram(panel.querySelector('[data-diagram="attachment"]'), { variant, reducedMotion: reduced });
        } catch {
          diagram = { setVariant() {}, play() {}, pause() {} }; // sơ đồ chưa sẵn sàng: vẫn giữ chú thích chữ
        }
      } else diagram.play?.();
    } else {
      diagram?.pause?.();
      gsap.to(panel, { opacity: 0, y: 12, duration: 0.3, ease: 'power2.in', onComplete: () => { panel.hidden = true; } });
    }
  });
  tabs.forEach((tab) => tab.addEventListener('click', () => {
    variant = tab.dataset.variant;
    tabs.forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
    diagram?.setVariant?.(variant);
    gsap.to(caption, {
      opacity: 0, y: -6, duration: 0.2,
      onComplete: () => { caption.textContent = CAPTIONS[variant]; gsap.to(caption, { opacity: 1, y: 0, duration: 0.35 }); },
    });
  }));
}
