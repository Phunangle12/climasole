/* =========================================================
   Chất liệu vẽ bằng code (không dùng ảnh ngoài) — tất định theo seed.
   Màu bám theo hình render trong flipbook: cotton kem dệt, xốp AIR xanh sage
   có lỗ, đệm DRY kem chần trám, đế EVA xám.
   ========================================================= */
import * as THREE from 'three';
import { mulberry32 } from '../utils.js';

function makeCanvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function toTexture(canvas, { srgb = true, repeat = 1, anisotropy = 8 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = anisotropy;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return t;
}

function speckle(g, size, rand, count, colors, rMin, rMax, alpha) {
  for (let i = 0; i < count; i++) {
    g.globalAlpha = alpha * (0.5 + rand() * 0.5);
    g.fillStyle = colors[(rand() * colors.length) | 0];
    g.beginPath();
    g.arc(rand() * size, rand() * size, rMin + rand() * (rMax - rMin), 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}

/** Lớp tiếp xúc: cotton dệt kiểu đan rổ (basket weave). */
export function knitTextures(anisotropy) {
  const S = 256;
  const cell = 32;
  const rand = mulberry32(11);
  const [c, g] = makeCanvas(S);
  const [b, gb] = makeCanvas(S);
  g.fillStyle = '#d5bf9b';
  g.fillRect(0, 0, S, S);
  gb.fillStyle = '#202020';
  gb.fillRect(0, 0, S, S);
  for (let j = 0; j < S / cell; j++) {
    for (let i = 0; i < S / cell; i++) {
      const horizontal = (i + j) % 2 === 0;
      for (let k = 0; k < 2; k++) {
        const x = i * cell + (horizontal ? 2 : 2 + k * (cell / 2));
        const y = j * cell + (horizontal ? 2 + k * (cell / 2) : 2);
        const w = horizontal ? cell - 4 : cell / 2 - 4;
        const h = horizontal ? cell / 2 - 4 : cell - 4;
        const light = 84 + rand() * 5;
        g.fillStyle = `hsl(37, 46%, ${light}%)`;
        g.beginPath();
        g.roundRect(x, y, w, h, 6);
        g.fill();
        // bump: phồng ở giữa sợi
        const grad = horizontal ? gb.createLinearGradient(0, y, 0, y + h) : gb.createLinearGradient(x, 0, x + w, 0);
        grad.addColorStop(0, '#5a5a5a');
        grad.addColorStop(0.5, '#ffffff');
        grad.addColorStop(1, '#5a5a5a');
        gb.fillStyle = grad;
        gb.beginPath();
        gb.roundRect(x, y, w, h, 6);
        gb.fill();
      }
    }
  }
  speckle(g, S, rand, 900, ['#fff7e6', '#c9b08a'], 0.3, 0.9, 0.18);
  return {
    map: toTexture(c, { repeat: 1.7, anisotropy }),
    bump: toTexture(b, { srgb: false, repeat: 1.7, anisotropy }),
  };
}

/** Lớp AIR: xốp xanh sage với lỗ chân lông li ti. */
export function foamTextures(anisotropy) {
  const S = 256;
  const [c, g] = makeCanvas(S);
  const [b, gb] = makeCanvas(S);
  g.fillStyle = '#9cc48a';
  g.fillRect(0, 0, S, S);
  gb.fillStyle = '#9a9a9a';
  gb.fillRect(0, 0, S, S);
  speckle(g, S, mulberry32(5), 1600, ['#86b275', '#7ea96d'], 0.4, 1.5, 0.55);
  speckle(g, S, mulberry32(6), 900, ['#b6d7a5', '#c2ddb2'], 0.3, 1.1, 0.5);
  speckle(gb, S, mulberry32(5), 1600, ['#3a3a3a'], 0.4, 1.5, 0.8);
  speckle(gb, S, mulberry32(6), 900, ['#e8e8e8'], 0.3, 1.1, 0.6);
  return {
    map: toTexture(c, { repeat: 2.6, anisotropy }),
    bump: toTexture(b, { srgb: false, repeat: 2.6, anisotropy }),
  };
}

/** Lớp DRY: đệm cellulose chần trám (ô quả trám phồng, đường chỉ lõm). */
export function quiltTextures(anisotropy) {
  const S = 512;
  const period = 128; // lưới quả trám lặp lại liền mạch
  const d = period / Math.SQRT2;
  const rand = mulberry32(37);
  const [c, g] = makeCanvas(S);
  const [b, gb] = makeCanvas(S);

  const drawDiamonds = (ctx, center, edge, line, lineW) => {
    ctx.save();
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, S, S);
    ctx.translate(S / 2, S / 2);
    ctx.rotate(Math.PI / 4);
    const n = Math.ceil((S * Math.SQRT2) / d) + 2;
    for (let j = -n; j <= n; j++) {
      for (let i = -n; i <= n; i++) {
        const x = i * d;
        const y = j * d;
        const grad = ctx.createRadialGradient(x + d / 2, y + d / 2, 0, x + d / 2, y + d / 2, d * 0.72);
        grad.addColorStop(0, center);
        grad.addColorStop(1, edge);
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, d, d);
      }
    }
    ctx.strokeStyle = line;
    ctx.lineWidth = lineW;
    for (let i = -n; i <= n; i++) {
      ctx.beginPath();
      ctx.moveTo(i * d, -n * d);
      ctx.lineTo(i * d, n * d);
      ctx.moveTo(-n * d, i * d);
      ctx.lineTo(n * d, i * d);
      ctx.stroke();
    }
    ctx.restore();
  };

  drawDiamonds(g, '#f6f1e6', '#e6dccb', '#cbbd9f', 2.2);
  // mũi chỉ may dọc đường chần
  g.save();
  g.translate(S / 2, S / 2);
  g.rotate(Math.PI / 4);
  g.strokeStyle = '#b9a785';
  g.lineWidth = 1.6;
  g.setLineDash([7, 6]);
  const n = Math.ceil((S * Math.SQRT2) / d) + 2;
  for (let i = -n; i <= n; i++) {
    g.beginPath();
    g.moveTo(i * d, -n * d);
    g.lineTo(i * d, n * d);
    g.moveTo(-n * d, i * d);
    g.lineTo(n * d, i * d);
    g.stroke();
  }
  g.restore();
  // sợi cellulose li ti
  g.strokeStyle = '#ffffff';
  for (let i = 0; i < 1400; i++) {
    g.globalAlpha = 0.12 + rand() * 0.12;
    const x = rand() * S;
    const y = rand() * S;
    const a = rand() * Math.PI;
    const l = 3 + rand() * 7;
    g.lineWidth = 0.6;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  g.globalAlpha = 1;

  drawDiamonds(gb, '#ffffff', '#6a6a6a', '#000000', 5);
  return {
    map: toTexture(c, { repeat: 0.72, anisotropy }),
    bump: toTexture(b, { srgb: false, repeat: 0.72, anisotropy }),
  };
}

/** Đế nền EVA: xám mờ, hạt xốp mịn. */
export function evaTextures(anisotropy) {
  const S = 256;
  const [c, g] = makeCanvas(S);
  const [b, gb] = makeCanvas(S);
  g.fillStyle = '#8b908c';
  g.fillRect(0, 0, S, S);
  gb.fillStyle = '#909090';
  gb.fillRect(0, 0, S, S);
  speckle(g, S, mulberry32(41), 2200, ['#9ba09c', '#7c817d', '#a5aaa6'], 0.3, 1.1, 0.35);
  speckle(gb, S, mulberry32(42), 2600, ['#ffffff', '#2c2c2c'], 0.3, 1, 0.5);
  return {
    map: toTexture(c, { repeat: 2.4, anisotropy }),
    bump: toTexture(b, { srgb: false, repeat: 2.4, anisotropy }),
  };
}

/** Nhãn vải "CLIMASOLE" ở gót (giống hình render trong flipbook). */
export function labelTexture(anisotropy) {
  const W = 512;
  const H = 150;
  const [c, g] = makeCanvas(W, H);
  g.fillStyle = '#f8f3e7';
  g.beginPath();
  g.roundRect(4, 4, W - 8, H - 8, 18);
  g.fill();
  g.strokeStyle = '#174c43';
  g.lineWidth = 4;
  g.setLineDash([12, 9]);
  g.beginPath();
  g.roundRect(16, 16, W - 32, H - 32, 12);
  g.stroke();
  g.setLineDash([]);
  // chiếc lá nhỏ
  g.fillStyle = '#174c43';
  g.save();
  g.translate(70, H / 2);
  g.rotate(-0.6);
  g.beginPath();
  g.moveTo(0, 26);
  g.bezierCurveTo(-26, 4, -16, -26, 0, -30);
  g.bezierCurveTo(16, -26, 26, 4, 0, 26);
  g.fill();
  g.restore();
  g.font = '700 58px "Be Vietnam Pro", Arial, sans-serif';
  g.textBaseline = 'middle';
  g.fillText('CLIMASOLE', 112, H / 2 + 3);
  const t = toTexture(c, { anisotropy });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.repeat.set(1, 1);
  return t;
}

/** Bóng tiếp xúc mềm dưới miếng lót. */
export function shadowTexture() {
  const W = 256;
  const H = 128;
  const [c, g] = makeCanvas(W, H);
  // Tọa độ gradient tính trong không gian đã nén dọc (scale 1 × H/W) bên dưới.
  const grad = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(0.45, 'rgba(0,0,0,0.25)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.save();
  g.scale(1, H / W);
  g.fillStyle = grad;
  g.fillRect(0, 0, W, W);
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
