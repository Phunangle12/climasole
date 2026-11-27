/* Chữ trồi lên khỏi mặt nạ và lật nhẹ theo chiều sâu khi cuộn tới.
   Đoạn văn chỉ tách theo DÒNG (an toàn cho dấu tiếng Việt). */
const { gsap, SplitText } = window;

export function initTextReveals({ reduced }) {
  document.querySelectorAll('[data-split="lines"]').forEach((el) => {
    if (reduced) {
      gsap.from(el, { opacity: 0, duration: 0.6, scrollTrigger: { trigger: el, start: 'top 88%', once: true } });
      return;
    }
    SplitText.create(el, {
      type: 'lines',
      mask: 'lines',
      linesClass: 'split-line',
      autoSplit: true,
      onSplit(self) {
        return gsap.from(self.lines, {
          yPercent: 115,
          rotationX: -55,
          transformOrigin: '50% 0%',
          transformPerspective: 700,
          duration: 1.2,
          ease: 'climaOut',
          stagger: 0.09,
          scrollTrigger: { trigger: el, start: 'top 87%', once: true },
        });
      },
    });
  });

  document.querySelectorAll('[data-reveal]').forEach((el) => {
    gsap.from(el, {
      y: reduced ? 0 : 40,
      opacity: 0,
      duration: reduced ? 0.5 : 1,
      ease: 'climaOut',
      scrollTrigger: { trigger: el, start: 'top 88%', once: true },
    });
  });
}
