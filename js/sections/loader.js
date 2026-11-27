/* Nạp thành phần (CSS + JS) khi cần — trang ban đầu nhẹ hơn. */
const loaded = new Map();

export function loadComponent(name) {
  if (loaded.has(name)) return loaded.get(name);
  const promise = new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = `css/components/${name}.css`;
    link.onload = resolve;
    link.onerror = resolve;
    document.head.appendChild(link);
  }).then(() => import(`../components/${name}.js`));
  loaded.set(name, promise);
  return promise;
}

/** Gọi fn khi phần tử tới gần màn hình (một lần). */
export function whenNear(el, fn, margin = '600px') {
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) {
      io.disconnect();
      fn();
    }
  }, { rootMargin: margin });
  io.observe(el);
}
