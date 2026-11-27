/* =========================================================
   SECTION 04 — MEET CLIMASOLE  ·  SECTION 15 — FINAL MESSAGE
   Hai neo 3D mới: các lớp "ráp lại" khi cuộn (Meet) và miếng lót hoàn chỉnh xoay chậm (Final).
   ========================================================= */
import { createOdometer } from '../motion/odometer.js';
import { easeInOutCubic } from './decor.js';

const { gsap, ScrollTrigger } = window;

export function initMeet({ stage, reduced }) {
  const sec = document.querySelector('.meet');
  if (!sec) return;
  const anchor = sec.querySelector('[data-insole-anchor="meet"]');
  const prog = { p: reduced ? 1 : 0 };

  ScrollTrigger.create({
    trigger: sec, start: 'top 80%', end: 'center 45%',
    onUpdate: (self) => { if (!reduced) prog.p = self.progress; },
  });
  stage.registerAnchor(anchor, ({ rect, time, pointer }) => {
    const t = reduced ? 0 : time;
    const e = 1 - easeInOutCubic(prog.p); // 1 = các lớp còn tách xa, 0 = đã ráp hoàn chỉnh
    return {
      cx: rect.left + rect.width * 0.5 + pointer.x * 10,
      cy: rect.top + rect.height * 0.5 + Math.sin(t * 0.8) * 6,
      size: Math.min(rect.width * 0.95, rect.height * 1.5),
      tilt: 0.9 - e * 0.3,
      roll: 0.22,
      yaw: Math.sin(t * 0.4) * 0.22 + pointer.x * 0.25,
      spin: -0.2 + e * 1.3,
      explode: 0.1 + e * 1.05,
      fx: 0,
    };
  }, { reach: 0.5 });

  // CLIMATE + SOLE → CLIMASOLE: chữ "TE" rơi đi, hai từ ghép lại
  const drop = sec.querySelector('.meet__drop');
  const wordB = sec.querySelector('.meet__word--b');
  const labels = sec.querySelectorAll('.meet__word small');
  if (!reduced) {
    gsap.timeline({ scrollTrigger: { trigger: sec.querySelector('.meet__name'), start: 'top 78%', once: true } })
      .from(sec.querySelectorAll('.meet__word'), { yPercent: 60, opacity: 0, rotationX: -60, transformPerspective: 800, duration: 1.1, ease: 'climaOut', stagger: 0.12 })
      .from(labels, { opacity: 0, y: 10, duration: 0.6, stagger: 0.1 }, 0.5)
      .to(drop, { yPercent: 90, rotation: 18, opacity: 0, duration: 0.7, ease: 'power3.in' }, 1.6)
      .to(drop, { width: 0, duration: 0.6, ease: 'expo.inOut' }, 2.0)
      .to(wordB, { marginLeft: 0, duration: 0.6, ease: 'expo.inOut' }, 2.0)
      .to(labels, { opacity: 0, y: -8, duration: 0.5 }, 2.3);
  } else {
    gsap.set(drop, { width: 0, opacity: 0 });
    gsap.set(wordB, { marginLeft: 0 });
    gsap.set(labels, { opacity: 0 });
  }

  // 1 · 2 · 3 lăn như đồng hồ cơ
  const odos = [...sec.querySelectorAll('.meet__numbers [data-odo]')].map((el) => ({ odo: createOdometer(el, { reduced }), text: el.dataset.odo }));
  ScrollTrigger.create({
    trigger: sec.querySelector('.meet__numbers'), start: 'top 85%', once: true,
    onEnter: () => odos.forEach((o, i) => o.odo.set(o.text, { duration: 1.8, delay: i * 0.15 })),
  });
  if (!reduced) {
    gsap.from(sec.querySelectorAll('.meet__numbers li'), {
      y: 60, opacity: 0, rotationX: -30, transformPerspective: 900, duration: 1.1, ease: 'climaOut', stagger: 0.1,
      scrollTrigger: { trigger: sec.querySelector('.meet__numbers'), start: 'top 88%', once: true },
    });
    const photo = sec.querySelector('.meet__photo img');
    // clip-path cuộn tới đâu vẽ lại tới đó → rất nặng trên điện thoại; ở đó chỉ trượt + hiện dần
    if (matchMedia('(pointer: coarse)').matches) {
      gsap.from(photo, { y: 60, opacity: 0, duration: 1.1, ease: 'climaOut', scrollTrigger: { trigger: photo, start: 'top 90%', once: true } });
    } else gsap.fromTo(photo, { clipPath: 'inset(18% 18% 18% 18% round 24px)', scale: 1.08 }, {
      clipPath: 'inset(0% 0% 0% 0% round 24px)', scale: 1, ease: 'none',
      scrollTrigger: { trigger: photo, start: 'top 95%', end: 'center 55%', scrub: true },
    });
  }
}

export function initFinal({ stage, reduced }) {
  const sec = document.querySelector('.final');
  if (!sec) return;
  const anchor = sec.querySelector('[data-insole-anchor="final"]');
  stage.registerAnchor(anchor, ({ rect, time, pointer }) => {
    const t = reduced ? 0 : time;
    return {
      cx: rect.left + rect.width * 0.5,
      cy: rect.top + rect.height * 0.5 + Math.sin(t * 0.7) * 8,
      size: Math.min(rect.width * 0.95, rect.height * 1.4),
      tilt: 1.0 + pointer.y * 0.08,
      roll: -0.32,
      yaw: Math.sin(t * 0.3) * 0.5 + pointer.x * 0.3,
      spin: 0.1,
      explode: 0.12 + Math.sin(t * 0.6) * 0.04,
      fx: 0,
    };
  }, { reach: 0.45 });
}
