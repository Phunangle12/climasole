/* =========================================================
   CLIMASOLE — Cảnh sợi vi mô (three.js)
   - 'coir'  : thảm xơ dừa không dệt, xếp lớp; hạt khí len qua khoảng rỗng
   - 'cotton': sợi cotton dẹt, xoắn, dệt thành tấm vải mềm; hơi ẩm thoát lên
   Toàn bộ hình học sinh thủ tục, tất định (mulberry32), không dùng ảnh.
   ========================================================= */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mulberry32, clamp, lerp, damp, smoothstep } from '../utils.js';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

const BRAND = {
  forest: 0x174c43,
  cream: 0xf5f1e6,
  yellow: 0xebc64b,
  rain: 0x76b6c9,
  beige: 0xb89a76,
  sage: 0xdde9e1,
  charcoal: 0x26332d,
};

/* ---------------------------------------------------------
   Tiện ích nhỏ
   --------------------------------------------------------- */

/** Nhiễu giá trị 1D có hạt giống, trả về [-1, 1]. */
function makeNoise1D(rng, size = 1024) {
  const v = new Float32Array(size);
  for (let i = 0; i < size; i++) v[i] = rng() * 2 - 1;
  return (x) => {
    const xf = Math.floor(x);
    const f = x - xf;
    const i0 = ((xf % size) + size) % size;
    const i1 = (i0 + 1) % size;
    const u = f * f * (3 - 2 * f);
    return v[i0] + (v[i1] - v[i0]) * u;
  };
}

/** Khoảng cách t > 0 dọc tia tới biên siêu elip |x/rx|^4 + |z/rz|^4 = 1 (chữ nhật bo góc). */
function raySquircle(px, pz, dx, dz, rx, rz) {
  const f = (t) => ((px + dx * t) / rx) ** 4 + ((pz + dz * t) / rz) ** 4 - 1;
  if (f(0) >= 0) return 0;
  let lo = 0, hi = 8;
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2;
    if (f(m) < 0) lo = m;
    else hi = m;
  }
  return lo;
}

const colorLerp3 = (a, b, c, t) =>
  t < 0.5 ? a.clone().lerp(b, t * 2) : b.clone().lerp(c, (t - 0.5) * 2);

/* ---------------------------------------------------------
   Trường mẫu sợi (băm không gian) — tính khoảng hở & AO
   --------------------------------------------------------- */
class FiberField {
  constructor(cell) {
    this.cell = cell;
    this.inv = 1 / cell;
    this.x = [];
    this.y = [];
    this.z = [];
    this.r = [];
    this.id = [];
    this.cells = new Map();
  }

  key(ix, iy, iz) {
    return ((ix + 512) * 1024 + (iy + 512)) * 1024 + (iz + 512);
  }

  add(x, y, z, r, id) {
    const i = this.x.length;
    this.x.push(x);
    this.y.push(y);
    this.z.push(z);
    this.r.push(r);
    this.id.push(id);
    const k = this.key(Math.floor(x * this.inv), Math.floor(y * this.inv), Math.floor(z * this.inv));
    let list = this.cells.get(k);
    if (!list) this.cells.set(k, (list = []));
    list.push(i);
  }

  /** Khoảng hở tới bề mặt sợi gần nhất (âm nếu nằm trong sợi), tối đa `cap`. */
  clearance(px, py, pz, cap = 0.24) {
    const inv = this.inv;
    const ix = Math.floor(px * inv), iy = Math.floor(py * inv), iz = Math.floor(pz * inv);
    const X = this.x, Y = this.y, Z = this.z, R = this.r;
    let best = cap;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++) {
          const list = this.cells.get(this.key(ix + a, iy + b, iz + c));
          if (!list) continue;
          for (let n = 0; n < list.length; n++) {
            const i = list[n];
            const dx = X[i] - px, dy = Y[i] - py, dz = Z[i] - pz;
            const d2 = dx * dx + dy * dy + dz * dz;
            const lim = best + R[i];
            if (d2 >= lim * lim) continue;
            const d = Math.sqrt(d2) - R[i];
            if (d < best) best = d;
          }
        }
    return best;
  }

  /** Gom các mẫu của sợi khác quanh một điểm (dùng cho AO theo từng vòng). */
  gather(px, py, pz, reach, selfId, out) {
    out.length = 0;
    const inv = this.inv;
    const ix = Math.floor(px * inv), iy = Math.floor(py * inv), iz = Math.floor(pz * inv);
    const r2 = reach * reach;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++) {
          const list = this.cells.get(this.key(ix + a, iy + b, iz + c));
          if (!list) continue;
          for (let n = 0; n < list.length; n++) {
            const i = list[n];
            if (this.id[i] === selfId) continue;
            const dx = this.x[i] - px, dy = this.y[i] - py, dz = this.z[i] - pz;
            if (dx * dx + dy * dy + dz * dz < r2) out.push(i);
          }
        }
    return out;
  }

  /** Ước lượng che khuất (góc khối có trọng số cos) từ danh sách mẫu đã gom. */
  occlusion(list, px, py, pz, nx, ny, nz, R, seg) {
    let occ = 0;
    const R2 = R * R;
    for (let n = 0; n < list.length; n++) {
      const i = list[n];
      const dx = this.x[i] - px, dy = this.y[i] - py, dz = this.z[i] - pz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > R2 || d2 < 1e-8) continue;
      const d = Math.sqrt(d2);
      const cosA = (dx * nx + dy * ny + dz * nz) / d;
      if (cosA <= 0.02) continue;
      const r = this.r[i];
      const dd = Math.max(d, r + 0.015);
      const fall = 1 - d / R;
      occ += ((2 * r * seg) / (dd * dd)) * cosA * fall * fall * 0.3183;
    }
    return occ;
  }
}

/* ---------------------------------------------------------
   Dựng ống sợi (tiết diện elip, gộp chung một BufferGeometry)
   --------------------------------------------------------- */
class TubeBuilder {
  constructor(withAux = false) {
    this.pos = [];
    this.nor = [];
    this.uv = [];
    this.col = [];
    this.aux = withAux ? [] : null;
    this.index = [];
    this.count = 0;
    this.tris = 0;
    this._list = [];
  }

  /**
   * ring: { n, c:Float32Array(3n), u:Float32Array(3n), a, b:Float32Array(n),
   *         col:Float32Array(3n), aux?:Float32Array(2n) }
   * shade(i, x,y,z) → hệ số tối theo chiều cao/vị trí; ao: { field, fid, R, seg, k, max }
   */
  add(ring, radial, uvScale, ao, shade) {
    const { n, c, u, a, b, col, aux } = ring;
    const base = this.count;
    const T = new THREE.Vector3(), U = new THREE.Vector3(), V = new THREE.Vector3();
    let s = 0;
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
      T.set(c[i1 * 3] - c[i0 * 3], c[i1 * 3 + 1] - c[i0 * 3 + 1], c[i1 * 3 + 2] - c[i0 * 3 + 2]).normalize();
      if (i > 0) s += Math.hypot(c[i * 3] - c[i * 3 - 3], c[i * 3 + 1] - c[i * 3 - 2], c[i * 3 + 2] - c[i * 3 - 1]);
      U.set(u[i * 3], u[i * 3 + 1], u[i * 3 + 2]);
      U.addScaledVector(T, -U.dot(T)).normalize();
      V.crossVectors(T, U);
      const cx = c[i * 3], cy = c[i * 3 + 1], cz = c[i * 3 + 2];
      const ai = a[i], bi = b[i];
      if (ao) ao.field.gather(cx, cy, cz, ao.R + 0.09, ao.fid, this._list);
      const sh = shade ? shade(i, cx, cy, cz) : 1;
      for (let j = 0; j <= radial; j++) {
        const th = (j / radial) * TAU;
        const cs = Math.cos(th), sn = Math.sin(th);
        const ox = U.x * cs * ai + V.x * sn * bi;
        const oy = U.y * cs * ai + V.y * sn * bi;
        const oz = U.z * cs * ai + V.z * sn * bi;
        let nx = U.x * (cs / ai) + V.x * (sn / bi);
        let ny = U.y * (cs / ai) + V.y * (sn / bi);
        let nz = U.z * (cs / ai) + V.z * (sn / bi);
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl;
        ny /= nl;
        nz /= nl;
        const px = cx + ox, py = cy + oy, pz = cz + oz;
        this.pos.push(px, py, pz);
        this.nor.push(nx, ny, nz);
        this.uv.push(s * uvScale, j / radial);
        let m = sh;
        if (ao) {
          const occ = ao.field.occlusion(this._list, px, py, pz, nx, ny, nz, ao.R, ao.seg);
          m *= 1 - Math.min(ao.max, occ * ao.k);
        }
        this.col.push(col[i * 3] * m, col[i * 3 + 1] * m, col[i * 3 + 2] * m);
        if (this.aux) this.aux.push(aux ? aux[i * 2] : 0, aux ? aux[i * 2 + 1] : 0);
      }
    }
    const rs = radial + 1;
    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < radial; j++) {
        const p0 = base + i * rs + j;
        const p1 = p0 + rs;
        this.index.push(p0, p0 + 1, p1, p0 + 1, p1 + 1, p1);
      }
    }
    this.count += n * rs;
    this.tris += (n - 1) * radial * 2;
  }

  toGeometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.aux) g.setAttribute('aAux', new THREE.Float32BufferAttribute(this.aux, 2));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.index, 1) : new THREE.Uint16BufferAttribute(this.index, 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** Khung vận chuyển song song cho đường tâm → hướng trục lớn U của tiết diện. */
function transportFrames(c, n, rotAt) {
  const u = new Float32Array(n * 3);
  const T = new THREE.Vector3(), U = new THREE.Vector3(), W = new THREE.Vector3(), Q = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
    T.set(c[i1 * 3] - c[i0 * 3], c[i1 * 3 + 1] - c[i0 * 3 + 1], c[i1 * 3 + 2] - c[i0 * 3 + 2]).normalize();
    if (i === 0) {
      U.set(0, 1, 0);
      if (Math.abs(T.y) > 0.9) U.set(1, 0, 0);
    }
    U.addScaledVector(T, -U.dot(T)).normalize();
    const r = rotAt(i);
    W.crossVectors(T, U);
    Q.copy(U).multiplyScalar(Math.cos(r)).addScaledVector(W, Math.sin(r));
    u[i * 3] = Q.x;
    u[i * 3 + 1] = Q.y;
    u[i * 3 + 2] = Q.z;
  }
  return u;
}

