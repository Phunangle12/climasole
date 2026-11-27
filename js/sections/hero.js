/* =========================================================
   SECTION 01 — HERO
   Nền chia đôi nắng / mưa · chữ CLIMASOLE khổng lồ phía sau miếng lót 3D ·
   tia nắng xoay · mưa rơi · con dấu Concept Design xoay vòng.
   ========================================================= */
import { mulberry32, onVisibilityChange, isFinePointer, clamp } from '../utils.js';
import { setMode } from '../state.js';
import { buildRays } from './decor.js';

const { gsap, SplitText } = window;

function initRain(canvas, host, reduced) {
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(3);
  let w = 0;
  let h = 0;
  let drops = [];
  let running = !reduced;
  const resize = () => {
    // Thanh địa chỉ điện thoại ẩn/hiện cũng phát sự kiện resize → chỉ dựng lại khi kích thước thật đổi
    if (host.clientWidth === w && host.clientHeight === h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = host.clientWidth;
    h = host.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.round((w * h) / 9000);
    drops = Array.from({ length: count }, () => ({
      x: w * (0.35 + rand() * 0.8),
      y: rand() * h,
      len: 12 + rand() * 22,
      speed: 520 + rand() * 520,
      alpha: 0.25 + rand() * 0.4,
    }));
  };
  const draw = (dt) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = '#f5f1e6';
    ctx.lineWidth = 1.2;
    ctx.lineCap = 'round';
    for (const d of drops) {
      d.y += d.speed * dt;
      d.x -= d.speed * dt * 0.26;
      if (d.y > h + d.len) {
        d.y = -d.len;
        d.x = w * (0.35 + rand() * 0.8);
      }
      ctx.globalAlpha = d.alpha;
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x + d.len * 0.26, d.y - d.len);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };
  resize();
  window.addEventListener('resize', resize);
  if (reduced) { draw(0); return; }
  onVisibilityChange(host, (v) => { running = v; });
  gsap.ticker.add((t, deltaMs) => { if (running) draw(Math.min(deltaMs / 1000, 0.05)); });
}

