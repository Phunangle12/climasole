/* =========================================================
   SECTION 10 — REAL NEEDS, REAL DATA
   23 chấm = 23 người tham gia. Ghim màn hình; mỗi bước cuộn, các chấm tự xếp lại
   (GSAP Flip) và tô đúng số người; con số lăn như đồng hồ cơ.
   Mọi số liệu lấy nguyên văn từ brief / flipbook — KHÔNG tự tạo thêm.
   ========================================================= */
import { createOdometer } from '../motion/odometer.js';
import { mulberry32 } from '../utils.js';

const { gsap, ScrollTrigger, Flip } = window;
const TOTAL = 23;
const PERSON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7.4" r="4.2"/><path d="M3.8 21.5c0-4.6 3.7-8.2 8.2-8.2s8.2 3.6 8.2 8.2z"/></svg>';

export function initSurvey({ reduced }) {
  const sec = document.querySelector('.survey');
  if (!sec) return;
  const pin = sec.querySelector('.survey__pin');
  const people = sec.querySelector('.survey__people');
  const steps = [...sec.querySelectorAll('.survey__step')];
  const ticks = [...sec.querySelectorAll('.survey__ticks li')];

  const dots = Array.from({ length: TOTAL }, (_, i) => {
    const d = document.createElement('span');
    d.className = 'person';
    d.dataset.id = String(i);
    // Lớp ngoài: Flip di chuyển vị trí · lớp trong: hiệu ứng nảy + màu (tránh hai tween giành nhau)
    d.innerHTML = `<span class="person__in">${PERSON}</span>`;
    people.appendChild(d);
    return d;
  });

  const odos = steps.map((s) => {
    const el = s.querySelector('[data-odo]');
    return { odo: createOdometer(el, { reduced }), text: el.dataset.odo };
  });

  // Thứ tự tất định (seed cố định) quyết định chấm nào sáng ở mỗi bước
  const orders = steps.map((_, i) => {
    const rand = mulberry32(300 + i);
    const ids = dots.map((__, k) => k);
    for (let k = ids.length - 1; k > 0; k--) {
      const j = Math.floor(rand() * (k + 1));
      [ids[k], ids[j]] = [ids[j], ids[k]];
    }
    return ids;
  });

  let current = -1;
  function goTo(index, { instant = false } = {}) {
    if (index === current) return;
    const prev = current;
    current = index;
    const step = steps[index];
    const count = Number(step.dataset.count);
    sec.dataset.tone = step.dataset.tone;
    const on = new Set(orders[index].slice(0, count));

    // Các chấm "di chuyển": người được tô dồn lên đầu lưới
    const state = Flip.getState(dots);
    [...dots]
      .sort((a, b) => (on.has(+b.dataset.id) - on.has(+a.dataset.id)) || (+a.dataset.id - +b.dataset.id))
      .forEach((d) => people.appendChild(d));
    dots.forEach((d) => d.classList.toggle('is-on', on.has(+d.dataset.id)));
    if (!instant && !reduced) {
      Flip.from(state, { duration: 0.95, ease: 'expo.inOut', stagger: { each: 0.014, from: 'random' } });
    }

    ticks.forEach((t, k) => t.classList.toggle('is-on', k === index));

    // Nội dung chữ
    const inItems = step.querySelectorAll('.survey__label, .survey__n, .survey__insight');
    if (prev >= 0 && !reduced) {
      const old = steps[prev];
      gsap.killTweensOf(old);
      gsap.to(old, {
        opacity: 0, y: -30, duration: 0.35, ease: 'power2.in',
        onComplete: () => {
          if (steps[current] === old) return; // người dùng đã cuộn ngược lại bước này
          old.classList.remove('is-current');
          gsap.set(old, { clearProps: 'opacity,transform' });
        },
      });
    } else if (prev >= 0) {
      steps[prev].classList.remove('is-current');
    }
    step.classList.add('is-current');
    gsap.killTweensOf(step);
    if (!reduced && !instant) {
      gsap.fromTo(step, { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.8, ease: 'climaOut', delay: prev >= 0 ? 0.2 : 0 });
      gsap.fromTo(inItems, { y: 24, opacity: 0, rotationX: -30, transformPerspective: 700 }, { y: 0, opacity: 1, rotationX: 0, duration: 0.9, stagger: 0.08, ease: 'climaOut', delay: 0.3 });
    }
    odos[index].odo.set(odos[index].text, { duration: 1.5, delay: prev >= 0 ? 0.2 : 0 });
  }

  if (reduced) {
    // Không ghim: mọi bước hiện tĩnh, chấm hiện đủ 23 người
    steps.forEach((s, i) => { s.classList.add('is-current'); odos[i].odo.set(odos[i].text); });
    dots.forEach((d) => d.classList.add('is-on'));
  } else {
    goTo(0, { instant: true });
    ScrollTrigger.create({
      trigger: pin,
      start: 'top top',
      end: () => `+=${window.innerHeight * 3.4}`,
      pin: true,
      anticipatePin: 1,
      invalidateOnRefresh: true,
      onUpdate: (self) => goTo(Math.min(steps.length - 1, Math.floor(self.progress * steps.length))),
    });
    // Lần đầu vào khu vực: các chấm "nảy" ra và số 23 lăn
    gsap.from(dots.map((d) => d.firstChild), {
      scale: 0, opacity: 0, duration: 0.8, ease: 'back.out(2)', stagger: { each: 0.025, from: 'center' },
      scrollTrigger: { trigger: pin, start: 'top 70%', once: true, onEnter: () => odos[0].odo.set(odos[0].text, { duration: 1.8 }) },
    });
  }

  initStats(sec, reduced);
  initDonut(sec, reduced);
  initBars(sec, reduced);
}