/* ---------------------------------------------------------
   Kết cấu vân dọc thớ (CanvasTexture), dùng cho map + bumpMap
   --------------------------------------------------------- */
function makeStriationTexture(rng, { w = 256, h = 64, base = 242, streaks = 110, contrast = 1, pits = 16 } = {}) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d');
  g.fillStyle = `rgb(${base},${base},${base})`;
  g.fillRect(0, 0, w, h);
  const rect = (x, y, rw, rh) => {
    for (let ox = -w; ox <= w; ox += w)
      for (let oy = -h; oy <= h; oy += h) {
        if (x + ox > w || x + ox + rw < 0 || y + oy > h || y + oy + rh < 0) continue;
        g.fillRect(x + ox, y + oy, rw, rh);
      }
  };
  // dải rộng quanh chu vi sợi
  for (let i = 0; i < 9; i++) {
    const v = rng() < 0.5 ? 70 : 255;
    g.fillStyle = `rgba(${v},${v},${v},${0.07 * contrast})`;
    rect(0, rng() * h, w, 2 + rng() * 8);
  }
  // vân mảnh chạy dọc chiều dài sợi
  for (let i = 0; i < streaks; i++) {
    const dark = rng() < 0.64;
    const v = dark ? 52 : 255;
    g.fillStyle = `rgba(${v},${Math.max(0, v - (dark ? 8 : 0))},${Math.max(0, v - (dark ? 18 : 0))},${(0.07 + rng() * 0.22) * contrast})`;
    rect(rng() * w, rng() * h, 24 + rng() * w * 0.9, 0.5 + rng() * 1.7);
  }
  // lỗ/mấu nhỏ kéo dài theo thớ
  for (let i = 0; i < pits; i++) {
    const x = rng() * w, y = rng() * h, rw = 3 + rng() * 9, rh = 0.8 + rng() * 1.4;
    g.fillStyle = `rgba(40,30,20,${(0.12 + rng() * 0.2) * contrast})`;
    rect(x, y, rw, rh);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ---------------------------------------------------------
   Thư giãn va chạm: sợi nằm vắt lên/xuống nhau thay vì xuyên qua
   --------------------------------------------------------- */
function relaxFibers(fibers, iters) {
  const inv = 1 / 0.2;
  const key = (x, y, z) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);
  for (let it = 0; it < iters; it++) {
    const grid = new Map();
    fibers.forEach((f, fi) => {
      f.pts.forEach((p, k) => {
        const kk = key(Math.floor(p[0] * inv), Math.floor(p[1] * inv), Math.floor(p[2] * inv));
        let l = grid.get(kk);
        if (!l) grid.set(kk, (l = []));
        l.push(fi * 1024 + k);
      });
    });
    fibers.forEach((fa, fi) => {
      fa.pts.forEach((A, ka) => {
        const codeA = fi * 1024 + ka;
        const ix = Math.floor(A[0] * inv), iy = Math.floor(A[1] * inv), iz = Math.floor(A[2] * inv);
        for (let a = -1; a <= 1; a++)
          for (let b = -1; b <= 1; b++)
            for (let c = -1; c <= 1; c++) {
              const l = grid.get(key(ix + a, iy + b, iz + c));
              if (!l) continue;
              for (let n = 0; n < l.length; n++) {
                const code = l[n];
                if (code <= codeA) continue;
                const fj = code >> 10;
                if (fj === fi) continue;
                const fb = fibers[fj];
                const kb = code & 1023;
                const B = fb.pts[kb];
                const dx = A[0] - B[0], dy = A[1] - B[1], dz = A[2] - B[2];
                const d2 = dx * dx + dy * dy + dz * dz;
                const minD = fa.rad[ka] + fb.rad[kb] + 0.014;
                if (d2 >= minD * minD) continue;
                const d = Math.sqrt(d2) || 1e-6;
                let vx, vy, vz;
                if (fa.binder || fb.binder) {
                  vx = dx / d;
                  vy = dy / d;
                  vz = dz / d;
                } else {
                  let sy;
                  if (fa.layer !== fb.layer) sy = fa.layer > fb.layer ? 1 : -1;
                  else sy = Math.abs(dy) > 0.004 ? Math.sign(dy) : fa.prio > fb.prio ? 1 : -1;
                  vx = (dx / d) * 0.3;
                  vy = sy * 0.85 + (dy / d) * 0.15;
                  vz = (dz / d) * 0.3;
                  const vl = Math.hypot(vx, vy, vz);
                  vx /= vl;
                  vy /= vl;
                  vz /= vl;
                }
                const push = (minD - d) * 0.46;
                A[0] += vx * push;
                A[1] += vy * push;
                A[2] += vz * push;
                B[0] -= vx * push;
                B[1] -= vy * push;
                B[2] -= vz * push;
              }
            }
      });
    });
    // làm mượt phần dịch chuyển (giữ nguyên độ gợn gốc của sợi)
    for (const f of fibers) {
      const n = f.pts.length;
      const d = f.pts.map((p, k) => [p[0] - f.orig[k][0], p[1] - f.orig[k][1], p[2] - f.orig[k][2]]);
      for (let pass = 0; pass < 2; pass++) {
        const e = d.map((v) => v.slice());
        for (let k = 1; k < n - 1; k++)
          for (let q = 0; q < 3; q++) d[k][q] = e[k][q] * 0.5 + (e[k - 1][q] + e[k + 1][q]) * 0.25;
      }
      for (let k = 0; k < n; k++)
        for (let q = 0; q < 3; q++) f.pts[k][q] = f.orig[k][q] + d[k][q];
    }
  }
}

/* ---------------------------------------------------------
   Đường đi của khí qua khoảng rỗng
   --------------------------------------------------------- */

/** Lấy mẫu lại theo thời gian đều; tốc độ v(s) tăng nhẹ ở chỗ hẹp. */
function pathFromPoints(pts, field, speedAt) {
  const n = pts.length;
  const t = new Float32Array(n);
  for (let i = 1; i < n; i++) {
    const a = pts[i - 1], b = pts[i];
    const ds = a.distanceTo(b);
    t[i] = t[i - 1] + ds / speedAt(b, field);
  }
  const T = t[n - 1];
  const M = 200;
  const out = new Float32Array(M * 3);
  let j = 0;
  for (let m = 0; m < M; m++) {
    const target = (m / (M - 1)) * T;
    while (j < n - 2 && t[j + 1] < target) j++;
    const f = clamp((target - t[j]) / Math.max(1e-6, t[j + 1] - t[j]), 0, 1);
    out[m * 3] = lerp(pts[j].x, pts[j + 1].x, f);
    out[m * 3 + 1] = lerp(pts[j].y, pts[j + 1].y, f);
    out[m * 3 + 2] = lerp(pts[j].z, pts[j + 1].z, f);
  }
  return { pts: out, M, T };
}

/**
 * Quy hoạch động theo từng lát x: mỗi đường đi đơn điệu theo +x, né sợi,
 * ưu tiên chỗ thoáng, bám "làn" riêng và tránh chồng lên đường trước.
 * Sau đó làm mượt, đẩy ra khỏi sợi và kiểm tra lại — loại bỏ đường nào chạm sợi.
 */
