/* Số lăn như đồng hồ cơ: mỗi chữ số là một cuộn 0–9 xoay tới giá trị đích.
   Ký tự không phải số (%, dấu phẩy, dấu chấm, /) đứng yên. Nhãn đọc màn hình = chuỗi gốc. */
const { gsap } = window;
const CELLS = 20; // hai vòng 0–9 để luôn có "đà" quay

function pattern(text) {
  return [...text].map((c) => (/\d/.test(c) ? 'd' : c)).join('');
}

export function createOdometer(el, { reduced = false } = {}) {
  el.classList.add('odo');
  let shape = '';
  let strips = [];

  function build(text) {
    el.textContent = '';
    strips = [];
    for (const ch of text) {
      if (/\d/.test(ch)) {
        const col = document.createElement('span');
        col.className = 'odo__col';
        const strip = document.createElement('span');
        strip.className = 'odo__strip';
        for (let i = 0; i < CELLS; i++) {
          const d = document.createElement('span');
          d.textContent = String(i % 10);
          strip.appendChild(d);
        }
        col.appendChild(strip);
        el.appendChild(col);
        strips.push(strip);
      } else {
        const s = document.createElement('span');
        s.className = 'odo__sym';
        s.textContent = ch;
        el.appendChild(s);
      }
    }
    [...el.children].forEach((c) => c.setAttribute('aria-hidden', 'true'));
    shape = pattern(text);
  }

  return {
    /** Hiển thị chuỗi `text` (vd "78,3%"); quay từ giá trị hiện tại nếu cùng dạng. */
    set(text, { duration = 1.5, delay = 0 } = {}) {
      el.setAttribute('aria-label', text);
      el.setAttribute('role', 'text');
      const digits = [...text].filter((c) => /\d/.test(c)).map(Number);
      const fresh = pattern(text) !== shape;
      if (fresh) build(text);
      strips.forEach((strip, i) => {
        const target = -((10 + digits[i]) / CELLS) * 100;
        gsap.killTweensOf(strip);
        if (reduced) {
          gsap.set(strip, { yPercent: target });
          return;
        }
        if (fresh) gsap.set(strip, { yPercent: 0 });
        gsap.to(strip, {
          yPercent: target,
          duration: duration + (strips.length - 1 - i) * 0.12,
          delay,
          ease: 'expo.out',
        });
      });
    },
  };
}
