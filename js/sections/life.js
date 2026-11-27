/* =========================================================
   SECTION 11 — DESIGNED FOR A LONGER LIFE
   Ghim màn hình; tiến trình cuộn quay vòng tròn vòng đời (thành phần lifecycle).
   ========================================================= */
import { loadComponent, whenNear } from './loader.js';

const { gsap, ScrollTrigger } = window;

export function initLife({ reduced }) {
  const sec = document.querySelector('.life');
  if (!sec) return;
  const ringBox = sec.querySelector('[data-lifecycle]');
  let ring = null;
  let progress = 0;
  let active = false; // đoạn ghim đang hiện trên màn hình

  whenNear(sec, async () => {
    try {
      const { mountLifecycle } = await loadComponent('lifecycle');
      const host = document.createElement('div');
      host.dataset.lifecycleHost = '';
      ringBox.appendChild(host);
      ring = mountLifecycle(host, { reducedMotion: reduced });
      ringBox.classList.add('is-mounted');
      ring.setProgress(progress);
      if (!reduced) ring.setActive?.(active); // thành phần tự chạy khi gắn — tắt nếu chưa tới
      if (!reduced) gsap.from(host, { scale: 0.85, opacity: 0, rotation: -25, duration: 1.4, ease: 'expo.out' });
    } catch (err) {
      console.warn('[CLIMASOLE] Chưa nạp được vòng đời, giữ danh sách chữ.', err);
    }
  });

  gsap.from(sec.querySelectorAll('.levels li'), {
    x: -30, opacity: 0, duration: 1, ease: 'climaOut', stagger: 0.1,
    scrollTrigger: { trigger: sec, start: 'top 60%', once: true },
  });
  gsap.from(sec.querySelector('.life__quote'), {
    opacity: 0, y: 20, duration: 1.2, ease: 'climaOut',
    scrollTrigger: { trigger: sec, start: 'top 55%', once: true },
  });

  if (reduced) return;
  ScrollTrigger.create({
    trigger: sec,
    start: 'top top',
    end: () => `+=${window.innerHeight * 1.8}`,
    pin: true,
    anticipatePin: 1,
    invalidateOnRefresh: true,
    onUpdate: (self) => { progress = self.progress; ring?.setProgress(progress); },
    onToggle: (self) => { active = self.isActive; ring?.setActive?.(active); },
  });
}