function* planAirPaths(field, rng, { count, lanesY, zRange, partR, box, weave = 0 }, paths) {
  const [x0, x1, y0, y1, z0, z1] = box;
  const dx = 0.075, dy = 0.06, dz = 0.075;
  const NX = Math.round((x1 - x0) / dx) + 1;
  const NY = Math.round((y1 - y0) / dy) + 1;
  const NZ = Math.round((z1 - z0) / dz) + 1;
  const NC = NY * NZ;
  const CAP = 0.24;
  const clr = new Float32Array(NX * NC).fill(CAP);
  // "rắc" khoảng cách từ từng mẫu sợi vào lưới (nhanh hơn truy vấn từng ô)
  const FX = field.x, FY = field.y, FZ = field.z, FR = field.r;
  for (let s = 0; s < FX.length; s++) {
    const sx = FX[s], sy = FY[s], sz = FZ[s], r = FR[s];
    const reach = r + CAP, reach2 = reach * reach;
    const ixa = Math.max(0, Math.ceil((sx - reach - x0) / dx)), ixb = Math.min(NX - 1, Math.floor((sx + reach - x0) / dx));
    const iya = Math.max(0, Math.ceil((sy - reach - y0) / dy)), iyb = Math.min(NY - 1, Math.floor((sy + reach - y0) / dy));
    const iza = Math.max(0, Math.ceil((sz - reach - z0) / dz)), izb = Math.min(NZ - 1, Math.floor((sz + reach - z0) / dz));
    for (let ix = ixa; ix <= ixb; ix++) {
      const ex = x0 + ix * dx - sx;
      for (let iy = iya; iy <= iyb; iy++) {
        const ey = y0 + iy * dy - sy;
        const exy = ex * ex + ey * ey;
        if (exy > reach2) continue;
        const row = ix * NC + iy * NZ;
        for (let iz = iza; iz <= izb; iz++) {
          const ez = z0 + iz * dz - sz;
          const d2 = exy + ez * ez;
          if (d2 > reach2) continue;
          const d = Math.sqrt(d2) - r;
          if (d < clr[row + iz]) clr[row + iz] = d;
        }
      }
    }
  }
  const INF = 1e9;
  const MINC = partR + 0.03;
  const base = new Float32Array(NX * NC);
  for (let i = 0; i < base.length; i++) {
    const c = clr[i];
    base[i] = c < MINC ? INF : 1 + 1.7 * (1 - smoothstep(MINC, 0.2, c));
  }
  const usage = new Float32Array(NX * NC);
  const trans = new Float32Array(9);
  for (let a = -1; a <= 1; a++)
    for (let b = -1; b <= 1; b++) trans[(a + 1) * 3 + (b + 1)] = 2.6 * (Math.hypot(dx, a * dy, b * dz) / dx - 1);
  let prev = new Float32Array(NC), cur = new Float32Array(NC);
  const back = new Int8Array(NX * NC);
  const laneY = new Float32Array(NX * NY);
  const laneZ = new Float32Array(NZ);
  yield;

  for (let p = 0; p < count; p++) {
    const yL = lanesY[p % lanesY.length] + (rng() - 0.5) * 0.07;
    const zL = lerp(zRange[0], zRange[1], (p + 0.5) / count) + (rng() - 0.5) * 0.08;
    // làn cao độ uốn lượn theo x → đường khí phải len qua kẽ giữa các sợi của một lớp
    const wA = weave * (0.6 + rng() * 0.6), wF = 0.9 + rng() * 0.8, wP = rng() * TAU;
    for (let ix = 0; ix < NX; ix++) {
      const ly = yL + wA * Math.sin((x0 + ix * dx) * wF + wP);
      for (let iy = 0; iy < NY; iy++) {
        const ey = y0 + iy * dy - ly;
        laneY[ix * NY + iy] = 5 * ey * ey;
      }
    }
    for (let iz = 0; iz < NZ; iz++) {
      const ez = z0 + iz * dz - zL;
      laneZ[iz] = 1.4 * ez * ez;
    }
    for (let c = 0; c < NC; c++)
      prev[c] = base[c] >= INF ? INF : base[c] + laneY[Math.floor(c / NZ)] + laneZ[c % NZ] + usage[c];
    for (let ix = 1; ix < NX; ix++) {
      const off = ix * NC;
      for (let iy = 0; iy < NY; iy++)
        for (let iz = 0; iz < NZ; iz++) {
          const c = iy * NZ + iz;
          const bc = base[off + c];
          if (bc >= INF) {
            cur[c] = INF;
            continue;
          }
          let best = INF, bi = 4;
          for (let a = -1; a <= 1; a++) {
            const ny = iy + a;
            if (ny < 0 || ny >= NY) continue;
            for (let b = -1; b <= 1; b++) {
              const nz = iz + b;
              if (nz < 0 || nz >= NZ) continue;
              const v = prev[ny * NZ + nz] + trans[(a + 1) * 3 + (b + 1)];
              if (v < best) {
                best = v;
                bi = (a + 1) * 3 + (b + 1);
              }
            }
          }
          if (best >= INF) {
            cur[c] = INF;
            continue;
          }
          cur[c] = best + bc + laneY[ix * NY + iy] + laneZ[iz] + usage[off + c];
          back[off + c] = bi;
        }
      const sw = prev;
      prev = cur;
      cur = sw;
    }
    let bestC = -1, bestV = INF;
    for (let c = 0; c < NC; c++)
      if (prev[c] < bestV) {
        bestV = prev[c];
        bestC = c;
      }
    if (bestC < 0) {
      yield;
      continue;
    }
    // truy vết ngược
    const cells = new Int32Array(NX);
    let c = bestC;
    for (let ix = NX - 1; ix >= 0; ix--) {
      cells[ix] = c;
      if (ix > 0) {
        const bi = back[ix * NC + c];
        const a = Math.floor(bi / 3) - 1, b = (bi % 3) - 1;
        c = (Math.floor(c / NZ) + a) * NZ + ((c % NZ) + b);
      }
    }
    // ghi "đông đúc" để đường sau tách ra
    for (let ix = 0; ix < NX; ix++) {
      const cy = Math.floor(cells[ix] / NZ), cz = cells[ix] % NZ;
      for (let a = -2; a <= 2; a++)
        for (let b = -2; b <= 2; b++) {
          const ny = cy + a, nz = cz + b;
          if (ny < 0 || ny >= NY || nz < 0 || nz >= NZ) continue;
          usage[ix * NC + ny * NZ + nz] += 0.9 * Math.exp(-(a * a + b * b) / 2.2);
        }
    }
    // sang toạ độ, làm mượt, đẩy khỏi sợi
    const pts = [];
    for (let ix = 0; ix < NX; ix++) {
      const cy = Math.floor(cells[ix] / NZ), cz = cells[ix] % NZ;
      pts.push(new THREE.Vector3(x0 + ix * dx, y0 + cy * dy, z0 + cz * dz));
    }
    const smooth = (w) => {
      const e = pts.map((v) => v.clone());
      for (let i = 1; i < pts.length - 1; i++) {
        pts[i].y = lerp(e[i].y, (e[i - 1].y + e[i + 1].y) * 0.5, w);
        pts[i].z = lerp(e[i].z, (e[i - 1].z + e[i + 1].z) * 0.5, w);
      }
    };
    for (let k = 0; k < 5; k++) smooth(0.5);
    const TARGET = partR + 0.035;
    for (let it = 0; it < 6; it++) {
      for (const q of pts) {
        const cl = field.clearance(q.x, q.y, q.z, 0.3);
        if (cl >= TARGET) continue;
        const h = 0.012;
        const gy = field.clearance(q.x, q.y + h, q.z, 0.3) - field.clearance(q.x, q.y - h, q.z, 0.3);
        const gz = field.clearance(q.x, q.y, q.z + h, 0.3) - field.clearance(q.x, q.y, q.z - h, 0.3);
        const gl = Math.hypot(gy, gz);
        if (gl < 1e-6) continue;
        q.y += (gy / gl) * (TARGET - cl);
        q.z += (gz / gl) * (TARGET - cl);
      }
      if (it < 5) smooth(0.25);
    }
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const sp = curve.getSpacedPoints(280);
    let ok = true;
    for (const q of sp) {
      if (field.clearance(q.x, q.y, q.z, 0.3) < partR + 0.008) {
        ok = false;
        break;
      }
    }
    if (ok) {
      paths.push(
        pathFromPoints(sp, field, (q, f) => {
          const cl = f.clearance(q.x, q.y, q.z, 0.3);
          return 1 + 0.55 * (1 - smoothstep(0.05, 0.2, cl));
        })
      );
    }
    yield;
  }
  return paths;
}

/* ---------------------------------------------------------
   PRESET: XƠ DỪA
   --------------------------------------------------------- */
