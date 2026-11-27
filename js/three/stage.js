/* =========================================================
   Sân khấu WebGL dùng chung.
   - Máy tính (chuột): MỘT canvas cố định toàn màn hình; miếng lót "bay" mượt giữa các
     section theo thanh cuộn (cuộn mượt Lenis chạy cùng khung hình nên luôn khớp).
   - Điện thoại / máy tính bảng (cảm ứng): canvas được GẮN VÀO khu vực đang xem và cuộn
     cùng trang bằng cơ chế gốc của trình duyệt → không bao giờ lệch nhịp hay giật.
     Đồng thời giảm tải GPU: không đổ bóng thời gian thực, độ phân giải thấp hơn,
     canvas chỉ to bằng khu vực chứa miếng lót.
   ========================================================= */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { InsoleModel, LENGTH } from './insole.js';
import { clamp, damp, isCoarsePointer } from '../utils.js';

const { gsap } = window;
const KEYS = ['cx', 'cy', 'size', 'tilt', 'spin', 'roll', 'yaw', 'explode', 'peel', 'fx'];
const DEFAULTS = { tilt: 0.6, spin: 0, roll: 0, yaw: 0, explode: 0, peel: 0, fx: 0 };
const TWO_PI = Math.PI * 2;

export class Stage {
  constructor(canvas, { reduced = false } = {}) {
    this.canvas = canvas;
    this.reduced = reduced;
    // ?touch3d trên URL: ép chế độ điện thoại để kiểm thử trên máy tính
    this.local = isCoarsePointer() || new URLSearchParams(location.search).has('touch3d');
    if (this.local) canvas.classList.add('is-local');

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = !this.local;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer = renderer;
    this.dprCap = this.local ? 1.25 : 2;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
    this.camZ = 16;
    this.camera.position.set(0, 0, this.camZ);

    const pmrem = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = this.local ? 0.75 : 0.62;
    pmrem.dispose();

    const key = new THREE.DirectionalLight(0xfff4e2, 1.9);
    key.castShadow = !this.local;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 4;
    this.scene.add(key, key.target);
    this.key = key;
    const rim = new THREE.DirectionalLight(0xe4f2f6, 0.55);
    rim.position.set(-6, 3, -6);
    this.scene.add(rim);

    this.model = new InsoleModel({
      anisotropy: Math.min(this.local ? 4 : 8, renderer.capabilities.getMaxAnisotropy()),
      coarse: isCoarsePointer(),
      lite: this.local,
    });
    this.scene.add(this.model.root);

    this.anchors = [];
    this.host = null; // neo đang chứa canvas (chế độ điện thoại)
    this.cur = null;
    this.opacity = 0;
    this.lastOp = -1;
    this.pointer = { x: 0, y: 0 };
    this.pointerSmooth = { x: 0, y: 0 };
    this.user = { spin: 0, tilt: 0, vSpin: 0, dragging: false, lastInteract: 0 };
    this.mode = { p: 0 };
    this.override = { mix: 0, value: 0, target: null };
    this.focus = null;
    this.focusMix = 0;
    this.afterRender = new Set();
    this.raycaster = new THREE.Raycaster();
    this.tmp = new THREE.Vector3();

    this.resize = this.resize.bind(this);
    this.tick = this.tick.bind(this);
    if (this.local) {
      new ResizeObserver(() => this.resize()).observe(canvas);
    } else {
      window.addEventListener('resize', this.resize);
    }
    window.addEventListener('pointermove', (e) => {
      this.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    }, { passive: true });
    this.resize();
    // Biên dịch sẵn mọi shader (kể cả hạt khí, giọt nước, lớp DRY đang ẩn) ngay khi tải,
    // tránh cú khựng lần đầu cuộn tới khu vực AIR/DRY.
    try { renderer.compile(this.scene, this.camera); } catch { /* bỏ qua */ }
  }

