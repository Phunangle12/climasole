/* Chi tiết trang trí dùng chung. */

/** Vẽ các tia nắng (tam giác mảnh) vào một nhóm SVG có viewBox -100..100. */
export function buildRays(group, count = 24) {
  if (!group) return;
  const ns = 'http://www.w3.org/2000/svg';
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const w = 0.055;
    const r1 = 14;
    const r2 = 100;
    const pts = [
      [Math.cos(a) * r1, Math.sin(a) * r1],
      [Math.cos(a - w) * r2, Math.sin(a - w) * r2],
      [Math.cos(a + w) * r2, Math.sin(a + w) * r2],
    ];
    const poly = document.createElementNS(ns, 'polygon');
    poly.setAttribute('points', pts.map((p) => p.map((n) => n.toFixed(2)).join(',')).join(' '));
    group.appendChild(poly);
  }
}

export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