function buildCoir(rng, { coarse }) {
  const T0 = performance.now();
  const timings = {};
  const noise = makeNoise1D(rng, 1024);
  const RX = 1.75, RZ = 1.0;
  // 5 lớp xếp chéo nhau, đủ thưa để khe giữa các lớp thành rãnh thoáng khí
  const LAYERS = [
    { y: -0.52, n: 19, dir: 4 },
    { y: -0.26, n: 18, dir: 92 },
    { y: 0.0, n: 18, dir: -42 },
    { y: 0.26, n: 17, dir: 48 },
    { y: 0.52, n: 14, dir: 128 },
  ];
  const dark = new THREE.Color(0x8a6a4b);
  const mid = new THREE.Color(BRAND.beige);
  const light = new THREE.Color(0xcfb791);
  const fibers = [];

  const addFiber = (x0, y0, z0, x1, y1, z1, layer, binder) => {
    const L = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
    const n = Math.max(6, Math.ceil(L / 0.09)) + 1;
    const ux = (x1 - x0) / L, uy = (y1 - y0) / L, uz = (z1 - z0) / L;
    let px = -uz, pz = ux;
    const pl = Math.hypot(px, pz) || 1;
    px /= pl;
    pz /= pl;
    const qx = uy * pz, qy = uz * px - ux * pz, qz = -uy * px;
    // gợn sóng dài, mềm + "uốn" nhỏ đặc trưng của xơ dừa
    const ampL = 0.05 + rng() * 0.08, ampV = binder ? 0.03 : 0.01 + rng() * 0.016;
    const o1 = rng() * 500, o2 = rng() * 500, o3 = rng() * 500;
    const fL = 0.38 + rng() * 0.3, fV = 0.5 + rng() * 0.4;
    const crimp = 0.003 + rng() * 0.006, fc = 1.4 + rng() * 0.9;
    const r0 = 0.013 + Math.pow(rng(), 1.4) * 0.022;
    const tip = 0.5 + rng() * 0.3;
    const pts = [], rad = [];
    for (let k = 0; k < n; k++) {
      const t = k / (n - 1), s = t * L;
      const lat = ampL * noise(o1 + s * fL) + crimp * Math.sin(TAU * s * fc + o1);
      const ver = ampV * noise(o2 + s * fV) + crimp * 0.7 * Math.cos(TAU * s * fc * 1.3 + o2);
      pts.push([
        x0 + (x1 - x0) * t + px * lat + qx * ver,
        y0 + (y1 - y0) * t + qy * ver,
        z0 + (z1 - z0) * t + pz * lat + qz * ver,
      ]);
      const e = Math.min(s, L - s);
      rad.push(r0 * (1 + 0.14 * noise(o3 + s * 1.6)) * lerp(tip, 1, smoothstep(0, 0.22, e)));
    }
    fibers.push({
      pts,
      orig: pts.map((p) => p.slice()),
      rad,
      r0,
      layer,
      binder,
      prio: rng(),
      col: colorLerp3(dark, mid, light, rng()),
      ell: 1 + rng() * 0.25,
      rot: rng() * TAU,
      twist: (rng() - 0.5) * 1.2,
      cn: rng() * 500,
    });
  };

  LAYERS.forEach((Ly, li) => {
    let made = 0, guard = 0;
    while (made < Ly.n && guard++ < Ly.n * 30) {
      let cx, cz;
      do {
        cx = (rng() * 2 - 1) * RX;
        cz = (rng() * 2 - 1) * RZ;
      } while ((cx / RX) ** 4 + (cz / RZ) ** 4 > 1);
      const ang = (Ly.dir + (rng() * 2 - 1) * 36) * DEG;
      const ux = Math.cos(ang), uz = Math.sin(ang);
      const half = (2.8 + rng() * 1.8) / 2;
      const lim = 1.0 + rng() * 0.22;
      const a = Math.min(half, raySquircle(cx, cz, -ux, -uz, RX * lim, RZ * lim));
      const b = Math.min(half, raySquircle(cx, cz, ux, uz, RX * lim, RZ * lim));
      if (a + b < 1.0) continue;
      const yb = Ly.y + (rng() * 2 - 1) * 0.035, slope = (rng() * 2 - 1) * 0.03;
      addFiber(cx - ux * a, yb - slope * a, cz - uz * a, cx + ux * b, yb + slope * b, cz + uz * b, li, false);
      made++;
    }
  });
  // vài sợi "khâu" xuyên qua các lớp (như thảm xơ được xăm kim)
  for (let k = 0; k < 9; k++) {
    let cx, cz;
    do {
      cx = (rng() * 2 - 1) * RX * 0.82;
      cz = (rng() * 2 - 1) * RZ * 0.7;
    } while ((cx / (RX * 0.82)) ** 4 + (cz / (RZ * 0.7)) ** 4 > 1);
    const ang = rng() * TAU, hl = 0.35 + rng() * 0.3;
    const ux = Math.cos(ang) * hl, uz = Math.sin(ang) * hl;
    addFiber(cx - ux, -0.58, cz - uz, cx + ux, 0.58, cz + uz, -1, true);
  }

  relaxFibers(fibers, 12);
  timings.relax = performance.now() - T0;

  // đường tâm mượt → vòng tiết diện
  const field = new FiberField(0.32);
  const rings = [];
  let yMin = Infinity, yMax = -Infinity;
  const fit = [];
  fibers.forEach((f, fi) => {
    const curve = new THREE.CatmullRomCurve3(f.pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'centripetal');
    const len = curve.getLength();
    const segs = Math.max(8, Math.ceil(len / 0.09));
    const cps = curve.getSpacedPoints(segs);
    const n = segs + 1;
    const c = new Float32Array(n * 3), a = new Float32Array(n), b = new Float32Array(n), col = new Float32Array(n * 3);
    const nc = f.rad.length;
    for (let i = 0; i < n; i++) {
      const t = i / segs;
      c[i * 3] = cps[i].x;
      c[i * 3 + 1] = cps[i].y;
      c[i * 3 + 2] = cps[i].z;
      const x = t * (nc - 1), k = Math.min(nc - 2, Math.floor(x));
      const r = lerp(f.rad[k], f.rad[k + 1], x - k);
      a[i] = r * f.ell;
      b[i] = r / f.ell;
      const v = 1 + 0.07 * noise(f.cn + t * len * 1.3);
      col[i * 3] = f.col.r * v;
      col[i * 3 + 1] = f.col.g * v;
      col[i * 3 + 2] = f.col.b * v;
      field.add(cps[i].x, cps[i].y, cps[i].z, r * f.ell, fi);
      yMin = Math.min(yMin, cps[i].y - r);
      yMax = Math.max(yMax, cps[i].y + r);
      if (i % 3 === 0 || i === n - 1) fit.push(cps[i].x, cps[i].y, cps[i].z);
    }
    const u = transportFrames(c, n, (i) => f.rot + f.twist * (i / segs));
    rings.push({ ring: { n, c, u, a, b, col }, radial: f.r0 < 0.021 ? 5 : 6, fi });
  });
  timings.rings = performance.now() - T0;

  const tb = new TubeBuilder(false);
  const shade = (i, x, y) => lerp(0.72, 1.0, smoothstep(yMin + 0.05, yMax - 0.05, y));
  for (const R of rings) {
    tb.add(R.ring, R.radial, 1 / 0.7, { field, fid: R.fi, R: 0.26, seg: 0.09, k: 0.9, max: 0.55 }, shade);
  }
  const geometry = tb.toGeometry();
  timings.geometry = performance.now() - T0;

  // đường khí: chạy ở các khe giữa các lớp và len giữa các sợi (tính dần, không chặn khung hình đầu)
  const mids = [];
  for (let i = 0; i < LAYERS.length - 1; i++) mids.push((LAYERS[i].y + LAYERS[i + 1].y) * 0.5);
  const lanesY = [mids[2], mids[1], mids[3], mids[0], mids[2], mids[1]];
  const pathJob = (out) =>
    planAirPaths(
      field,
      mulberry32(0xa1e),
      {
        count: coarse ? 14 : 22,
        lanesY,
        zRange: [-0.55, 0.72],
        partR: 0.022,
        weave: 0.16,
        box: [-2.45, 2.45, -0.66, 0.66, -1.05, 1.05],
      },
      out
    );

  return {
    geometry,
    field,
    fit: new Float32Array(fit),
    tris: tb.tris,
    yMin,
    yMax,
    pathJob,
    pad: 0.06,
    timings,
    shadowY: yMin - 0.2,
    shadowR: [2.8, 2.0],
  };
}

/* ---------------------------------------------------------
   PRESET: COTTON (vải dệt trơn từ sợi dẹt xoắn)
   --------------------------------------------------------- */
