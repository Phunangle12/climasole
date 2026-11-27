/* Cuộn mượt có quán tính (Lenis) đồng bộ với GSAP ScrollTrigger trong MỘT vòng lặp khung hình. */
const { gsap, ScrollTrigger } = window;

export function initSmoothScroll({ reduced }) {
  ScrollTrigger.config({ ignoreMobileResize: true });

  const Lenis = globalThis.Lenis;
  if (reduced || !Lenis) {
    // Không cuộn mượt: trả về giao diện tối thiểu để các module khác dùng chung.
    return {
      native: true,
      scrollTo(target) {
        const el = typeof target === 'string' ? document.querySelector(target) : target;
        el?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
      },
      stop() { document.documentElement.style.overflow = 'hidden'; },
      start() { document.documentElement.style.overflow = ''; },
      on() {},
    };
  }

  const lenis = new Lenis({
    lerp: 0.085,
    smoothWheel: true,
    syncTouch: false, // điện thoại giữ cuộn chạm gốc của hệ điều hành
    autoRaf: false,
  });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
  return lenis;
}
