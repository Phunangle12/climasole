/* =========================================================
   SECTION 02 — ONE CITY, TWO SEASONS  ·  SECTION 03 — THE PROBLEM
   ========================================================= */
import { loadComponent, whenNear } from './loader.js';
import { onVisibilityChange } from '../utils.js';

const { gsap, ScrollTrigger, SplitText } = window;

export function initStory({ reduced }) {
  const sec = document.querySelector('.story');
  if (!sec) return;

  // Câu hỏi sáng dần từng chữ theo thanh cuộn (hiệu ứng "đọc cùng người xem")
  const q = sec.querySelector('[data-scrub-words]');
  if (q && !reduced) {
    SplitText.create(q, {
      type: 'words',
      wordsClass: 'word',
      autoSplit: true,
      onSplit: (self) => gsap.fromTo(self.words, { opacity: 0.13 }, {
        opacity: 1, ease: 'none', stagger: 0.1,
        scrollTrigger: { trigger: q, start: 'top 82%', end: 'bottom 42%', scrub: true },
      }),
    });
  }

  // Cảnh hai mùa (thành phần seasons) — ghim màn hình, cuộn để chuyển từ nắng sang mưa
  const box = sec.querySelector('[data-seasons]');
  let scene = null;
  let progress = 0;
  let visible = false;
  whenNear(box, async () => {
    try {
      const { mountSeasons } = await loadComponent('seasons');
      const host = document.createElement('div');
      host.dataset.seasonsHost = '';
      box.appendChild(host);
      scene = mountSeasons(host, { reducedMotion: reduced });
      box.classList.add('is-mounted');
      scene.setProgress(progress);
      scene.setActive?.(visible);
    } catch (err) {
      console.warn('[CLIMASOLE] Chưa nạp được cảnh hai mùa, giữ bản chữ.', err);
    }
  });
  onVisibilityChange(box, (v) => { visible = v; scene?.setActive?.(v); });
  if (!reduced) {
    ScrollTrigger.create({
      trigger: box,
      start: 'top top',
      end: () => `+=${window.innerHeight * 1.6}`,
      pin: true,
      anticipatePin: 1,
      invalidateOnRefresh: true,
      onUpdate: (self) => { progress = self.progress; scene?.setProgress(progress); },
    });
  }
}

export function initProblem({ reduced }) {
  const sec = document.querySelector('.problem');
  if (!sec) return;

  const diagramEl = sec.querySelector('[data-diagram="microclimate"]');
  whenNear(sec, async () => {
    try {
      const { mountMicroclimate } = await import('../diagrams/microclimate.js');
      mountMicroclimate(diagramEl, { reducedMotion: reduced });
    } catch { /* phần chữ vẫn đầy đủ */ }
  });

  if (reduced) return;
  gsap.from(sec.querySelectorAll('.factors li'), {
    x: -40, opacity: 0, duration: 0.9, ease: 'climaOut', stagger: 0.08,
    scrollTrigger: { trigger: sec.querySelector('.factors'), start: 'top 82%', once: true },
  });

  // "Mùi khó chịu" bị gạch đi, "điều kiện bên trong giày" được tô sáng
  const quote = sec.querySelector('.problem__quote');
  const strike = quote.querySelector('.strike');
  const hl = quote.querySelector('.hl');
  gsap.set(strike, { '--s': 0 });
  gsap.set(hl, { '--hl': '0%' });
  gsap.timeline({ scrollTrigger: { trigger: quote, start: 'top 75%', once: true } })
    .from(quote, { y: 50, opacity: 0, duration: 1, ease: 'climaOut' })
    .to(strike, { '--s': 1, duration: 0.7, ease: 'power2.inOut' }, 0.6)
    .to(hl, { '--hl': '100%', duration: 0.9, ease: 'power3.inOut' }, 1.1)
    .from(sec.querySelector('.problem__answer'), { y: 24, opacity: 0, duration: 0.9, ease: 'climaOut' }, 1.3);
}
