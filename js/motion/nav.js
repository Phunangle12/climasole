/* Menu: cuộn mượt tới mục, thanh tiến trình hình miếng lót, ẩn khi cuộn xuống,
   menu điện thoại mở bằng màn tròn loang. */
const { gsap, ScrollTrigger } = window;

export function initNav({ scroller, reduced }) {
  const nav = document.querySelector('[data-nav]');
  const burger = nav.querySelector('.nav__burger');
  const menu = document.getElementById('menu');
  const links = [...nav.querySelectorAll('[data-nav-link]')];
  let menuOpen = false;

  // --- Cuộn tới mục khi bấm liên kết nội bộ
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const id = a.getAttribute('href');
    const target = id.length > 1 && document.querySelector(id);
    if (!target) return;
    e.preventDefault();
    const go = () => scroller.scrollTo(target, { duration: 1.6, easing: (t) => 1 - Math.pow(1 - t, 4) });
    if (menuOpen) closeMenu().then(go); else go();
  });

  // --- Tiến trình đọc trang: đường viền miếng lót tự đầy dần
  const progress = nav.querySelector('.nav__mark-progress');
  gsap.set(progress, { drawSVG: '0%' });
  ScrollTrigger.create({
    start: 0,
    end: 'max',
    onUpdate(self) {
      gsap.set(progress, { drawSVG: `${(self.progress * 100).toFixed(2)}%` });
      const y = self.scroll();
      nav.classList.toggle('is-scrolled', y > 40);
      nav.classList.toggle('is-hidden', !menuOpen && self.direction === 1 && y > window.innerHeight * 0.7);
    },
  });

  // --- Mục đang xem
  links.forEach((link) => {
    const section = document.querySelector(link.getAttribute('href'));
    if (!section) return;
    ScrollTrigger.create({
      trigger: section,
      start: 'top 50%',
      end: 'bottom 50%',
      onToggle(self) {
        if (!self.isActive) return;
        links.forEach((l) => l.classList.toggle('is-active', l === link));
      },
    });
  });

  // --- Menu điện thoại
  const menuLinks = menu.querySelectorAll('.menu__links a');
  const origin = () => {
    const r = burger.getBoundingClientRect();
    return `${r.left + r.width / 2}px ${r.top + r.height / 2}px`;
  };
  function openMenu() {
    menuOpen = true;
    menu.hidden = false;
    burger.setAttribute('aria-expanded', 'true');
    document.documentElement.classList.add('menu-open');
    scroller.stop();
    if (reduced) return;
    gsap.fromTo(menu, { clipPath: `circle(0% at ${origin()})` }, { clipPath: `circle(150% at ${origin()})`, duration: 0.9, ease: 'expo.inOut' });
    gsap.fromTo(menuLinks, { yPercent: 110, rotation: 4 }, { yPercent: 0, rotation: 0, duration: 0.9, ease: 'expo.out', stagger: 0.045, delay: 0.25 });
  }
  function closeMenu() {
    menuOpen = false;
    burger.setAttribute('aria-expanded', 'false');
    document.documentElement.classList.remove('menu-open');
    scroller.start();
    if (reduced) { menu.hidden = true; return Promise.resolve(); }
    return new Promise((resolve) => {
      gsap.to(menu, {
        clipPath: `circle(0% at ${origin()})`, duration: 0.7, ease: 'expo.inOut',
        onComplete: () => { menu.hidden = true; resolve(); },
      });
    });
  }
  burger.addEventListener('click', () => (menuOpen ? closeMenu() : openMenu()));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menuOpen) closeMenu(); });
}
