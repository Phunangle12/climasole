/* =========================================================
   SECTION 12 — FROM CONCEPT TO REALITY  ·  SECTION 14 — MEET SOLEUTION
   ========================================================= */
import { createOdometer } from '../motion/odometer.js';
import { clamp } from '../utils.js';

const { gsap, ScrollTrigger, SplitText } = window;

export function initRoadmap({ reduced }) {
  const sec = document.querySelector('.roadmap');
  if (!sec) return;

  if (!reduced) gsap.to(sec.querySelector('.roadmap__badge .badge__ring'), { rotation: 360, duration: 26, repeat: -1, ease: 'none' });

  const odoEl = sec.querySelector('.budget [data-odo]');
  const odo = createOdometer(odoEl, { reduced });
  ScrollTrigger.create({
    trigger: sec.querySelector('.budget'), start: 'top 80%', once: true,
    onEnter: () => odo.set(odoEl.dataset.odo, { duration: 2.2 }),
  });
  if (reduced) odo.set(odoEl.dataset.odo);

  // Di chuột vào từng khoản → làm nổi đoạn tương ứng trên thanh ngân sách
  const budget = sec.querySelector('.budget');
  const bars = [...budget.querySelectorAll('.budget__bar i')];
  budget.querySelectorAll('.budget__list li').forEach((li) => {
    li.addEventListener('pointerenter', () => {
      budget.classList.add('is-focus');
      bars.forEach((b) => b.classList.toggle('is-on', b.dataset.c === li.dataset.c));
    });
    li.addEventListener('pointerleave', () => budget.classList.remove('is-focus'));
  });

  if (reduced) return;
  const fromUp = (targets, trigger, extra = {}) => gsap.from(targets, {
    y: 40, opacity: 0, duration: 1, ease: 'climaOut', stagger: 0.07,
    scrollTrigger: { trigger, start: 'top 82%', once: true }, ...extra,
  });
  fromUp(sec.querySelectorAll('.done__list li'), sec.querySelector('.done'), { y: 20, scale: 0.9, stagger: 0.04 });
  gsap.fromTo(sec.querySelector('.timeline__line path'), { drawSVG: '0%' }, {
    drawSVG: '100%', ease: 'none',
    scrollTrigger: { trigger: sec.querySelector('.timeline'), start: 'top 85%', end: 'bottom 55%', scrub: true },
  });
  fromUp(sec.querySelectorAll('.timeline__list li'), sec.querySelector('.timeline'), { stagger: 0.12 });
  fromUp(sec.querySelectorAll('.rcard'), sec.querySelector('.roadmap__grid'), { rotationX: -14, transformPerspective: 900, transformOrigin: '50% 0%' });
  gsap.from(bars, { scaleX: 0, duration: 1.2, ease: 'expo.out', stagger: 0.08, scrollTrigger: { trigger: budget, start: 'top 78%', once: true } });
  fromUp(budget.querySelectorAll('.budget__list li'), budget, { y: 16, stagger: 0.05 });
}

export function initTeam({ reduced }) {
  const sec = document.querySelector('.team');
  if (!sec) return;
  const board = sec.querySelector('.team__board');
  const cards = [...sec.querySelectorAll('[data-drag]')];

  if (!reduced) {
    const result = sec.querySelector('.team__result');
    const chars = SplitText.create(result, { type: 'chars', charsClass: 'char' }).chars;
    gsap.timeline({ scrollTrigger: { trigger: sec.querySelector('.team__word'), start: 'top 80%', once: true } })
      .from(sec.querySelectorAll('.team__eq > *'), { y: 30, opacity: 0, duration: 0.8, ease: 'climaOut', stagger: 0.12 })
      .from(chars, { yPercent: 110, rotationX: -90, opacity: 0, transformOrigin: '50% 100%', transformPerspective: 800, duration: 1, ease: 'expo.out', stagger: 0.04 }, 0.5)
      .fromTo(sec.querySelector('.team__u'), { scale: 1.6, color: '#EBC64B' }, { scale: 1, color: '#3f8aa1', duration: 0.9, ease: 'back.out(2.4)' }, 1.1);
    gsap.from(cards, {
      y: -160, opacity: 0, rotation: (i) => (i ? 24 : -24), duration: 1.3, ease: 'back.out(1.5)', stagger: 0.18,
      scrollTrigger: { trigger: board, start: 'top 75%', once: true },
    });
  }

  // Kéo thả ảnh polaroid (có quán tính, giữ trong khung)
  let z = 2;
  cards.forEach((card) => {
    const xTo = gsap.quickTo(card, 'x', { overwrite: 'auto', duration: 0.25, ease: 'power3' });
    const yTo = gsap.quickTo(card, 'y', { overwrite: 'auto', duration: 0.25, ease: 'power3' });
    let drag = null;
    card.addEventListener('pointerdown', (e) => {
      card.setPointerCapture(e.pointerId);
      card.style.zIndex = String(++z);
      drag = { sx: e.clientX, sy: e.clientY, ox: gsap.getProperty(card, 'x'), oy: gsap.getProperty(card, 'y'), lx: e.clientX, ly: e.clientY, vx: 0, vy: 0, t: performance.now() };
      gsap.to(card, { scale: 1.05, duration: 0.3, ease: 'power3.out' });
    });
    card.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const now = performance.now();
      const dt = Math.max(now - drag.t, 8);
      drag.vx = (e.clientX - drag.lx) / dt;
      drag.vy = (e.clientY - drag.ly) / dt;
      drag.lx = e.clientX; drag.ly = e.clientY; drag.t = now;
      xTo(drag.ox + e.clientX - drag.sx);
      yTo(drag.oy + e.clientY - drag.sy);
      gsap.to(card, { rotation: clamp(drag.vx * 12, -14, 14), duration: 0.4, overwrite: 'auto' });
    });
    const end = () => {
      if (!drag) return;
      const b = board.getBoundingClientRect();
      const r = card.getBoundingClientRect();
      const maxX = b.width / 2;
      const maxY = b.height / 2 - r.height / 3;
      const tx = clamp(gsap.getProperty(card, 'x') + drag.vx * 260, -maxX, maxX);
      const ty = clamp(gsap.getProperty(card, 'y') + drag.vy * 260, -maxY, maxY);
      gsap.to(card, { x: tx, y: ty, rotation: 0, scale: 1, duration: 1.1, ease: 'expo.out', overwrite: 'auto' });
      drag = null;
    };
    card.addEventListener('pointerup', end);
    card.addEventListener('pointercancel', end);
  });
}
