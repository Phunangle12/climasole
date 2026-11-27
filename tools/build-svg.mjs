// Sinh hình SVG dự phòng (poster) cho mô hình 3D: node tools/build-svg.mjs
// Dùng chung dữ liệu dáng miếng lót với mô hình 3D để hai bản luôn khớp nhau.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sampleOutline, generateVentHoles, insetOutline } from '../js/data/insole-outline.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'assets', 'img');

const W = 1000;
const H = 620;
const L = 760; // chiều dài miếng lót (px)
const A = (-14 * Math.PI) / 180; // xoay mũi chếch lên
const K = 0.44; // nén dọc = góc nhìn từ trên xuống
const CX = 500;
const CY = 430;

const poly = sampleOutline(8);
const toXY = ([u, v]) => [(u - 0.5) * L, -v * L];
const proj = ([X, Y], h) => [
  CX + X * Math.cos(A) - Y * Math.sin(A),
  CY + K * (X * Math.sin(A) + Y * Math.cos(A)) - h,
];
const f = (n) => n.toFixed(1);
const pathFrom = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${f(p[0])} ${f(p[1])}`).join('') + 'Z';
const matrix = (h) =>
  `matrix(${Math.cos(A).toFixed(5)} ${(K * Math.sin(A)).toFixed(5)} ${(-Math.sin(A)).toFixed(5)} ${(K * Math.cos(A)).toFixed(5)} ${CX} ${f(CY - h)})`;
const localPath = pathFrom(poly.map(toXY));

function layer({ id, bottom, top, side, faceFill, stroke, extra = '' }) {
  const bot = poly.map((p) => proj(toXY(p), bottom));
  const tp = poly.map((p) => proj(toXY(p), top));
  let band = '';
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    band += `M${f(tp[i][0])} ${f(tp[i][1])}L${f(tp[j][0])} ${f(tp[j][1])}L${f(bot[j][0])} ${f(bot[j][1])}L${f(bot[i][0])} ${f(bot[i][1])}Z`;
  }
  return `
  <g data-layer="${id}">
    <path d="${pathFrom(bot)}" fill="${side}"/>
    <path d="${band}" fill="${side}" stroke="${side}" stroke-width="0.6"/>
    <g transform="${matrix(top)}">
      <path d="${localPath}" fill="${faceFill}" stroke="${stroke}" stroke-width="1.4" vector-effect="non-scaling-stroke"/>
      ${extra}
    </g>
  </g>`;
}

const stitch = (inset, color) =>
  `<path d="${pathFrom(insetOutline(poly, inset).map(toXY))}" fill="none" stroke="${color}" stroke-width="1.3" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>`;

const holes = generateVentHoles()
  .map(([u, v, r]) => {
    const [x, y] = toXY([u, v]);
    return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * L)}" fill="#5E8A55"/><circle cx="${f(x)}" cy="${f(y + r * L * 0.35)}" r="${f(r * L * 0.72)}" fill="#4E7848"/>`;
  })
  .join('');

// Đường chần trám cho lớp DRY (cắt theo dáng miếng lót).
function quiltLines() {
  let d = '';
  const step = 52;
  for (let c = -L; c <= L; c += step) {
    d += `M${f(c - 400)} ${f(-400)}L${f(c + 400)} ${f(400)}`;
    d += `M${f(c - 400)} ${f(400)}L${f(c + 400)} ${f(-400)}`;
  }
  return `<path d="${d}" stroke="#D3C6AA" stroke-width="1.6" fill="none" vector-effect="non-scaling-stroke" clip-path="url(#clip-sole)"/>`;
}

const label = (() => {
  const [x, y] = toXY([0.17, 0.0]);
  return `<g transform="translate(${f(x)} ${f(y)})"><rect x="-46" y="-13" width="92" height="26" rx="3" fill="#F7F2E6" stroke="#174C43" stroke-width="1" stroke-dasharray="3 2" vector-effect="non-scaling-stroke"/><text x="0" y="5" text-anchor="middle" font-family="Be Vietnam Pro, Arial, sans-serif" font-weight="700" font-size="13" letter-spacing="1.2" fill="#174C43">CLIMASOLE</text></g>`;
})();

function build(mode) {
  const gap = 78;
  const base = { bottom: 0, top: 26 };
  const fn = { bottom: base.top + gap, top: base.top + gap + 20 };
  const cf = { bottom: fn.top + gap, top: fn.top + gap + 14 };
  const guide = (u, v) => {
    const a = proj(toXY([u, v]), base.top);
    const b = proj(toXY([u, v]), cf.bottom);
    return `<path d="M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}" stroke="#174C43" stroke-opacity=".35" stroke-width="1.2" stroke-dasharray="4 5"/>`;
  };
  const functional =
    mode === 'air'
      ? layer({ id: 'functional', ...fn, side: '#7FA96E', faceFill: '#9DC58B', stroke: '#6E9A60', extra: holes })
      : layer({ id: 'functional', ...fn, side: '#DCD2BE', faceFill: '#F2ECDF', stroke: '#CFC2A6', extra: quiltLines() + stitch(0.022, '#C9BB9C') });

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Hình minh họa thiết kế: ba lớp của CLIMASOLE tách rời — lớp tiếp xúc cotton, lớp chức năng ${mode === 'air' ? 'AIR MODE có lỗ thông khí' : 'DRY MODE chần trám'}, đế nền dùng chung">
  <defs>
    <clipPath id="clip-sole"><path d="${localPath}"/></clipPath>
    <pattern id="knit" width="10" height="10" patternUnits="userSpaceOnUse">
      <rect width="10" height="10" fill="#EAD9BC"/>
      <path d="M0 2.5h4.2M5.8 2.5H10M2.5 5v4.2M7.5 5v4.2" stroke="#F5EAD5" stroke-width="2.6" stroke-linecap="round"/>
    </pattern>
    <radialGradient id="shadow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#26332D" stop-opacity=".28"/><stop offset="1" stop-color="#26332D" stop-opacity="0"/></radialGradient>
  </defs>
  <ellipse cx="${CX}" cy="${CY + 22}" rx="${L * 0.52}" ry="${L * 0.13}" fill="url(#shadow)"/>
  ${layer({ id: 'base', ...base, side: '#6F7571', faceFill: '#8D928E', stroke: '#7A807C' })}
  ${guide(0.08, 0)}${guide(0.94, 0)}
  ${functional}
  ${layer({ id: 'comfort', ...cf, side: '#D8C3A0', faceFill: 'url(#knit)', stroke: '#CDB48D', extra: stitch(0.016, '#C2A67E') + label })}
</svg>
`;
}

fs.mkdirSync(OUT, { recursive: true });
for (const mode of ['air', 'dry']) {
  const file = path.join(OUT, `insole-${mode}.svg`);
  fs.writeFileSync(file, build(mode));
  console.log('wrote', path.relative(ROOT, file), (fs.statSync(file).size / 1024).toFixed(1) + ' KB');
}
