/* Màn chờ: đường viền miếng lót tự vẽ → 3 lớp khớp vào nhau → màn tách đôi mở ra Hero.
   Chỉ chạy đầy đủ ở lần vào đầu tiên trong phiên; lần sau rút gọn. */
const { gsap } = window;
const KEY = 'climasole:intro-seen';

const waitFonts = (timeout = 2500) =>
  Promise.race([document.fonts?.ready ?? Promise.resolve(), new Promise((r) => setTimeout(r, timeout))]);

export function runPreloader({ reduced }) {
  const el = document.querySelector('.preloader');
  if (!el) return Promise.resolve();
  if (reduced) {
    el.remove();
    return waitFonts(800);
  }

  let seen = false;
  try { seen = sessionStorage.getItem(KEY) === '1'; sessionStorage.setItem(KEY, '1'); } catch { /* chế độ riêng tư */ }

  const layers = el.querySelectorAll('.preloader__layer'); // [lớp đáy, lớp giữa, lớp trên]
  const brand = el.querySelector('.preloader__brand span');
  const tag = el.querySelector('.preloader__tag');
  const count = el.querySelector('[data-count]');
  const countWrap = el.querySelector('.preloader__count');
  const inner = el.querySelector('.preloader__inner');
  const halves = el.querySelectorAll('.preloader__half');
  const fills = ['#8D928E', '#9DC58B', '#EAD9BC'];

  return new Promise((resolve) => {
    const speed = seen ? 2.4 : 1;
    const counter = { v: 0 };
    const fontsReady = waitFonts();

    gsap.set(layers, { drawSVG: '0%' });
    gsap.set(brand, { yPercent: 110 });
    gsap.set(tag, { opacity: 0, y: 10 });

    const intro = gsap.timeline({ defaults: { ease: 'power3.inOut' } }).timeScale(speed);
    intro
      .to([...layers].reverse(), { drawSVG: '100%', duration: 1.1, stagger: 0.14 }, 0)
      .to(brand, { yPercent: 0, duration: 0.9, ease: 'expo.out' }, 0.35)
      .to(tag, { opacity: 0.8, y: 0, duration: 0.7, ease: 'power2.out' }, 0.6)
      .to(counter, {
        v: 100, duration: 1.4, ease: 'power2.inOut',
        onUpdate: () => { count.textContent = Math.round(counter.v); },
      }, 0);

    Promise.all([fontsReady, new Promise((r) => intro.eventCallback('onComplete', r))]).then(() => {
      const out = gsap.timeline({ onComplete: () => el.remove() }).timeScale(seen ? 1.6 : 1);
      out
        // Ba lớp khớp lại thành một miếng lót hoàn chỉnh
        .to(layers, { fill: (i) => fills[i], fillOpacity: 1, duration: 0.45, ease: 'power2.out', stagger: 0.06 }, 0)
        .to(layers[0], { y: 22, duration: 0.6, ease: 'back.inOut(1.6)' }, 0.1)
        .to(layers[1], { y: 11, duration: 0.6, ease: 'back.inOut(1.6)' }, 0.1)
        .to(countWrap, { yPercent: 60, opacity: 0, duration: 0.5, ease: 'power3.in' }, 0.1)
        .to(inner, { scale: 0.86, opacity: 0, duration: 0.6, ease: 'power3.in' }, 0.55)
        .add(() => resolve(), 0.85)
        .to(halves[0], { xPercent: -101, duration: 1.15, ease: 'expo.inOut' }, 0.8)
        .to(halves[1], { xPercent: 101, duration: 1.15, ease: 'expo.inOut' }, 0.8);
    });
  });
}