function buildCotton(rng, { coarse }) {
  const noise = makeNoise1D(rng, 1024);
  const N = 5, G = 0.56, H = 0.098, RH = 0.066, A = 0.04, B = 0.0125, FPY = 6, PITCH = 0.92;
  const half = ((N - 1) / 2) * G;
  const E = half + 0.3;
  const up = new THREE.Vector3(0, 1, 0);
  const cream = new THREE.Color(BRAND.cream);
  const white = new THREE.Color(0xffffff);
  const warm = new THREE.Color(0xe8dfcb);
  const field = new FiberField(0.3);
  const rings = [];
  const fit = [];
  let fid = 0;

  const yarns = [];
  for (let i = 0; i < N; i++) yarns.push({ dir: 'x', off: -half + i * G, idx: i });
  for (let j = 0; j < N; j++) yarns.push({ dir: 'z', off: -half + j * G, idx: j });

  const T = new THREE.Vector3(), Nn = new THREE.Vector3(), Bn = new THREE.Vector3();
  const er = new THREE.Vector3(), ec = new THREE.Vector3(), U = new THREE.Vector3();

  for (const y of yarns) {
    const sign = y.dir === 'x' ? 1 : -1;
    const ph = rng() * TAU;
    const wobA = 0.01 + rng() * 0.012, wobO = rng() * 300;
    const axis = (s, out) => {
      const env = 1 - smoothstep(E - 0.22, E + 0.12, Math.abs(s));
      const und = sign * H * Math.cos((Math.PI * (s + half)) / G + Math.PI * y.idx) * env;
      const droop = -0.07 * smoothstep(E, E + 0.45, Math.abs(s)) ** 2;
      const lat = y.off + wobA * noise(wobO + s * 1.3);
      if (y.dir === 'x') out.set(s, und + droop, lat);
      else out.set(lat, und + droop, s);
      return out;
    };
    const P0 = new THREE.Vector3(), P1 = new THREE.Vector3(), P2 = new THREE.Vector3();
    for (let k = 0; k < FPY; k++) {
      const endL = -(E + 0.06 + rng() * 0.17), endR = E + 0.06 + rng() * 0.17;
      const segs = Math.ceil((endR - endL) / 0.058);
      const n = segs + 1;
      const spread = 0.4 + rng() * 1.0, lift = (rng() - 0.4) * 0.1, curlO = rng() * 300;
      const tint = rng();
      const fc = tint < 0.6 ? cream.clone().lerp(white, tint * 0.9) : cream.clone().lerp(warm, (tint - 0.6) * 1.6);
      const c = new Float32Array(n * 3), u = new Float32Array(n * 3), a = new Float32Array(n), b = new Float32Array(n);
      const col = new Float32Array(n * 3), aux = new Float32Array(n * 2);
      const swayPh = rng() * TAU;
      for (let i = 0; i < n; i++) {
        const s = lerp(endL, endR, i / segs);
        const f = smoothstep(E - 0.04, E + 0.3, Math.abs(s));
        axis(s, P0);
        axis(s + 0.01, P2);
        axis(s - 0.01, P1);
        T.subVectors(P2, P1).normalize();
        Nn.copy(up).addScaledVector(T, -up.dot(T)).normalize();
        Bn.crossVectors(T, Nn);
        const sEff = Math.sign(s) * (Math.min(Math.abs(s), E) + Math.max(0, Math.abs(s) - E) * 0.35);
        const psi = (TAU * sEff) / PITCH + (TAU * k) / FPY + ph;
        const R = RH * (1 + f * spread);
        er.copy(Nn).multiplyScalar(Math.cos(psi)).addScaledVector(Bn, Math.sin(psi));
        ec.copy(Nn).multiplyScalar(-Math.sin(psi)).addScaledVector(Bn, Math.cos(psi));
        const curl = f * 0.02 * noise(curlO + s * 5);
        c[i * 3] = P0.x + er.x * R + ec.x * curl;
        c[i * 3 + 1] = P0.y + er.y * R + ec.y * curl + f * f * lift;
        c[i * 3 + 2] = P0.z + er.z * R + ec.z * curl;
        // xoắn dẹt đặc trưng của sợi cotton (convolution)
        const phi = 0.32 * Math.sin((TAU * s) / 0.34 + k * 1.9) + f * 1.4 * noise(curlO + s * 2.4);
        U.copy(ec).multiplyScalar(Math.cos(phi)).addScaledVector(er, Math.sin(phi));
        u[i * 3] = U.x;
        u[i * 3 + 1] = U.y;
        u[i * 3 + 2] = U.z;
        const dEnd = Math.min(s - endL, endR - s);
        const tp = lerp(0.3, 1, smoothstep(0, 0.09, dEnd));
        a[i] = A * tp * (1 - 0.15 * f);
        b[i] = B * tp;
        const v = 1 + 0.03 * noise(curlO + s * 2.2);
        col[i * 3] = fc.r * v;
        col[i * 3 + 1] = fc.g * v;
        col[i * 3 + 2] = fc.b * v;
        aux[i * 2] = f * f;
        aux[i * 2 + 1] = swayPh;
        field.add(c[i * 3], c[i * 3 + 1], c[i * 3 + 2], A * tp, fid);
        if (i % 4 === 0) fit.push(c[i * 3], c[i * 3 + 1], c[i * 3 + 2]);
      }
      rings.push({ ring: { n, c, u, a, b, col, aux }, fi: fid++ });
    }
  }

  // vài sợi rời nằm vắt trên mặt vải — thấy rõ dạng dải dẹt, xoắn
  const strays = 0;
  for (let m = 0; m < strays; m++) {
    const sx = (rng() * 2 - 1) * 0.95, sz = (rng() * 2 - 1) * 0.95;
    const ang = rng() * TAU, len = 0.75 + rng() * 0.75;
    const segs = Math.ceil(len / 0.034), n = segs + 1;
    const ux = Math.cos(ang), uz = Math.sin(ang);
    const o = rng() * 300;
    const c = new Float32Array(n * 3), u = new Float32Array(n * 3), a = new Float32Array(n), b = new Float32Array(n);
    const col = new Float32Array(n * 3), aux = new Float32Array(n * 2);
    const contact = new Float32Array(n);
    const fc = cream.clone().lerp(white, 0.5 + rng() * 0.5);
    const swayPh = rng() * TAU;
    const aw = A * 0.85, bw = B * 0.9;
    for (let i = 0; i < n; i++) {
      const s = (i / segs - 0.5) * len;
      const lat = 0.06 * noise(o + s * 2.2);
      const x = sx + ux * s - uz * lat, z = sz + uz * s + ux * lat;
      c[i * 3] = x;
      c[i * 3 + 2] = z;
      // "thả" sợi xuống tới khi chạm mặt vải
      let yy = 0.5;
      while (yy > -0.2 && field.clearance(x, yy, z, 0.2) > aw + 0.004) yy -= 0.01;
      contact[i] = yy;
    }
    const yv = Float32Array.from(contact);
    for (let it = 0; it < 30; it++)
      for (let i = 1; i < n - 1; i++) yv[i] = Math.max(contact[i], (yv[i - 1] + yv[i + 1]) * 0.5 - 0.003);
    for (let i = 0; i < n; i++) {
      const t = i / segs;
      c[i * 3 + 1] = yv[i];
      const phi = 0.7 * Math.sin(TAU * t * 1.6 + o);
      // khung: trục lớn nằm ngang, xoay quanh tiếp tuyến
      const cs = Math.cos(phi), sn = Math.sin(phi);
      u[i * 3] = -uz * cs;
      u[i * 3 + 1] = sn;
      u[i * 3 + 2] = ux * cs;
      const tp = lerp(0.3, 1, smoothstep(0, 0.12, Math.min(t, 1 - t) * len));
      a[i] = aw * tp;
      b[i] = bw * tp;
      col[i * 3] = fc.r;
      col[i * 3 + 1] = fc.g;
      col[i * 3 + 2] = fc.b;
      aux[i * 2] = 0.35 * smoothstep(0.0, 0.5, Math.abs(t - 0.5));
      aux[i * 2 + 1] = swayPh;
    }
    for (let i = 0; i < n; i++) field.add(c[i * 3], c[i * 3 + 1], c[i * 3 + 2], aw * 0.9, fid);
    rings.push({ ring: { n, c, u, a, b, col, aux }, fi: fid++ });
  }

  const tb = new TubeBuilder(true);
  const shade = (i, x, y) => lerp(0.8, 1.0, smoothstep(-0.2, 0.2, y));
  for (const R of rings) tb.add(R.ring, 6, 1 / 0.6, { field, fid: R.fi, R: 0.22, seg: 0.058, k: 0.7, max: 0.5 }, shade);
  const geometry = tb.toGeometry();

  // hơi ẩm: đi lên thẳng qua các kẽ hở giữa các sợi ngang/dọc
  const perHole = coarse ? 1 : 2;
  const partR = 0.016;
  const pathJob = function* (paths) {
  const prng = mulberry32(0x5ea);
  for (let i = 0; i < N - 1; i++)
    for (let j = 0; j < N - 1; j++) {
      yield;
      const hx = -half + (j + 0.5) * G, hz = -half + (i + 0.5) * G;
      for (let k = 0; k < perHole; k++) {
        for (let attempt = 0; attempt < 6; attempt++) {
          const jit = 0.07 * (1 - attempt / 6);
          const px = hx + (prng() * 2 - 1) * jit, pz = hz + (prng() * 2 - 1) * jit;
          const p1 = prng() * TAU, p2 = prng() * TAU;
          const driftX = (prng() * 2 - 1) * 0.22, driftZ = (prng() * 2 - 1) * 0.22;
          const pts = [];
          let ok = true;
          for (let s = 0; s <= 120; s++) {
            const yy = lerp(-0.72, 1.02, s / 120);
            const up2 = smoothstep(0.2, 1.02, yy) ** 1.5;
            const q = new THREE.Vector3(
              px + 0.03 * Math.sin(yy * 2.3 + p1) + driftX * up2,
              yy,
              pz + 0.03 * Math.cos(yy * 1.9 + p2) + driftZ * up2
            );
            if (field.clearance(q.x, q.y, q.z, 0.2) < partR + 0.03) {
              ok = false;
              break;
            }
            pts.push(q);
          }
          if (!ok) continue;
          paths.push(pathFromPoints(pts, field, (q) => 1 - 0.4 * smoothstep(0.3, 1.02, q.y)));
          break;
        }
      }
    }
  return paths;
  };
  // cột hơi phía trên cũng được đưa vào khung hình
  for (const yy of [0.78]) for (const s of [-1, 1]) for (const t of [-1, 1]) fit.push(s * 0.75, yy, t * 0.75);

  return {
    geometry,
    field,
    fit: new Float32Array(fit),
    tris: tb.tris,
    yMin: -0.3,
    yMax: 0.3,
    pathJob,
    pad: 0.06,
    timings: {},
    shadowY: -0.95,
    shadowR: [2.8, 2.8],
  };
}

/* ---------------------------------------------------------
   Hệ hạt (khí / hơi ẩm) chạy dọc đường đã tính sẵn
   --------------------------------------------------------- */
