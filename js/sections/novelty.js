/* =========================================================
   SECTION 09 — BEYOND A TRADITIONAL INSOLE
   7 thẻ chồng lên nhau khi cuộn (thẻ trước thu nhỏ, tối dần, lùi ra sau);
   số thứ tự lật 3D; hình minh họa tự vẽ nét; khối "hai miếng lót vs một đế nền".
   ========================================================= */
const { gsap } = window;

export function initNovelty({ reduced }) {
  const sec = document.querySelector('.novelty');
  if (!sec) return;
  const cards = [...sec.querySelectorAll('.ncard')];
  cards.forEach((c, i) => c.style.setProperty('--i', i));

  if (!reduced) {
    cards.forEach((card, i) => {
      const trigger = { trigger: card, start: 'top 78%', once: true };
      gsap.from(card.querySelector('.ncard__num'), {
        rotationX: -100, yPercent: 30, opacity: 0, transformOrigin: '50% 100%', transformPerspective: 900,
        duration: 1.4, ease: 'expo.out', scrollTrigger: trigger,
      });
      gsap.from(card.querySelectorAll('.ncard__title, .ncard__body > p, .ncard__grid li'), {
        y: 34, opacity: 0, duration: 1, ease: 'climaOut', stagger: 0.07, delay: 0.1, scrollTrigger: trigger,
      });
      const art = card.querySelectorAll('.ncard__art path, .ncard__art circle');
      if (art.length) gsap.from(art, { drawSVG: '0%', duration: 1.6, ease: 'power2.inOut', stagger: 0.08, delay: 0.2, scrollTrigger: trigger });

      // Thẻ phía sau lùi lại khi thẻ kế tiếp trượt lên phủ
      const next = cards[i + 1];
      if (next && !matchMedia('(pointer: coarse)').matches) { // điện thoại: chỉ xếp chồng, không co giãn (nhẹ hơn)
        gsap.to(card, {
          scale: 0.9, '--dim': 0.28, ease: 'none',
          scrollTrigger: { trigger: next, start: 'top bottom', end: 'top 30%', scrub: true },
        });
      }
    });
  }

  initTwoVs(sec, reduced);
}

function initTwoVs(sec, reduced) {
  const box = sec.querySelector('.twovs');
  if (!box) return;
  const layers = box.querySelectorAll('.twovs__stack .sole');
  const [air, dry] = box.querySelectorAll('.twovs__swap .sole');
  gsap.set(dry, { opacity: 0 });
  if (reduced) return;

  gsap.from(layers, {
    y: -60, opacity: 0, duration: 0.9, ease: 'back.out(1.6)', stagger: 0.07,
    scrollTrigger: { trigger: box, start: 'top 75%', once: true },
  });
  gsap.from(box.querySelectorAll('.twovs__text > *'), {
    y: 30, opacity: 0, duration: 1, ease: 'climaOut', stagger: 0.07,
    scrollTrigger: { trigger: box, start: 'top 78%', once: true },
  });

  // Vòng lặp: lớp AIR trượt ra, lớp DRY trượt vào — cùng một đế nền
  const swap = gsap.timeline({ repeat: -1, repeatDelay: 1.4, paused: true, defaults: { duration: 0.8, ease: 'expo.inOut' } });
  swap
    .to(air, { x: -70, opacity: 0 })
    .fromTo(dry, { x: 70, opacity: 0 }, { x: 0, opacity: 1 }, '<0.15')
    .to({}, { duration: 1.4 })
    .to(dry, { x: -70, opacity: 0 })
    .fromTo(air, { x: 70, opacity: 0 }, { x: 0, opacity: 1 }, '<0.15');
  const io = new IntersectionObserver(([e]) => (e.isIntersecting ? swap.play() : swap.pause()));
  io.observe(box);
}
