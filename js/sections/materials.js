/* =========================================================
   SECTION 07 — MATERIAL LIBRARY
   Cuộn dọc → trượt ngang qua 3 tấm vật liệu; mỗi tấm có cảnh 3D (sợi xơ dừa, phân tử
   cellulose, sợi cotton) và thẻ lật 180° sang mặt khoa học.
   ========================================================= */
import { supportsWebGL } from '../utils.js';
import { whenNear } from './loader.js';

const { gsap, ScrollTrigger } = window;

export function initMaterials({ reduced }) {
  const sec = document.querySelector('.materials');
  if (!sec) return;
  const pin = sec.querySelector('.materials__pin');
  const track = sec.querySelector('.materials__track');
  const mobile = window.matchMedia('(max-width: 760px)').matches;

  // Thẻ lật
  sec.querySelectorAll('[data-flip]').forEach((btn) => btn.addEventListener('click', () => {
    const mat = btn.closest('.mat');
    const flipped = mat.classList.toggle('is-flipped');
    mat.querySelector('.mat__face--front [data-flip]')?.setAttribute('aria-expanded', String(flipped));
    mat.querySelector(flipped ? '.mat__face--back [data-flip]' : '.mat__face--front [data-flip]')?.focus({ preventScroll: true });
  }));

  // Trượt ngang theo thanh cuộn (máy tính / máy tính bảng)
  if (!reduced && !mobile) {
    const dist = () => Math.max(0, track.scrollWidth - window.innerWidth);
    gsap.to(track, {
      x: () => -dist(),
      ease: 'none',
      scrollTrigger: {
        trigger: pin, start: 'top top', end: () => `+=${dist()}`, pin: true, scrub: 0.6,
        anticipatePin: 1, invalidateOnRefresh: true,
      },
    });
  }
  if (!reduced) {
    gsap.from(sec.querySelectorAll('.mat'), {
      y: 80, opacity: 0, rotationY: mobile ? 0 : -12, transformPerspective: 1200, duration: 1.2, ease: 'climaOut', stagger: 0.1,
      scrollTrigger: { trigger: sec, start: 'top 70%', once: true },
    });
  }

  // Cảnh 3D — nạp khi tới gần, chỉ chạy khi tấm đang hiện trên màn hình
  if (!supportsWebGL()) return;
  whenNear(sec, async () => {
    let fibers;
    let mol;
    try {
      [fibers, mol] = await Promise.all([import('../three/fibers.js'), import('../three/molecule.js')]);
    } catch (err) {
      console.warn('[CLIMASOLE] Không nạp được cảnh 3D vật liệu.', err);
      return;
    }
    const legend = sec.querySelector('[data-legend-molecule]');
    if (legend) {
      legend.innerHTML = mol.MOLECULE_LEGEND.map((l) => `<li><i class="${l.key === 'hbond' ? 'is-dash' : ''}" style="${l.key === 'hbond' ? `color:${l.color}` : `background:${l.color}`}"></i>${l.label}</li>`).join('');
    }
    const scenes = [];
    sec.querySelectorAll('[data-scene]').forEach((el) => {
      const kind = el.dataset.scene;
      try {
        const scene = kind === 'cellulose'
          ? mol.createMoleculeScene(el, { reducedMotion: reduced })
          : fibers.createFiberScene(el, { preset: kind, reducedMotion: reduced, flow: matchMedia('(pointer: coarse)').matches ? 0.4 : 0.7 });
        if (kind === 'cellulose') scene.setBonding?.(0.8);
        scene.setActive(false);
        scenes.push({ el, scene, visible: false });
      } catch (err) {
        console.warn('[CLIMASOLE] Lỗi cảnh 3D', kind, err);
      }
    });
    const io = new IntersectionObserver((entries) => entries.forEach((en) => {
      const item = scenes.find((s) => s.el === en.target);
      if (!item) return;
      item.visible = en.isIntersecting;
      item.scene.setActive(en.isIntersecting);
    }), { rootMargin: '60px' });
    scenes.forEach((s) => io.observe(s.el));
    // Điện thoại: vẽ cảnh vật liệu 30 khung/giây (đủ mượt cho chuyển động chậm, nhẹ gấp đôi)
    const coarse = matchMedia('(pointer: coarse)').matches;
    let acc = 0;
    let skip = false;
    gsap.ticker.add((time, deltaMs) => {
      acc += deltaMs;
      skip = !skip;
      if (coarse && skip) return;
      const d = Math.min(acc / 1000, 0.05);
      acc = 0;
      for (const s of scenes) if (s.visible) s.scene.tick(d, time);
    });
  }, '900px');
}