const POINTS_VERT = /* glsl */ `
attribute float aAlpha;
attribute float aSize;
attribute float aTrail;
uniform float uScale;
uniform vec3 uCutN;
uniform float uCut;
varying float vAlpha;
varying float vTrail;
void main() {
  float cutFade = 1.0 - smoothstep(uCut - 0.16, uCut + 0.02, dot(position, uCutN));
  vAlpha = aAlpha * cutFade;
  vTrail = aTrail;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uScale / max(0.1, -mv.z);
  if (vAlpha < 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

const POINTS_FRAG = /* glsl */ `
uniform vec3 uCore;
uniform vec3 uRim;
uniform vec3 uTrail;
uniform float uRimA;
uniform float uGhost;
varying float vAlpha;
varying float vTrail;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = length(q);
  if (r > 1.0) discard;
  // đầu hạt: lõi sáng + viền mảnh để nổi trên mọi nền; đuôi: vệt mềm, đậm hơn chút
  float head = 1.0 - step(0.001, vTrail);
  float core = 1.0 - smoothstep(0.5, 0.7, r);
  float ring = smoothstep(0.46, 0.68, r) * (1.0 - smoothstep(0.78, 0.98, r));
  float hl = 1.0 - smoothstep(0.0, 0.95, length(q - vec2(-0.25, -0.28)));
  vec3 coreCol = uCore * mix(0.96, 1.02, hl);
  float rimA = ring * uRimA;
  float aHead = core + (1.0 - core) * rimA;
  vec3 cHead = (coreCol * core + uRim * (1.0 - core) * rimA) / max(aHead, 1e-4);
  float aTrail = (1.0 - smoothstep(0.15, 1.0, r)) * 0.85;
  vec3 col = mix(uTrail, cHead, head);
  float a = mix(aTrail, aHead, head);
  gl_FragColor = vec4(col, a * vAlpha * uGhost);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function createParticles(paths, cfg, sharedUniforms) {
  const rng = mulberry32(cfg.seed);
  const heads = [];
  paths.forEach((p, pi) => {
    for (let h = 0; h < cfg.heads; h++) {
      heads.push({
        p,
        u: (h + rng() * 0.7) / cfg.heads,
        rate: (cfg.speed / p.T) * (0.85 + rng() * 0.3),
        th: rng() * 0.9,
        size: 0.7 + rng() * 0.55,
      });
    }
  });
  const K = cfg.trail;
  const per = K + 1;
  const count = heads.length * per;
  const pos = new Float32Array(count * 3);
  const alpha = new Float32Array(count);
  const size = new Float32Array(count);
  const trail = new Float32Array(count);
  heads.forEach((h, i) => {
    for (let k = 0; k <= K; k++) {
      const idx = i * per + k;
      const t = K ? k / K : 0;
      trail[idx] = t;
      size[idx] = lerp(cfg.sizeHead, cfg.sizeTail, t) * h.size;
    }
  });
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const alphaAttr = new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('aAlpha', alphaAttr);
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aTrail', new THREE.BufferAttribute(trail, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);

  const uniforms = {
    uScale: { value: 300 },
    uCore: { value: new THREE.Color(cfg.core) },
    uRim: { value: new THREE.Color(cfg.rim) },
    uTrail: { value: new THREE.Color(cfg.trailColor) },
    uRimA: { value: cfg.rimA },
    uCutN: sharedUniforms.uCutN,
    uCut: sharedUniforms.uCut,
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uGhost: { value: 1 } },
    vertexShader: POINTS_VERT,
    fragmentShader: POINTS_FRAG,
    transparent: true,
    depthWrite: false,
  });
  // lượt 'bóng mờ': phần hạt đang đi khuất sau sợi vẫn hiện rất nhạt → dòng khí liền mạch
  const ghostMat = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uGhost: { value: cfg.ghost } },
    vertexShader: POINTS_VERT,
    fragmentShader: POINTS_FRAG,
    transparent: true,
    depthWrite: false,
    depthFunc: THREE.GreaterDepth,
  });
  const group = new THREE.Group();
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 3;
  const ghost = new THREE.Points(geo, ghostMat);
  ghost.frustumCulled = false;
  ghost.renderOrder = 2;
  group.add(ghost, points);

  const sample = (p, u, out, o) => {
    const x = clamp(u, 0, 1) * (p.M - 1);
    const i = Math.min(p.M - 2, Math.floor(x));
    const f = x - i;
    const a = p.pts;
    out[o] = a[i * 3] + (a[i * 3 + 3] - a[i * 3]) * f;
    out[o + 1] = a[i * 3 + 1] + (a[i * 3 + 4] - a[i * 3 + 1]) * f;
    out[o + 2] = a[i * 3 + 2] + (a[i * 3 + 5] - a[i * 3 + 2]) * f;
  };

  /** advance: giây đã nhân tốc độ; amount: 0..1; trailMul: kéo dài vệt (tư thế tĩnh). */
  function update(advance, amount, trailMul = 1) {
    for (let i = 0; i < heads.length; i++) {
      const h = heads[i];
      const step = cfg.trailStep * trailMul * h.rate;
      const cycle = 1 + K * step + 0.02;
      h.u += advance * h.rate;
      if (h.u >= cycle) h.u -= cycle;
      const act = smoothstep(h.th, h.th + 0.1, amount);
      for (let k = 0; k <= K; k++) {
        const idx = i * per + k;
        const u = h.u - k * step;
        let a = 0;
        if (act > 0 && u > 0 && u < 1) {
          const ends = smoothstep(0, cfg.fadeIn, u) * (1 - smoothstep(1 - cfg.fadeOut, 1, u));
          a = act * ends * Math.pow(1 - k / (K + 1), 1.2) * cfg.opacity;
        }
        alpha[idx] = a;
        if (a > 0) sample(h.p, u, pos, idx * 3);
      }
    }
    posAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
  }

  return {
    group,
    update,
    count,
    setScale: (v) => (uniforms.uScale.value = v),
    dispose: () => (geo.dispose(), mat.dispose(), ghostMat.dispose()),
  };
}

/* ---------------------------------------------------------
   Chèn shader: cắt lộ (reveal), mặt cắt, "thở" của vải
   --------------------------------------------------------- */
const BREATHE_GLSL = /* glsl */ `
  transformed.y += uBreath * 0.03 * sin(uTime * 0.85 + position.x * 1.25 + position.z * 0.55)
                 * (0.65 + 0.35 * cos(uTime * 0.5 - position.z * 1.1));
  transformed.xz += uBreath * aAux.x * 0.05 * vec2(sin(uTime * 1.1 + aAux.y), cos(uTime * 0.9 + aAux.y * 1.3));
`;

