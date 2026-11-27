/* SECTION 08 — HOW IT WORKS: ghim màn hình, tiến trình cuộn chạy qua 6 bước (thành phần howto). */
import { loadComponent, whenNear } from './loader.js';

const { ScrollTrigger } = window;

export function initHowTo({ reduced }) {
  const sec = document.querySelector('.howto');
  if (!sec) return;
  const pin = sec.querySelector('.howto__pin');
  const box = sec.querySelector('[data-howto]');
  let comp = null;
  let progress = 0;
  let active = false;

  whenNear(sec, async () => {
    try {
      const { mountHowTo } = await loadComponent('howto');
      const host = document.createElement('div');
      host.dataset.howtoHost = '';
      box.appendChild(host);
      comp = mountHowTo(host, { reducedMotion: reduced });
      box.classList.add('is-mounted');
      comp.setProgress(progress);
      if (!reduced) comp.setActive?.(active);
    } catch (err) {
      console.warn('[CLIMASOLE] Chưa nạp được chuỗi 6 bước, giữ danh sách chữ.', err);
    }
  });

  if (reduced) return;
  ScrollTrigger.create({
    trigger: pin,
    start: 'top top',
    end: () => `+=${window.innerHeight * 3}`,
    pin: true,
    anticipatePin: 1,
    invalidateOnRefresh: true,
    onUpdate: (self) => { progress = self.progress; comp?.setProgress(progress); },
    onToggle: (self) => { active = self.isActive; comp?.setActive?.(active); },
  });
}
