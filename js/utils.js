/* =========================================================
   CLIMASOLE — tiện ích dùng chung (không phụ thuộc thư viện)
   ========================================================= */

export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

export const lerp = (a, b, t) => a + (b - a) * t;

/** Ánh xạ tuyến tính v từ [inMin,inMax] sang [outMin,outMax]. */
export function mapRange(v, inMin, inMax, outMin, outMax, doClamp = true) {
  if (inMin === inMax) return outMin;
  const t = (v - inMin) / (inMax - inMin);
  const out = outMin + (outMax - outMin) * t;
  if (!doClamp) return out;
  return outMin < outMax ? clamp(out, outMin, outMax) : clamp(out, outMax, outMin);
}

/** Làm mượt không phụ thuộc tốc độ khung hình. dt tính bằng giây. */
export const damp = (current, target, lambda, dt) =>
  lerp(current, target, 1 - Math.exp(-lambda * dt));

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Định dạng số kiểu Việt Nam: 1200000 → "1.200.000", 78.3 → "78,3". */
export function formatVN(n, decimals = 0) {
  return new Intl.NumberFormat('vi-VN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(n);
}

export const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const isFinePointer = () =>
  window.matchMedia('(hover: hover) and (pointer: fine)').matches;

export const isCoarsePointer = () => window.matchMedia('(pointer: coarse)').matches;

export function supportsWebGL() {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Chuẩn hóa tiếng Việt về dạng NFC để dấu không bị tách rời khi cắt chữ. */
export function normalizeTextNFC(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const normalized = node.nodeValue.normalize('NFC');
    if (normalized !== node.nodeValue) node.nodeValue = normalized;
  }
}

/** Gọi callback(true/false) khi phần tử vào / ra khỏi màn hình. Trả về hàm hủy. */
export function onVisibilityChange(el, callback, rootMargin = '0px') {
  const observer = new IntersectionObserver(
    (entries) => entries.forEach((entry) => callback(entry.isIntersecting)),
    { threshold: 0, rootMargin }
  );
  observer.observe(el);
  return () => observer.disconnect();
}

/** Bộ sinh số ngẫu nhiên có hạt giống — cùng seed luôn cho cùng kết quả (tất định). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
