/* =========================================================
   Dáng miếng lót CLIMASOLE — nguồn dữ liệu DUY NHẤT cho
   mô hình 3D, hình SVG dự phòng, preloader và icon menu.
   Hệ tọa độ chuẩn hóa: u = 0 (gót) → 1 (mũi), v > 0 phía ngoài,
   v < 0 phía vòm trong. Chân phải. Không phụ thuộc thư viện.
   ========================================================= */
import { mulberry32 } from '../utils.js';

/** Điểm điều khiển (u, v) — đi vòng: gót → cạnh ngoài → mũi → cạnh trong → gót. */
export const OUTLINE_POINTS = [
  [0.0, 0.005], [0.012, 0.06], [0.045, 0.1], [0.1, 0.118], [0.17, 0.122],
  [0.26, 0.12], [0.36, 0.124], [0.46, 0.138], [0.56, 0.155], [0.66, 0.166],
  [0.75, 0.166], [0.83, 0.15], [0.9, 0.118], [0.95, 0.076], [0.985, 0.025],
  [0.998, -0.03], [0.99, -0.08], [0.96, -0.13], [0.905, -0.17], [0.83, -0.192],
  [0.74, -0.196], [0.65, -0.182], [0.56, -0.15], [0.47, -0.11], [0.38, -0.09],
  [0.29, -0.092], [0.2, -0.105], [0.12, -0.112], [0.06, -0.1], [0.02, -0.065],
];

/** Lấy mẫu đường cong Catmull-Rom kín (centripetal) qua các điểm điều khiển. */
export function sampleOutline(samplesPerSegment = 8, points = OUTLINE_POINTS) {
  const n = points.length;
  const out = [];
  const alpha = 0.5;
  const tj = (ti, a, b) => ti + Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), alpha);
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    const t0 = 0;
    const t1 = tj(t0, p0, p1);
    const t2 = tj(t1, p1, p2);
    const t3 = tj(t2, p2, p3);
    for (let s = 0; s < samplesPerSegment; s++) {
      const t = t1 + ((t2 - t1) * s) / samplesPerSegment;
      const lerpP = (a, b, ta, tb) => {
        const k = (t - ta) / (tb - ta || 1e-9);
        return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      };
      const A1 = lerpP(p0, p1, t0, t1);
      const A2 = lerpP(p1, p2, t1, t2);
      const A3 = lerpP(p2, p3, t2, t3);
      const B1 = lerpP(A1, A2, t0, t2);
      const B2 = lerpP(A2, A3, t1, t3);
      out.push(lerpP(B1, B2, t1, t2));
    }
  }
  return out;
}

export function pointInPolygon([x, y], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function distanceToPolygon([x, y], poly) {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j];
    const [bx, by] = poly[i];
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - (ax + dx * t), y - (ay + dy * t)));
  }
  return best;
}

/** Đường viền thụt vào trong một khoảng `inset` (dùng cho đường chỉ may). */
export function insetOutline(poly, inset) {
  const n = poly.length;
  // Xác định chiều quay để pháp tuyến luôn hướng vào trong.
  let area = 0;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % n];
    area += x1 * y2 - x2 * y1;
  }
  const sign = area > 0 ? 1 : -1;
  return poly.map((p, i) => {
    const a = poly[(i - 1 + n) % n];
    const b = poly[(i + 1) % n];
    const tx = b[0] - a[0];
    const ty = b[1] - a[1];
    const len = Math.hypot(tx, ty) || 1;
    // Pháp tuyến hướng vào trong (xoay tiếp tuyến 90°).
    const nx = (-ty / len) * sign;
    const ny = (tx / len) * sign;
    return [p[0] + nx * inset, p[1] + ny * inset];
  });
}

/**
 * Lỗ thông khí của lớp AIR (đúng tinh thần hình render trong flipbook:
 * lỗ tròn to nhỏ xen kẽ, dày hơn ở gót và vùng mũi bàn chân).
 * Trả về [[u, v, r], ...] — tất định theo seed.
 */
export function generateVentHoles(seed = 20261127) {
  const rand = mulberry32(seed);
  const poly = sampleOutline(6);
  const holes = [];
  const stepU = 0.052;
  const stepV = 0.047;
  for (let col = 0, u = 0.07; u < 0.96; u += stepU, col++) {
    const offset = col % 2 ? stepV / 2 : 0;
    for (let v = -0.2 + offset; v < 0.18; v += stepV) {
      let r = 0.0125;
      if (u < 0.26) r = 0.0158;
      else if (u > 0.6 && u < 0.82) r = 0.0152;
      else if (u > 0.86) r = 0.0102;
      r *= 0.88 + rand() * 0.24;
      const pu = u + (rand() - 0.5) * 0.008;
      const pv = v + (rand() - 0.5) * 0.008;
      if (!pointInPolygon([pu, pv], poly)) continue;
      if (distanceToPolygon([pu, pv], poly) < r + 0.024) continue;
      holes.push([pu, pv, r]);
    }
  }
  return holes;
}

/** Path SVG (dạng nhìn từ trên) trong hộp width×height, mũi hướng sang phải. */
export function outlineSvgPath(width = 400, height = 160, samples = 6) {
  const pts = sampleOutline(samples);
  const pad = 4;
  const sx = (width - pad * 2) / 1.0;
  const vMin = -0.2;
  const vMax = 0.17;
  const sy = (height - pad * 2) / (vMax - vMin);
  const s = Math.min(sx, sy);
  const ox = (width - s) / 2;
  const oy = height / 2 + ((vMax + vMin) / 2) * s;
  return (
    pts
      .map(([u, v], i) => `${i ? 'L' : 'M'}${(ox + u * s).toFixed(2)} ${(oy - v * s).toFixed(2)}`)
      .join('') + 'Z'
  );
}
