/* =========================================================
   SECTION 06 — SWITCH YOUR MODE (phải thực sự hoạt động)
   Công tắc: mặt trời biến hình thành chiếc ô · nền mới loang tròn từ công tắc ·
   lớp giữa trượt ra, lớp mới trượt vào (đế nền đứng yên) · luồng khí / giọt nước ·
   nội dung khoa học đổi theo chế độ.
   ========================================================= */
import { state, setMode, onModeChange } from '../state.js';
import { buildRays } from './decor.js';

const { gsap } = window;
const UMBRELLA = 'M2.6 12.6a9.4 9.4 0 0 1 18.8 0c-1.6-1.2-3.1-1.2-4.7 0c-1.6-1.2-3.1-1.2-4.7 0c-1.6-1.2-3.1-1.2-4.7 0c-1.6-1.2-3.1-1.2-4.7 0zM12 12.6v6.3a2.3 2.3 0 0 1-4.6 0M12 2.2v1';

export function initModes({ stage, reduced }) {
  const sec = document.querySelector('.modes');
  const anchor = sec.querySelector('[data-insole-anchor="modes"]');
  const knob = sec.querySelector('.mode-switch__knob');
  const icon = knob.querySelector('[data-morph]');
  const SUN = icon.getAttribute('d');
  const btns = [...sec.querySelectorAll('[data-mode-btn]')];
  const panels = Object.fromEntries([...sec.querySelectorAll('[data-panel]')].map((p) => [p.dataset.panel, p]));
  const strips = Object.fromEntries([...sec.querySelectorAll('[data-strip]')].map((s) => [s.dataset.strip, s]));
  const bgDry = sec.querySelector('.modes__bg--dry');
  const poster = anchor.querySelector('.insole-poster');
  buildRays(sec.querySelector('[data-rays]'), 30);

  stage.registerAnchor(anchor, ({ rect, time }) => ({
    cx: rect.left + rect.width * 0.5,
    cy: rect.top + rect.height * 0.52 + (reduced ? 0 : Math.sin(time * 0.8) * 6),
    size: Math.min(rect.width * 0.95, rect.height * 1.45),
    tilt: 0.74,
    roll: -0.06,
    yaw: -0.24 + (reduced ? 0 : Math.sin(time * 0.4) * 0.12),
    spin: -0.32,
    explode: 0.3,
    peel: 1,
    fx: 1,
  }), { reach: 0.4 });

  // Trạng thái ban đầu
  panels[state.mode].classList.add('is-current');
  strips[state.mode].classList.add('is-current');
  if (!reduced) {
    gsap.to(sec.querySelector('.modes__rays'), { rotation: 360, transformOrigin: '50% 50%', duration: 140, repeat: -1, ease: 'none' });
    gsap.from(sec.querySelector('.mode-switch'), {
      scale: 0.7, opacity: 0, rotationX: -40, transformPerspective: 800, duration: 1.2, ease: 'back.out(1.6)',
      scrollTrigger: { trigger: sec.querySelector('.mode-switch'), start: 'top 88%', once: true },
    });
    gsap.from(panels[state.mode].querySelectorAll('[data-panel-item]'), {
      y: 40, opacity: 0, duration: 1, ease: 'climaOut', stagger: 0.07,
      scrollTrigger: { trigger: sec.querySelector('.modes__panels'), start: 'top 80%', once: true },
    });
  }

  // --- Sơ đồ khoa học (module riêng, nạp khi dải nội dung vào màn hình)
  const mounted = {};
  const DIAGRAMS = {
    air: ['../diagrams/air-exchange.js', 'mountAirExchange', '[data-diagram="air-exchange"]'],
    dry: ['../diagrams/moisture-stages.js', 'mountMoistureStages', '[data-diagram="moisture-stages"]'],
  };
  async function mountDiagram(mode) {
    if (mounted[mode]) return;
    mounted[mode] = true;
    const [path, fn, sel] = DIAGRAMS[mode];
    try {
      const mod = await import(path);
      mod[fn](strips[mode].querySelector(sel), { reducedMotion: reduced });
    } catch {
      /* sơ đồ chưa sẵn sàng — phần chữ vẫn đầy đủ */
    }
  }
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) { mountDiagram(state.mode); io.disconnect(); }
  }, { rootMargin: '200px' });
  io.observe(sec.querySelector('.modes__strips'));

  // --- Chuyển chế độ
  function swapContent(from, to, items) {
    const out = from.querySelectorAll(items);
    const inn = to.querySelectorAll(items);
    gsap.killTweensOf([...out, ...inn]);
    to.classList.add('is-current');
    if (reduced) {
      from.classList.remove('is-current');
      gsap.set(inn, { clearProps: 'all' });
      return;
    }
    gsap.to(out, {
      y: -26, opacity: 0, duration: 0.35, ease: 'power2.in', stagger: 0.025,
      onComplete: () => { from.classList.remove('is-current'); gsap.set(out, { clearProps: 'all' }); },
    });
    gsap.fromTo(inn, { y: 44, rotationX: -38, opacity: 0, transformPerspective: 800, transformOrigin: '50% 0%' },
      { y: 0, rotationX: 0, opacity: 1, duration: 0.95, ease: 'climaOut', stagger: 0.06, delay: 0.28 });
  }

  function apply(mode) {
    const prev = mode === 'dry' ? 'air' : 'dry';
    sec.dataset.mode = mode;
    btns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modeBtn === mode)));
    stage.setMode(mode);

    const dur = reduced ? 0 : 1;
    gsap.to(knob, { xPercent: mode === 'dry' ? 100 : 0, duration: 0.85 * dur, ease: 'expo.inOut' });
    gsap.to(icon, { morphSVG: mode === 'dry' ? UMBRELLA : SUN, duration: 0.9 * dur, ease: 'expo.inOut' });
    gsap.fromTo(icon, { rotation: 0 }, { rotation: mode === 'dry' ? -360 : 360, transformOrigin: '50% 50%', duration: 0.9 * dur, ease: 'expo.inOut' });
    gsap.to(icon, { stroke: mode === 'dry' ? '#76B6C9' : '#EBC64B', duration: 0.6 * dur });

    // Nền mới loang tròn từ tâm công tắc
    const s = sec.getBoundingClientRect();
    const k = btns.find((b) => b.dataset.modeBtn === mode).getBoundingClientRect(); // nơi công tắc dừng lại
    const x = k.left + k.width / 2 - s.left;
    const y = k.top + k.height / 2 - s.top;
    const R = Math.hypot(Math.max(x, s.width - x), Math.max(y, s.height - y)) + 40;
    gsap.killTweensOf(bgDry);
    if (mode === 'dry') {
      gsap.fromTo(bgDry, { clipPath: `circle(0px at ${x}px ${y}px)` }, { clipPath: `circle(${R}px at ${x}px ${y}px)`, duration: 1.25 * dur, ease: 'expo.inOut' });
    } else {
      gsap.fromTo(bgDry, { clipPath: `circle(${R}px at ${x}px ${y}px)` }, { clipPath: `circle(0px at ${x}px ${y}px)`, duration: 1.1 * dur, ease: 'expo.inOut' });
    }

    // Hình tĩnh dự phòng (máy không chạy 3D)
    if (!stage.ready && poster) {
      gsap.to(poster, {
        opacity: 0, duration: 0.25 * dur,
        onComplete: () => { poster.src = poster.dataset[mode === 'dry' ? 'posterDry' : 'posterAir']; gsap.to(poster, { opacity: 1, duration: 0.4 * dur }); },
      });
    }

    swapContent(panels[prev], panels[mode], '[data-panel-item]');
    swapContent(strips[prev], strips[mode], ':scope > *');
    mountDiagram(mode);
  }

  btns.forEach((b) => b.addEventListener('click', () => setMode(b.dataset.modeBtn, 'switch')));
  sec.querySelector('.mode-switch').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { setMode('dry', 'switch'); btns[1].focus(); }
    if (e.key === 'ArrowLeft') { setMode('air', 'switch'); btns[0].focus(); }
  });
  onModeChange((mode) => apply(mode));
}