  resize() {
    const w = this.local ? Math.max(1, this.canvas.clientWidth) : window.innerWidth;
    const h = this.local ? Math.max(1, this.canvas.clientHeight) : window.innerHeight;
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.dprCap));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.viewportH = h * this.renderer.getPixelRatio();
    this.worldH = 2 * this.camZ * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
  }

  addAnchor(anchor) {
    this.anchors.push(anchor);
  }

  setMode(mode, instant = false) {
    const target = mode === 'dry' ? 1 : 0;
    gsap.killTweensOf(this.mode);
    if (instant || this.reduced) this.mode.p = target;
    else gsap.to(this.mode, { p: target, duration: 1.8, ease: 'power2.inOut' });
  }

  setFocus(name) {
    this.focus = name || null;
  }

  setExplodeOverride(value) {
    this.override.target = value;
  }

  /** Khung tọa độ màn hình của canvas (toàn màn hình hoặc khung trong khu vực). */
  frameRect() {
    return this.local ? this.canvas.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
  }

  /** Kéo để xoay (có quán tính) + chạm để chọn lớp. */
  enableDrag(el, { onPick } = {}) {
    const user = this.user;
    let drag = null;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, t: performance.now() };
      user.vSpin = 0;
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) {
        drag.moved = true;
        user.dragging = true;
        try { el.setPointerCapture(e.pointerId); } catch { /* bỏ qua */ }
      }
      if (!drag.moved) return;
      const now = performance.now();
      const dts = Math.max(now - drag.t, 8) / 1000;
      drag.t = now;
      user.spin += dx * 0.009;
      user.tilt = clamp(user.tilt + dy * 0.004, -0.5, 0.5);
      user.vSpin = (dx * 0.009) / dts;
      user.lastInteract = now;
    });
    const end = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const click = !drag.moved && e.type === 'pointerup';
      drag = null;
      user.dragging = false;
      user.lastInteract = performance.now();
      if (click && onPick) onPick(this.pick(e.clientX, e.clientY));
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  pick(x, y) {
    if (this.opacity < 0.2) return null;
    const r = this.frameRect();
    const ndc = new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.intersectObjects(this.model.pickables(), false)[0];
    return hit?.object.userData.layer ?? null;
  }

  /** Vị trí màn hình (px) của điểm neo một lớp — dùng cho đường chú thích. */
  projectLayer(name) {
    const p = this.model.layerAnchor(name, this.tmp).project(this.camera);
    const r = this.frameRect();
    return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height, opacity: this.opacity };
  }

  setOpacity(op) {
    const v = op < 0.01 ? 0 : Math.round(op * 1000) / 1000;
    if (v !== this.lastOp) {
      this.canvas.style.opacity = String(v);
      this.lastOp = v;
    }
    return v;
  }

  dampPose(acc, dt, snapPosition) {
    if (!this.cur) this.cur = { ...acc };
    const c = this.cur;
    if (snapPosition) {
      c.cx = acc.cx;
      c.cy = acc.cy;
    } else {
      c.cx = damp(c.cx, acc.cx, 10, dt);
      c.cy = damp(c.cy, acc.cy, 10, dt);
    }
    c.size = damp(c.size, acc.size, 8, dt);
    for (const k of ['tilt', 'spin', 'roll', 'yaw']) c[k] = damp(c[k], acc[k], 7, dt);
    c.explode = damp(c.explode, acc.explode, 6, dt);
    c.peel = damp(c.peel, acc.peel, 5, dt);
    c.fx = damp(c.fx, acc.fx, 4, dt);
  }

  tick(time, deltaMs) {
    const dt = clamp(deltaMs / 1000, 0.001, 1 / 20);
    const ps = this.pointerSmooth;
    ps.x = damp(ps.x, this.pointer.x, 3, dt);
    ps.y = damp(ps.y, this.pointer.y, 3, dt);
    if (this.local) this.tickLocal(time, dt);
    else this.tickGlobal(time, dt);
  }

  /* ---------- Máy tính: một canvas cố định, trộn tư thế giữa các neo ---------- */
  tickGlobal(time, dt) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let sumW = 0;
    let maxW = 0;
    let maxVis = 0;
    const acc = {};
    for (const k of KEYS) acc[k] = 0;
    for (const a of this.anchors) {
      const rect = a.el.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      // Neo còn hiện trên màn hình ≥ 30% → mô hình giữ đặc hoàn toàn (không mờ kiểu "bóng ma")
      const overlap = Math.min(rect.bottom, vh) - Math.max(rect.top, 0);
      maxVis = Math.max(maxVis, clamp(overlap / (0.3 * Math.min(rect.height, vh)), 0, 1));
      const d = (rect.top + rect.height / 2 - vh / 2) / vh;
      const w = Math.exp(-(d * d) / (a.reach * a.reach));
      if (w < 0.003) continue;
      const pose = a.provider({ rect, vw, vh, time, dt, pointer: this.pointerSmooth, weight: w });
      sumW += w;
      maxW = Math.max(maxW, w);
      for (const k of KEYS) acc[k] += (pose[k] ?? DEFAULTS[k]) * w;
    }
    if (sumW > 0) {
      for (const k of KEYS) acc[k] /= sumW;
      this.dampPose(acc, dt, false);
    }
    this.opacity = damp(this.opacity, clamp(Math.max(maxVis, maxW * 2.4 - 0.15), 0, 1), 8, dt);
    if (!this.setOpacity(this.opacity) || !this.cur) return;
    this.renderFrame(dt, time, vw, vh);
  }

  /* ---------- Điện thoại: canvas nằm trong khu vực đang xem ---------- */
  tickLocal(time, dt) {
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    let best = null;
    let bestScore = 0;
    for (const a of this.anchors) {
      const r = a.el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const overlap = Math.min(r.bottom, vh) - Math.max(r.top, 0);
      if (overlap <= 0) continue;
      const score = overlap / Math.min(r.height, vh);
      if (score > bestScore) { best = a; bestScore = score; }
    }
    if (!best) {
      this.opacity = 0;
      this.setOpacity(0);
      return;
    }
    if (best !== this.host) {
      // Chuyển canvas sang khu vực mới (giữ nguyên ngữ cảnh WebGL), hiện dần
      best.el.appendChild(this.canvas);
      this.host = best;
      this.cur = null;
      this.opacity = 0;
      this.resize();
    }
    const rect = best.el.getBoundingClientRect();
    const frame = this.canvas.getBoundingClientRect();
    // time = 0: tắt chuyển động lơ lửng trên điện thoại → mô hình đứng yên khi không tương tác
    const pose = best.provider({ rect, vw, vh, time: 0, dt, pointer: this.pointerSmooth, weight: 1 });
    const acc = {};
    for (const k of KEYS) acc[k] = pose[k] ?? DEFAULTS[k];
    // Tọa độ trong khung canvas — không đổi khi cuộn, nên mô hình "dính" chặt vào trang
    acc.cx = pose.cx - frame.left;
    acc.cy = pose.cy - frame.top;
    this.dampPose(acc, dt, true);
    this.opacity = damp(this.opacity, 1, 6, dt);
    this.setOpacity(this.opacity);
    // Vẽ theo nhu cầu: canvas đã cuộn cùng trang, nên chỉ vẽ lại khi tư thế / chế độ / tương tác đổi
    const c = this.cur;
    const u = this.user;
    const ov = this.override;
    const sig = [c.cx, c.cy, c.size, c.tilt, c.spin, c.roll, c.yaw, c.explode, c.peel, this.mode.p, this.focusMix, ov.mix, ov.value,
      u.spin, u.tilt, u.vSpin, this.w, this.h].map((v) => v.toFixed(3)).join('|') + (this.focus || '') + ov.target + u.dragging;
    const animating = !this.reduced && c.fx > 0.01; // hạt không khí / giọt nước cần vẽ liên tục
    if (!animating && sig === this.lastSig) return;
    // Chỉ còn hạt chuyển động (tư thế đứng yên): vẽ 30 khung/giây là đủ mượt, nhẹ gấp đôi
    this.alt = !this.alt;
    if (animating && sig === this.lastSig && this.alt) return;
    this.lastSig = sig;
    this.renderFrame(dt, time, this.w, this.h);
  }

  /* ---------- Đặt mô hình + vẽ (dùng chung) ---------- */
  renderFrame(dt, time, W, H) {
    // Xoay của người dùng (quán tính, tự về góc đẹp khi rảnh tay)
    const u = this.user;
    if (!u.dragging) {
      u.spin += u.vSpin * dt;
      u.vSpin *= Math.exp(-3 * dt);
      u.tilt = damp(u.tilt, 0, 1.4, dt);
      if (performance.now() - u.lastInteract > 2600) {
        u.spin = damp(u.spin, Math.round(u.spin / TWO_PI) * TWO_PI, 0.9, dt);
      }
    }

    // Tách lớp thủ công + chọn lớp
    const ov = this.override;
    ov.mix = damp(ov.mix, ov.target === null ? 0 : 1, 5, dt);
    if (ov.target !== null) ov.value = damp(ov.value, ov.target, 5, dt);
    const c = this.cur;
    let explode = c.explode * (1 - ov.mix) + ov.value * ov.mix;
    this.focusMix = damp(this.focusMix, this.focus ? 1 : 0, 6, dt);
    explode = Math.max(explode, 0.8 * this.focusMix);

    // Đặt mô hình vào đúng vị trí của neo
    const m = this.model;
    const wpp = this.worldH / H;
    m.root.position.set((c.cx - W / 2) * wpp, -(c.cy - H / 2) * wpp, 0);
    const s = (c.size * wpp) / LENGTH;
    m.root.scale.setScalar(s);
    m.yaw.rotation.y = c.yaw;
    m.roll.rotation.z = c.roll;
    m.tilt.rotation.x = c.tilt + u.tilt;
    m.spin.rotation.y = c.spin + u.spin;
    m.update(dt, time, {
      explode,
      peel: c.peel * (1 - this.focusMix),
      modeP: this.mode.p,
      focus: this.focus,
      focusMix: this.focusMix,
      fx: this.reduced ? 0 : c.fx,
      scale: s,
      viewportH: this.viewportH,
    });

    // Ánh sáng chính & vùng bóng đi theo mô hình
    const k = this.key;
    k.position.set(m.root.position.x - 4 * s, m.root.position.y + 7 * s, 6 * s + 2);
    k.target.position.copy(m.root.position);
    if (k.castShadow) {
      const sc = k.shadow.camera;
      const ext = 3 * s;
      if (Math.abs(sc.right - ext) > 1e-3) {
        sc.left = -ext;
        sc.right = ext;
        sc.top = ext;
        sc.bottom = -ext;
        sc.near = 0.1;
        sc.far = 30 * s + 12;
        sc.updateProjectionMatrix();
      }
    }

    this.renderer.render(this.scene, this.camera);
    this.afterRender.forEach((fn) => fn());
  }
}