function patchFiberShader(shader, U, { breathe, depth }) {
  Object.assign(shader.uniforms, { uCutN: U.uCutN, uCut: U.uCut, uTime: U.uTime, uBreath: U.uBreath, uCapTint: U.uCapTint });
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
      ${breathe ? 'attribute vec2 aAux;' : ''}
      uniform float uTime;
      uniform float uBreath;
      varying vec3 vObjPos;`
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      ${breathe ? BREATHE_GLSL : ''}
      vObjPos = transformed;`
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      uniform vec3 uCutN;
      uniform float uCut;
      uniform vec3 uCapTint;
      varying vec3 vObjPos;`
    )
    .replace('void main() {', `void main() {\n  if (dot(vObjPos, uCutN) > uCut) discard;`);
  if (!depth) {
    // mặt trong của ống chỉ lộ ra ở mặt cắt → tô như tiết diện đặc, sáng hơn
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `#include <opaque_fragment>
      if (!gl_FrontFacing) gl_FragColor.rgb = vColor.rgb * uCapTint;`
    );
  }
}

/* ---------------------------------------------------------
   Khung hình: khoảng cách camera để vừa vật thể theo tỉ lệ khung
   --------------------------------------------------------- */
function fitView(P, pad, yaw, el, aspect, fov, margin, target) {
  const tv = Math.tan(fov / 2) * margin, th = tv * aspect;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), ce = Math.cos(el), se = Math.sin(el);
  let ox = 0, oy = 0, D = 0;
  for (let iter = 0; iter < 3; iter++) {
    D = 0;
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i], y = P[i + 1] - target[1], z = P[i + 2];
      const xr = x * cy + z * sy - target[0], zr = -x * sy + z * cy - target[2];
      const X = Math.abs(xr - ox) + pad, Y = Math.abs(y * ce - zr * se - oy) + pad, Z = y * se + zr * ce;
      D = Math.max(D, Z + X / th, Z + Y / tv);
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i], y = P[i + 1] - target[1], z = P[i + 2];
      const xr = x * cy + z * sy - target[0], zr = -x * sy + z * cy - target[2];
      const Z = y * se + zr * ce, depth = Math.max(0.1, D - Z);
      const X = (xr - ox) / depth, Y = (y * ce - zr * se - oy) / depth;
      minX = Math.min(minX, X);
      maxX = Math.max(maxX, X);
      minY = Math.min(minY, Y);
      maxY = Math.max(maxY, Y);
    }
    ox += ((minX + maxX) / 2) * D;
    oy += ((minY + maxY) / 2) * D;
  }
  return { D, ox, oy };
}

/* ---------------------------------------------------------
   API chính
   --------------------------------------------------------- */
const VIEWS = {
  coir: { yaw: -22 * DEG, el: 16 * DEG, target: [0, -0.03, 0], sway: 18 * DEG, cutMin: 0.12 },
  cotton: { yaw: -20 * DEG, el: 36 * DEG, target: [0, 0, 0], sway: 18 * DEG, cutMin: 0.05 },
};

export function createFiberScene(container, options = {}) {
  const preset = options.preset === 'cotton' ? 'cotton' : 'coir';
  const autoLoop = !!options.autoLoop;
  const reducedMotion = !!options.reducedMotion;
  const interactive = options.interactive !== false;
  const coarse = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(pointer: coarse)').matches : false;
  const pixelRatioCap = options.pixelRatioCap ?? (coarse ? 1.5 : 2);
  const view = VIEWS[preset];
  const tBuild = performance.now();

  /* --- renderer --- */
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.outline = 'none';
  if (interactive) {
    canvas.style.touchAction = 'pan-y';
    canvas.style.cursor = 'grab';
  }
  canvas.setAttribute('role', 'img');
  canvas.setAttribute(
    'aria-label',
    preset === 'coir'
      ? 'Mô hình 3D: các sợi xơ dừa xếp lớp, không khí len qua khoảng rỗng giữa các sợi'
      : 'Mô hình 3D: sợi cotton dẹt, xoắn, dệt thành vải mềm; hơi ẩm thoát lên qua kẽ vải'
  );
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envRT = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  scene.environment = envRT.texture;
  scene.environmentIntensity = preset === 'coir' ? 0.46 : 0.42;

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);

  /* --- uniform dùng chung (vật liệu sợi, bóng, hạt) --- */
  const U = {
    uCutN: { value: new THREE.Vector3(-Math.sin(view.yaw), 0, Math.cos(view.yaw)) },
    uCut: { value: 99 },
    uTime: { value: 0 },
    uBreath: { value: preset === 'cotton' && !reducedMotion ? 1 : 0 },
    uCapTint: { value: preset === 'coir' ? new THREE.Vector3(1.28, 1.2, 1.08) : new THREE.Vector3(1.02, 1.0, 0.96) },
  };

  /* --- hình học --- */
  const rng = mulberry32(preset === 'coir' ? 0xc0124 : 0xc0770);
  const built = preset === 'coir' ? buildCoir(rng, { coarse }) : buildCotton(rng, { coarse });
  const texRng = mulberry32(preset === 'coir' ? 0x7e1 : 0x7e2);
  const tex =
    preset === 'coir'
      ? makeStriationTexture(texRng, { base: 248, streaks: 100, contrast: 0.75 })
      : makeStriationTexture(texRng, { base: 250, streaks: 60, contrast: 0.45, pits: 0 });
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const material =
    preset === 'coir'
      ? new THREE.MeshStandardMaterial({
          color: 0xffffff,
          vertexColors: true,
          roughness: 0.84,
          metalness: 0,
          map: tex,
          bumpMap: tex,
          bumpScale: 1.1,
          side: THREE.DoubleSide,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          vertexColors: true,
          roughness: 0.72,
          metalness: 0,
          map: tex,
          bumpMap: tex,
          bumpScale: 0.6,
          sheen: 1,
          sheenRoughness: 0.42,
          sheenColor: new THREE.Color(0xfff8ec),
          side: THREE.DoubleSide,
        });
  const breathe = preset === 'cotton';
  material.onBeforeCompile = (sh) => patchFiberShader(sh, U, { breathe, depth: false });
  material.customProgramCacheKey = () => 'climasole-fibers-' + preset;
  const depthMaterial = new THREE.MeshDepthMaterial();
  depthMaterial.onBeforeCompile = (sh) => patchFiberShader(sh, U, { breathe, depth: true });
  depthMaterial.customProgramCacheKey = () => 'climasole-fibers-depth-' + preset;

  const pivot = new THREE.Group();
  scene.add(pivot);
  const mesh = new THREE.Mesh(built.geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.customDepthMaterial = depthMaterial;
  pivot.add(mesh);

  /* --- ánh sáng: một đèn chính mềm + môi trường thấp --- */
  const key = new THREE.DirectionalLight(0xfff1df, preset === 'coir' ? 2.5 : 2.0);
  if (preset === 'coir') key.position.set(-3.6, 4.6, 3.4);
  else key.position.set(-2.4, 6.2, 3.3);
  key.castShadow = true;
  key.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048);
  key.shadow.camera.left = -3.4;
  key.shadow.camera.right = 3.4;
  key.shadow.camera.top = 3.4;
  key.shadow.camera.bottom = -3.4;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 14;
  key.shadow.radius = 4;
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.012;
  scene.add(key, key.target);

  /* --- bóng đổ mềm lên "mặt giấy" (trong suốt, chỉ có bóng) --- */
  const shadowMat = new THREE.ShadowMaterial({ color: BRAND.charcoal, opacity: 0.2, depthWrite: false });
  const shadowU = { uFade: { value: new THREE.Vector2(1 / built.shadowR[0], 1 / built.shadowR[1]) } };
  shadowMat.onBeforeCompile = (sh) => {
    sh.uniforms.uFade = shadowU.uFade;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPlane;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlane = position.xy;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uFade;\nvarying vec2 vPlane;')
      .replace('#include <tonemapping_fragment>', 'gl_FragColor.a *= 1.0 - smoothstep(0.45, 1.0, length(vPlane * uFade));\n#include <tonemapping_fragment>');
  };
  shadowMat.customProgramCacheKey = () => 'climasole-shadow-fade';
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = built.shadowY;
  shadowPlane.receiveShadow = true;
  shadowPlane.renderOrder = 1;
  scene.add(shadowPlane);
  const baseShadowOpacity = preset === 'coir' ? 0.2 : 0.16;

  /* --- hạt --- */
  const particleCfg =
    preset === 'coir'
      ? {
          seed: 0xa12,
          heads: coarse ? 6 : 9,
          trail: coarse ? 8 : 11,
          trailStep: 0.03,
          speed: 0.7,
          sizeHead: 0.09,
          sizeTail: 0.036,
          core: new THREE.Color(BRAND.cream).lerp(new THREE.Color(0xffffff), 0.6),
          rim: BRAND.forest,
          trailColor: new THREE.Color(BRAND.sage).lerp(new THREE.Color(BRAND.forest), 0.5),
          rimA: 0.52,
          ghost: 0.34,
          opacity: 1,
          fadeIn: 0.15,
          fadeOut: 0.13,
        }
      : {
          seed: 0xb34,
          heads: coarse ? 3 : 4,
          trail: 4,
          trailStep: 0.08,
          speed: 0.26,
          sizeHead: 0.075,
          sizeTail: 0.034,
          core: new THREE.Color(BRAND.rain).lerp(new THREE.Color(0xffffff), 0.78),
          rim: new THREE.Color(BRAND.rain).multiplyScalar(0.4),
          trailColor: new THREE.Color(BRAND.rain).lerp(new THREE.Color(0xffffff), 0.25),
          rimA: 0.8,
          ghost: 0.3,
          opacity: 0.95,
          fadeIn: 0.16,
          fadeOut: 0.3,
        };
  // hạt được tạo sau khi tính xong đường đi (chia nhỏ qua nhiều tác vụ để không giật)
  let particles = null;
  let particleIn = 0;
  let pointScale = 300;

  // phía trước theo hướng cắt: phạm vi để ánh xạ setReveal
  let frontMax = -Infinity;
  for (let i = 0; i < built.fit.length; i += 3) {
    const d = built.fit[i] * U.uCutN.value.x + built.fit[i + 2] * U.uCutN.value.z;
    if (d > frontMax) frontMax = d;
  }
  frontMax += 0.12;

  /* --- trạng thái --- */
  let active = true;
  let disposed = false;
  let ready = false; // shader đã biên dịch xong (biên dịch song song, không chặn luồng chính)
  let dirty = true;
  let flowT = clamp(options.flow ?? 0.6, 0, 1);
  let revealT = clamp(options.reveal ?? 0, 0, 1);
  let autoRotate = options.autoRotate ?? true;
  let flowS = reducedMotion ? flowT : 0;
  let revealS = revealT;
  let autoS = autoRotate && !reducedMotion ? 1 : 0;
  let time = 0;
  let drift = 0;
  let yawU = 0, pitchU = 0, yawV = 0, pitchV = 0;
  let dragging = false;
  const STATIC_T = 4.2;
  let fitTable = null;
  let width = 1, height = 1;

  const EL_MIN = Math.max(-18 * DEG, view.el - 35 * DEG);
  const EL_MAX = Math.min(78 * DEG, view.el + 35 * DEG);
  const FIT_STEPS = 9;

  function computeFit(aspect, compact) {
    const margin = compact ? 0.95 : 0.9;
    const fov = camera.fov * DEG;
    fitTable = [];
    for (let i = 0; i < FIT_STEPS; i++) {
      const el = lerp(EL_MIN, EL_MAX, i / (FIT_STEPS - 1));
      const c = fitView(built.fit, built.pad, view.yaw, el, aspect, fov, margin, view.target);
      let D = c.D;
      for (const s of [-1, 1]) {
        const v = fitView(built.fit, built.pad, view.yaw + s * (view.sway + 4 * DEG), el, aspect, fov, margin, view.target);
        D = Math.max(D, v.D * 0.97);
      }
      fitTable.push({ D, ox: c.ox, oy: c.oy });
    }
  }

  function fitAt(el) {
    const x = clamp((el - EL_MIN) / (EL_MAX - EL_MIN), 0, 1) * (FIT_STEPS - 1);
    const i = Math.min(FIT_STEPS - 2, Math.floor(x));
    const f = x - i;
    const a = fitTable[i], b = fitTable[i + 1];
    return { D: lerp(a.D, b.D, f), ox: lerp(a.ox, b.ox, f), oy: lerp(a.oy, b.oy, f) };
  }

  const _t = new THREE.Vector3();
  function applyPose() {
    const k = autoS;
    const yawDrift = view.sway * Math.sin((drift * TAU) / 46) * k;
    const elDrift = 3 * DEG * Math.sin((drift * TAU) / 31 + 0.8) * k;
    const dolly = 1 + 0.018 * Math.sin((drift * TAU) / 39 + 1.7) * k;
    pivot.rotation.y = view.yaw + yawU + yawDrift;
    const el = clamp(view.el + pitchU + elDrift, EL_MIN, EL_MAX);
    const f = fitAt(el);
    const D = f.D * dolly;
    const ce = Math.cos(el), se = Math.sin(el);
    // đích nhìn đã bù lệch để bố cục cân giữa khung
    _t.set(view.target[0] + f.ox, view.target[1] + f.oy * ce, view.target[2] - f.oy * se);
    camera.position.set(_t.x, _t.y + se * D, _t.z + ce * D);
    camera.lookAt(_t);
    shadowMat.opacity = baseShadowOpacity * smoothstep(-2 * DEG, 10 * DEG, el);
    shadowPlane.visible = shadowMat.opacity > 0.002;
  }

  function applyReveal() {
    const e = smoothstep(0, 1, revealS);
    U.uCut.value = revealS < 0.002 ? 99 : lerp(frontMax, view.cutMin, e);
  }

  function render() {
    if (!ready) {
      dirty = true;
      return;
    }
    applyPose();
    applyReveal();
    U.uTime.value = time;
    renderer.render(scene, camera);
    dirty = false;
  }

  /* --- kích thước --- */
  function resize() {
    if (disposed) return;
    width = Math.max(1, container.clientWidth);
    height = Math.max(1, container.clientHeight);
    const pr = Math.min(window.devicePixelRatio || 1, pixelRatioCap);
    renderer.setPixelRatio(pr);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    computeFit(camera.aspect, width < 480);
    pointScale = (height * pr) / (2 * Math.tan((camera.fov * DEG) / 2));
    if (particles) particles.setScale(pointScale);
    dirty = true;
    if (active) {
      if (reducedMotion) updateStatic();
      render();
    }
  }

  function updateStatic() {
    if (particles) particles.update(0, flowS, 2.6);
  }

  // khởi tạo pha hạt (tư thế tĩnh đẹp)
  const pathsOut = [];
  const job = built.pathJob(pathsOut);
  let pumpId = 0;
  const tPaths = performance.now();
  function pump() {
    pumpId = 0;
    if (disposed) return;
    const t = performance.now();
    while (performance.now() - t < 8) {
      if (job.next().done) {
        particles = createParticles(pathsOut, particleCfg, U);
        particles.setScale(pointScale);
        pivot.add(particles.group);
        particles.update(STATIC_T, reducedMotion ? flowS : 0, reducedMotion ? 2.6 : 1);
        if (reducedMotion) particleIn = 1;
        info.particles = particles.count;
        info.paths = pathsOut.length;
        info.pathsMs = Math.round(performance.now() - tPaths);
        requestRender();
        return;
      }
    }
    pumpId = setTimeout(pump, 0);
  }
  pumpId = setTimeout(pump, 0);

  /* --- vòng lặp & vẽ theo yêu cầu --- */
  let rafPending = 0;
  function requestRender() {
    dirty = true;
    if (!active || disposed || !reducedMotion || autoLoop || rafPending) return;
    rafPending = requestAnimationFrame(() => {
      rafPending = 0;
      if (active && !disposed && dirty) {
        updateStatic();
        render();
      }
    });
  }

  function tick(dt, elapsed) {
    if (!active || disposed) return;
    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, 1 / 20);
    if (reducedMotion) {
      if (!dirty) return;
      updateStatic();
      render();
      return;
    }
    time += dt;
    flowS = damp(flowS, flowT, 2.0, dt);
    revealS = damp(revealS, revealT, 2.6, dt);
    autoS = damp(autoS, autoRotate ? 1 : 0, 1.1, dt);
    drift += dt * autoS;
    if (!dragging) {
      yawU += yawV * dt;
      pitchU += pitchV * dt;
      const decay = Math.exp(-3.2 * dt);
      yawV *= decay;
      pitchV *= decay;
    }
    const pMin = -35 * DEG, pMax = 35 * DEG;
    if (pitchU < pMin || pitchU > pMax) {
      pitchU = clamp(pitchU, pMin, pMax);
      pitchV = 0;
    }
    if (particles) {
      particleIn = damp(particleIn, 1, 1.8, dt);
      particles.update(dt * lerp(0.35, 1, flowS), flowS * particleIn, 1);
    }
    // cảnh đứng yên hoàn toàn (xơ dừa, không dòng khí, không xoay) → khỏi vẽ lại
    const idle =
      !breathe &&
      !dragging &&
      !dirty &&
      autoS < 1e-3 &&
      flowS < 1e-3 &&
      flowT === 0 &&
      Math.abs(revealS - revealT) < 1e-4 &&
      Math.abs(yawV) + Math.abs(pitchV) < 1e-4;
    if (!idle) render();
  }

  /* --- tương tác: kéo để xoay, có quán tính --- */
  let pid = null, lastX = 0, lastY = 0, lastT = 0;
  function onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragging = true;
    pid = e.pointerId;
    lastX = e.clientX;
    lastY = e.clientY;
    lastT = performance.now();
    yawV = pitchV = 0;
    try {
      canvas.setPointerCapture(pid);
    } catch {
      /* bỏ qua */
    }
    canvas.style.cursor = 'grabbing';
  }
  function onMove(e) {
    if (!dragging || e.pointerId !== pid) return;
    const now = performance.now();
    const dtm = Math.max(8, now - lastT) / 1000;
    const k = 2.4 / Math.max(260, width);
    const dYaw = (e.clientX - lastX) * k;
    const dPitch = (e.clientY - lastY) * k * 0.75;
    lastX = e.clientX;
    lastY = e.clientY;
    lastT = now;
    yawU += dYaw;
    pitchU = clamp(pitchU + dPitch, -35 * DEG, 35 * DEG);
    yawV = lerp(yawV, dYaw / dtm, 0.4);
    pitchV = lerp(pitchV, dPitch / dtm, 0.4);
    requestRender();
  }
  function onUp(e) {
    if (e.pointerId !== pid) return;
    dragging = false;
    pid = null;
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* bỏ qua */
    }
    canvas.style.cursor = 'grab';
    if (reducedMotion || performance.now() - lastT > 90) yawV = pitchV = 0;
    yawV = clamp(yawV, -3, 3);
    pitchV = clamp(pitchV, -2, 2);
  }
  if (interactive) {
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro) ro.observe(container);
  resize();

  let loopId = 0;
  if (autoLoop) {
    let last = performance.now();
    let elapsed = 0;
    const loop = (now) => {
      loopId = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      elapsed += dt;
      tick(dt, elapsed);
    };
    loopId = requestAnimationFrame(loop);
  }

  const finishReady = () => {
    if (disposed || ready) return;
    ready = true;
    info.readyMs = Math.round(performance.now() - tBuild);
    dirty = true;
    if (active) {
      if (reducedMotion) updateStatic();
      render();
    }
  };
  applyPose();
  if (typeof renderer.compileAsync === 'function') {
    renderer.compileAsync(scene, camera).then(finishReady, finishReady);
  } else {
    Promise.resolve().then(finishReady);
  }

  const info = {
    preset,
    triangles: built.tris,
    particles: 0,
    paths: 0,
    pathsMs: 0,
    buildMs: Math.round(performance.now() - tBuild),
    readyMs: 0,
    timings: built.timings,
    drawCalls: 0,
  };
  // số lệnh vẽ của khung hình gần nhất (để đo, không hiển thị trên trang)
  Object.defineProperty(info, 'drawCalls', { get: () => renderer.info.render.calls, enumerable: true });

  return {
    canvas,
    tick,
    setActive(v) {
      const next = !!v;
      if (next === active) return;
      active = next;
      if (active) requestRender();
      if (active && reducedMotion && autoLoop) dirty = true;
    },
    resize,
    dispose() {
      if (disposed) return;
      disposed = true;
      active = false;
      cancelAnimationFrame(loopId);
      cancelAnimationFrame(rafPending);
      if (ro) ro.disconnect();
      if (interactive) {
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onUp);
      }
      built.geometry.dispose();
      material.dispose();
      depthMaterial.dispose();
      tex.dispose();
      clearTimeout(pumpId);
      if (particles) particles.dispose();
      shadowPlane.geometry.dispose();
      shadowMat.dispose();
      key.dispose();
      envRT.dispose();
      scene.environment = null;
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
    setFlow(t) {
      flowT = clamp(Number(t) || 0, 0, 1);
      if (reducedMotion) flowS = flowT;
      requestRender();
    },
    setReveal(t) {
      revealT = clamp(Number(t) || 0, 0, 1);
      if (reducedMotion) revealS = revealT;
      requestRender();
    },
    setAutoRotate(v) {
      autoRotate = !!v;
      requestRender();
    },
    info,
  };
}
