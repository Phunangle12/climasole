/* =========================================================
   SECTION 13 — DIGITAL HANDBOOK
   Cuốn cẩm nang 3D mở bìa theo thanh cuộn · nút đọc flipbook (Heyzine nếu có link,
   không thì mở PDF) · nút tải PDF. Link chỉnh trong js/config.js.
   ========================================================= */
import { CONFIG } from '../config.js';
import { loadComponent, whenNear } from './loader.js';

const { gsap, ScrollTrigger } = window;

export function initHandbook({ reduced, scroller }) {
  const sec = document.querySelector('.handbook');
  if (!sec) return;
  const bookBox = sec.querySelector('[data-handbook]');
  const openBtn = sec.querySelector('[data-flipbook-open]');
  const pdfLink = sec.querySelector('[data-pdf-link]');
  const modal = sec.querySelector('.flipbook-modal');
  const frame = modal.querySelector('.flipbook-modal__frame');
  pdfLink.href = CONFIG.pdfUrl;

  // --- Cuốn sách 3D
  let book = null;
  let progress = 0;
  whenNear(sec, async () => {
    try {
      const { mountHandbookBook } = await loadComponent('handbook-book');
      const host = document.createElement('div');
      host.dataset.handbookHost = '';
      bookBox.appendChild(host);
      book = mountHandbookBook(host, { reducedMotion: reduced });
      bookBox.classList.add('is-mounted');
      book.setProgress(progress);
    } catch (err) {
      console.warn('[CLIMASOLE] Chưa nạp được cuốn sách 3D, giữ ảnh tĩnh.', err);
    }
  });
  if (!reduced) {
    ScrollTrigger.create({
      trigger: sec,
      start: 'top 75%',
      end: 'center 45%',
      onUpdate: (self) => { progress = self.progress; book?.setProgress(progress); },
    });
    gsap.from(sec.querySelectorAll('.handbook__facts li, .handbook__actions > *'), {
      y: 26, opacity: 0, duration: 1, ease: 'climaOut', stagger: 0.07,
      scrollTrigger: { trigger: sec, start: 'top 55%', once: true },
    });
  }

  // --- Đọc flipbook trực tuyến
  const close = () => {
    modal.hidden = true;
    scroller.start();
    openBtn.focus();
  };
  openBtn.addEventListener('click', () => {
    if (!CONFIG.heyzineUrl) {
      window.open(CONFIG.pdfUrl, '_blank', 'noopener');
      return;
    }
    if (!frame.firstChild) {
      const iframe = document.createElement('iframe');
      iframe.src = CONFIG.heyzineUrl;
      iframe.title = 'Flipbook CLIMASOLE';
      iframe.allowFullscreen = true;
      iframe.loading = 'lazy';
      frame.appendChild(iframe);
    }
    modal.hidden = false;
    scroller.stop();
    if (!reduced) gsap.fromTo(modal, { clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(150% at 50% 50%)', duration: 0.9, ease: 'expo.inOut' });
    modal.querySelector('[data-flipbook-close]').focus();
  });
  modal.querySelector('[data-flipbook-close]').addEventListener('click', close);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) close(); });
}