export function initHero({ stage, reduced, scroller }) {
  const hero = document.querySelector('.hero');
  const anchor = hero.querySelector('[data-insole-anchor="hero"]');
  const word = hero.querySelector('.hero__word');
  const rays = hero.querySelector('[data-rays]');
  const badge = hero.querySelector('.hero__badge');
  const tags = [...hero.querySelectorAll('.hero__tag')];
  const copy = hero.querySelector('.hero__copy');
  buildRays(rays, 26);
  initRain(hero.querySelector('.hero__rain'), hero, reduced);

  // Chữ khổng lồ luôn vừa khít chiều ngang
  let fitW = 0;
  const fitWord = (force) => {
    const pw = word.parentElement.clientWidth;
    if (force !== true && pw === fitW) return; // bỏ qua resize chỉ do thanh địa chỉ
    fitW = pw;
    word.style.fontSize = '';
    const avail = word.parentElement.clientWidth - parseFloat(getComputedStyle(word.parentElement).paddingLeft) * 2;
    const w = word.scrollWidth;
    if (w > 0) word.style.fontSize = `${(parseFloat(getComputedStyle(word).fontSize) * avail * 0.995) / w}px`;
  };
  document.fonts?.ready.then(() => fitWord(true));
  window.addEventListener('resize', fitWord);
  fitWord();

  // --- Miếng lót 3D trong Hero: lơ lửng, nghiêng theo chuột, các lớp hé tách
  const intro = { t: reduced ? 1 : 0 };
  stage.registerAnchor(anchor, ({ rect, time, pointer }) => {
    const t = reduced ? 0 : time;
    const k = 1 - intro.t;
    const e = k * k;
    return {
      cx: rect.left + rect.width * 0.5 + pointer.x * 12,
      cy: rect.top + rect.height * 0.5 + Math.sin(t * 0.9) * 7 + e * 140,
      size: Math.min(rect.width * (rect.width < 600 ? 0.98 : 0.88), rect.height * 1.32) * (1 - e * 0.4),
      tilt: 0.92 + Math.sin(t * 0.6) * 0.05 + pointer.y * 0.1,
      roll: 0.34,
      yaw: Math.sin(t * 0.45) * 0.28 + pointer.x * 0.32 - e * 2.8,
      spin: -0.15,
      explode: 0.3 + Math.sin(t * 0.8) * 0.05 + e * 0.8,
      fx: 0,
    };
  }, { reach: 0.62 });

  // --- Nền: đường chia nắng/mưa lắc nhẹ theo chuột
  const split = { top: reduced ? 57 : 100, bottom: reduced ? 47 : 100, sway: 0 };
  const applySplit = () => {
    hero.style.setProperty('--split-top', `${split.top + split.sway}%`);
    hero.style.setProperty('--split-bottom', `${split.bottom + split.sway * 0.6}%`);
  };
  applySplit();
  const fine = isFinePointer();
  if (!reduced && fine) {
    const swayTo = gsap.quickTo(split, 'sway', { overwrite: 'auto', duration: 1.4, ease: 'power3', onUpdate: applySplit });
    window.addEventListener('pointermove', (e) => swayTo(clamp((e.clientX / window.innerWidth - 0.5) * 6, -3, 3)), { passive: true });
    tags.forEach((tag) => {
      const depth = parseFloat(tag.dataset.depth || 1);
      const xTo = gsap.quickTo(tag, 'x', { overwrite: 'auto', duration: 1, ease: 'power3' });
      const yTo = gsap.quickTo(tag, 'y', { overwrite: 'auto', duration: 1, ease: 'power3' });
      window.addEventListener('pointermove', (e) => {
        xTo((e.clientX / window.innerWidth - 0.5) * 30 * depth);
        yTo((e.clientY / window.innerHeight - 0.5) * 22 * depth);
      }, { passive: true });
    });
  }

  if (!reduced) {
    // Xoay cả khối <svg> (GPU tổng hợp) thay vì nhóm bên trong (phải vẽ lại mỗi khung hình)
    gsap.to(hero.querySelector('.hero__rays'), { rotation: 360, transformOrigin: '50% 50%', duration: 110, repeat: -1, ease: 'none' });
    gsap.to(badge.querySelector('.badge__ring'), { rotation: 360, duration: 26, repeat: -1, ease: 'none' });
  }

  // --- Bấm nhãn AIR / DRY: chuyển chế độ và cuộn tới khu vực chuyển đổi
  tags.forEach((tag) => tag.addEventListener('click', () => {
    setMode(tag.dataset.modeJump, 'hero');
    scroller.scrollTo(document.getElementById('che-do'), { duration: 1.8, easing: (t) => 1 - Math.pow(1 - t, 4) });
  }));

  // --- Cuộn ra khỏi Hero: chữ trôi chậm (parallax), nội dung mờ dần
  if (!reduced) {
    gsap.timeline({ scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } })
      .to(word, { yPercent: 38, ease: 'none' }, 0)
      .to(copy, { yPercent: -18, opacity: 0, ease: 'none' }, 0)
      .to(badge, { yPercent: -80, rotation: 140, ease: 'none' }, 0)
      .to(tags, { yPercent: -160, opacity: 0, ease: 'none' }, 0);
  }

  // --- Màn mở đầu (chạy sau preloader)
  let introTl = null;
  function buildIntro() {
    const chars = SplitText.create(word, { type: 'chars', charsClass: 'char', aria: 'auto' }).chars;
    const lines = [];
    hero.querySelectorAll('[data-hero-lines]').forEach((el) => {
      lines.push(...SplitText.create(el, { type: 'lines', mask: 'lines' }).lines);
    });
    const tl = gsap.timeline({ paused: true, defaults: { ease: 'climaOut' } });
    tl.to(split, { top: 57, bottom: 47, duration: 1.7, ease: 'expo.out', onUpdate: applySplit }, 0)
      .from(rays, { scale: 0.5, opacity: 0, svgOrigin: '0 0', duration: 1.8 }, 0)
      .from(chars, {
        yPercent: 115, rotationX: -95, opacity: 0, transformOrigin: '50% 100%', transformPerspective: 900,
        duration: 1.35, stagger: 0.045,
      }, 0.1)
      .from(lines, { yPercent: 115, rotationX: -50, transformOrigin: '50% 0%', transformPerspective: 700, duration: 1.2, stagger: 0.07 }, 0.35)
      .from(hero.querySelector('.hero__scribble path'), { drawSVG: '0%', duration: 1.1, ease: 'power2.inOut' }, 1.0)
      .from(hero.querySelectorAll('[data-hero-fade]'), { y: 24, opacity: 0, duration: 1, stagger: 0.08 }, 0.75)
      .from(tags, { scale: 0.3, opacity: 0, rotation: (i) => (i ? 12 : -12), duration: 1.1, ease: 'back.out(1.8)', stagger: 0.14 }, 1.05)
      .from(badge, { scale: 0, rotation: -220, duration: 1.5, ease: 'expo.out' }, 0.85)
      .to(intro, { t: 1, duration: 2.2, ease: 'expo.out' }, 0.15);
    return tl;
  }

  // Dựng sẵn timeline (đặt trạng thái ẩn ban đầu) ngay khi font sẵn sàng — lúc này preloader
  // vẫn đang che màn hình, nên không có khoảnh khắc nội dung nhấp nháy.
  const ensureIntro = () => (introTl ||= buildIntro());
  if (!reduced) (document.fonts?.ready ?? Promise.resolve()).then(() => { fitWord(true); ensureIntro(); });

  return {
    intro() {
      if (reduced) return;
      ensureIntro().play(0);
    },
  };
}
