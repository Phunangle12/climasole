/* Con trỏ tùy biến + nút hút từ — chỉ bật trên máy tính có chuột. */
import { isFinePointer } from '../utils.js';

const { gsap } = window;

export function initCursor({ reduced }) {
  if (reduced || !isFinePointer()) return;
  const root = document.documentElement;
  const dot = document.querySelector('.cursor__dot');
  const ring = document.querySelector('.cursor__ring');
  const label = document.querySelector('.cursor__label');
  if (!dot || !ring) return;
  root.classList.add('has-cursor');

  const dotX = gsap.quickTo(dot, 'x', { overwrite: 'auto', duration: 0.12, ease: 'power3' });
  const dotY = gsap.quickTo(dot, 'y', { overwrite: 'auto', duration: 0.12, ease: 'power3' });
  const ringX = gsap.quickTo(ring, 'x', { overwrite: 'auto', duration: 0.5, ease: 'power3' });
  const ringY = gsap.quickTo(ring, 'y', { overwrite: 'auto', duration: 0.5, ease: 'power3' });
  gsap.set([dot, ring], { opacity: 0 });

  let shown = false;
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    if (!shown) {
      shown = true;
      gsap.set([dot, ring], { x: e.clientX, y: e.clientY });
      gsap.to([dot, ring], { opacity: 1, duration: 0.3 });
    }
    dotX(e.clientX); dotY(e.clientY); ringX(e.clientX); ringY(e.clientY);
  }, { passive: true });
  document.addEventListener('pointerleave', () => { shown = false; gsap.to([dot, ring], { opacity: 0, duration: 0.3 }); });

  let current = null;
  const setState = (target) => {
    if (target === current) return;
    current = target;
    const text = target?.getAttribute('data-cursor');
    const dark = !!target?.closest('.marquee, .footer, .menu');
    if (text) {
      label.textContent = text;
      gsap.to(ring, { scale: 2.5, backgroundColor: '#174C43', borderColor: '#174C43', duration: 0.5, ease: 'expo.out' });
      gsap.to(label, { opacity: 1, scale: 0.4, duration: 0.3, delay: 0.1 });
      gsap.to(dot, { scale: 0, duration: 0.3 });
    } else if (target) {
      gsap.to(ring, { scale: 1.6, backgroundColor: 'rgba(23,76,67,0.1)', borderColor: dark ? '#F5F1E6' : '#174C43', duration: 0.5, ease: 'expo.out' });
      gsap.to(label, { opacity: 0, duration: 0.2 });
      gsap.to(dot, { scale: 0.6, duration: 0.3 });
    } else {
      gsap.to(ring, { scale: 1, backgroundColor: 'rgba(23,76,67,0)', borderColor: '#174C43', duration: 0.5, ease: 'expo.out' });
      gsap.to(label, { opacity: 0, duration: 0.2 });
      gsap.to(dot, { scale: 1, duration: 0.3 });
    }
  };
  // Nhãn trong vòng tròn được thu nhỏ 0.4 để bù cho scale 2.5 của vòng.
  gsap.set(label, { scale: 0.4 });

  document.addEventListener('pointerover', (e) => {
    setState(e.target.closest('[data-cursor], a, button, [role="tab"]'));
  });
  window.addEventListener('pointerdown', () => gsap.to(ring, { scale: '-=0.25', duration: 0.2, yoyo: true, repeat: 1 }));

  // Nút hút từ: dịch về phía con trỏ, thả ra thì bật lại đàn hồi.
  document.querySelectorAll('[data-magnetic]').forEach((el) => {
    const xTo = gsap.quickTo(el, 'x', { overwrite: 'auto', duration: 0.8, ease: 'elastic.out(1, 0.35)' });
    const yTo = gsap.quickTo(el, 'y', { overwrite: 'auto', duration: 0.8, ease: 'elastic.out(1, 0.35)' });
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      xTo((e.clientX - (r.left + r.width / 2)) * 0.28);
      yTo((e.clientY - (r.top + r.height / 2)) * 0.4);
    });
    el.addEventListener('pointerleave', () => { xTo(0); yTo(0); });
  });
}
