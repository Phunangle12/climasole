/* Dải chữ chạy vô tận: tốc độ, chiều chạy và độ nghiêng theo vận tốc cuộn.
   Áp dụng cho mọi phần tử .marquee trên trang. */
import { clamp, damp, onVisibilityChange } from '../utils.js';

const { gsap } = window;

export function initMarquee({ reduced }) {
  const items = [];
  document.querySelectorAll('.marquee').forEach((wrap) => {
    const track = wrap.querySelector('.marquee__track');
    const group = track?.querySelector('.marquee__group');
    if (!group) return;
    track.appendChild(group.cloneNode(true));
    if (reduced) return;
    const loop = gsap.to(track, { xPercent: -50, ease: 'none', duration: 34, repeat: -1 });
    const skewTo = gsap.quickTo(track, 'skewX', { overwrite: 'auto', duration: 0.6, ease: 'power3' });
    const item = { loop, skewTo, visible: true };
    onVisibilityChange(wrap, (v) => { item.visible = v; v ? loop.resume() : loop.pause(); });
    items.push(item);
  });
  if (!items.length) return;

  let lastY = window.scrollY;
  let dir = 1;
  let speed = 1;
  gsap.ticker.add((time, deltaMs) => {
    const dt = Math.min(deltaMs / 1000, 0.05);
    const y = window.scrollY;
    const v = (y - lastY) / Math.max(dt, 0.001); // px/giây
    lastY = y;
    if (Math.abs(v) > 30) dir = Math.sign(v);
    speed = damp(speed, 1 + clamp(Math.abs(v) / 900, 0, 4), 4, dt);
    for (const it of items) {
      if (!it.visible) continue;
      it.loop.timeScale(dir * speed);
      it.skewTo(clamp(-v / 160, -10, 10));
    }
  });
}