function initStats(sec, reduced) {
  const nums = [...sec.querySelectorAll('.stat__num')];
  const odos = nums.map((el) => ({ odo: createOdometer(el, { reduced }), text: el.dataset.odo }));
  if (reduced) { odos.forEach((o) => o.odo.set(o.text)); return; }
  ScrollTrigger.create({
    trigger: sec.querySelector('.stats'),
    start: 'top 82%',
    once: true,
    onEnter: () => odos.forEach((o, i) => o.odo.set(o.text, { duration: 1.6, delay: i * 0.12 })),
  });
  gsap.from(sec.querySelectorAll('.stat, .chart'), {
    y: 50, opacity: 0, rotationX: -14, transformPerspective: 900, transformOrigin: '50% 0%',
    duration: 1.1, ease: 'climaOut', stagger: 0.08,
    scrollTrigger: { trigger: sec.querySelector('.stats'), start: 'top 85%', once: true },
  });
}

function arcPath(cx, cy, r, a0, a1) {
  const p = (a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const [x0, y0] = p(a0);
  const [x1, y1] = p(a1);
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

function initDonut(sec, reduced) {
  const g = sec.querySelector('[data-donut]');
  const items = [...sec.querySelectorAll('[data-legend] li')];
  const valueEl = sec.querySelector('[data-donut-value]');
  const labelEl = sec.querySelector('[data-donut-label]');
  if (!g) return;
  const total = items.reduce((s, li) => s + Number(li.dataset.n), 0); // = 23
  const gap = 0.035;
  let a = -Math.PI / 2;
  const paths = items.map((li) => {
    const span = (Number(li.dataset.n) / total) * Math.PI * 2;
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', arcPath(110, 110, 80, a + gap / 2, a + span - gap / 2));
    path.setAttribute('stroke', li.dataset.color);
    li.querySelector('i').style.background = li.dataset.color;
    g.appendChild(path);
    a += span;
    return path;
  });

  const show = (i) => {
    const li = items[i];
    paths.forEach((p, k) => p.classList.toggle('is-hover', k === i));
    items.forEach((l, k) => l.classList.toggle('is-hover', k === i));
    valueEl.textContent = li.dataset.value;
    labelEl.textContent = li.firstChild.nextSibling.textContent.trim();
    if (!reduced) gsap.fromTo([valueEl, labelEl], { y: 8, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4, stagger: 0.05, ease: 'power3.out' });
  };
  items.forEach((li, i) => {
    li.addEventListener('pointerenter', () => show(i));
    li.addEventListener('click', () => show(i));
  });
  paths.forEach((p, i) => {
    p.addEventListener('pointerenter', () => show(i));
    p.addEventListener('click', () => show(i));
  });

  if (reduced) return;
  gsap.set(paths, { drawSVG: '0%' });
  gsap.timeline({ scrollTrigger: { trigger: g.closest('.chart'), start: 'top 78%', once: true } })
    .to(paths, { drawSVG: '100%', duration: 0.9, ease: 'power3.inOut', stagger: 0.22 })
    .from(sec.querySelector('.donut__center'), { scale: 0.6, opacity: 0, duration: 0.8, ease: 'back.out(1.8)' }, 0.4);
}

function initBars(sec, reduced) {
  const bars = sec.querySelectorAll('.bars__track i');
  if (reduced || !bars.length) return;
  gsap.from(bars, {
    scaleX: 0, duration: 1.3, ease: 'expo.out', stagger: 0.09,
    scrollTrigger: { trigger: sec.querySelector('.bars'), start: 'top 82%', once: true },
  });
}
