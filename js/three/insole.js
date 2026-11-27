/* =========================================================
   Mô hình 3D miếng lót CLIMASOLE — ĐÚNG 3 lớp:
   Comfort Layer (cotton) · Functional Layer (AIR hoặc DRY, thay được) · Reusable Base.
   Cây đối tượng: root → yaw → roll → tilt → spin → stack → các lớp.
   ========================================================= */
import * as THREE from 'three';
import { sampleOutline, generateVentHoles, insetOutline, pointInPolygon } from '../data/insole-outline.js';
import { knitTextures, foamTextures, quiltTextures, evaTextures, labelTexture, shadowTexture } from './textures.js';
import { createAirFlow, createDroplets } from './effects.js';
import { clamp, damp, smoothstep, mulberry32 } from '../utils.js';

export const LENGTH = 4;
const THICK = { base: 0.13, functional: 0.09, comfort: 0.06 };
const GAP = 0.7; // khoảng tách lớp khi explode = 1
const SLIDE = 4.4; // quãng trượt khi đổi lớp chức năng (dọc theo chiều dài miếng lót)
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const toWorld = ([u, v], y = 0) => new THREE.Vector3((u - 0.5) * LENGTH, y, -v * LENGTH);

function layerGeometry(outline, thickness, holes = []) {
  const bevel = Math.min(0.022, thickness * 0.28);
  const shape = new THREE.Shape(outline.map(([u, v]) => new THREE.Vector2((u - 0.5) * LENGTH, v * LENGTH)));
  for (const [u, v, r] of holes) {
    const hole = new THREE.Path();
    hole.absarc((u - 0.5) * LENGTH, v * LENGTH, r * LENGTH, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 3,
    curveSegments: 14,
  });
  geo.rotateX(-Math.PI / 2); // độ dày → trục y, chiều rộng → trục z
  geo.computeBoundingBox();
  geo.translate(0, -geo.boundingBox.min.y, 0); // đáy lớp tại y = 0
  return geo;
}

function stitch(outline, inset, y, color) {
  const pts = insetOutline(outline, inset).map((p) => toWorld(p, y));
  const line = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineDashedMaterial({ color, dashSize: 0.032, gapSize: 0.024, transparent: true })
  );
  line.computeLineDistances();
  return line;
}

function setOpacity(object, opacity) {
  object.traverse((o) => {
    if (!o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (m.userData.baseOpacity === undefined) m.userData.baseOpacity = m.opacity;
      m.opacity = m.userData.baseOpacity * opacity;
      const transparent = m.opacity < 0.999 || m.userData.alwaysTransparent === true;
      // three.js biên dịch lại shader khi đổi chế độ trong suốt (define OPAQUE)
      if (m.transparent !== transparent) { m.transparent = transparent; m.needsUpdate = true; }
      m.depthWrite = opacity > 0.6 && !m.userData.alwaysTransparent;
    }
  });
}

export class InsoleModel {
  constructor({ anisotropy = 8, coarse = false, lite = false } = {}) {
    // lite (điện thoại): vải không dùng hiệu ứng ánh "sheen", không đổ bóng thời gian thực
    const Fabric = lite ? THREE.MeshStandardMaterial : THREE.MeshPhysicalMaterial;
    const sheen = (o) => (lite ? {} : o);
    this.root = new THREE.Group();
    this.yaw = new THREE.Group();
    this.roll = new THREE.Group();
    this.tilt = new THREE.Group();
    this.spin = new THREE.Group();
    this.stack = new THREE.Group();
    this.root.add(this.yaw);
    this.yaw.add(this.roll);
    this.roll.add(this.tilt);
    this.tilt.add(this.spin);
    this.spin.add(this.stack);
    const total = THICK.base + THICK.functional + THICK.comfort;
    this.stack.position.y = -total / 2;

    const outline = sampleOutline(8);
    const holes = generateVentHoles();

    const knit = knitTextures(anisotropy);
    const foam = foamTextures(anisotropy);
    const quilt = quiltTextures(anisotropy);
    const eva = evaTextures(anisotropy);

    const mats = {
      comfortTop: new Fabric({
        map: knit.map, bumpMap: knit.bump, bumpScale: 2.2, roughness: 0.93,
        ...sheen({ sheen: 0.7, sheenRoughness: 0.7, sheenColor: new THREE.Color('#fff2d8') }),
      }),
      comfortSide: new THREE.MeshStandardMaterial({ color: '#d6bf9a', roughness: 0.95 }),
      airTop: new THREE.MeshStandardMaterial({ map: foam.map, bumpMap: foam.bump, bumpScale: 1.6, roughness: 0.84 }),
      airSide: new THREE.MeshStandardMaterial({ color: '#79a468', roughness: 0.9 }),
      dryTop: new Fabric({
        map: quilt.map, bumpMap: quilt.bump, bumpScale: 3.2, roughness: 0.96,
        ...sheen({ sheen: 0.45, sheenRoughness: 0.8, sheenColor: new THREE.Color('#ffffff') }),
      }),
      drySide: new THREE.MeshStandardMaterial({ color: '#dcd1bb', roughness: 0.95 }),
      baseTop: new THREE.MeshStandardMaterial({ map: eva.map, bumpMap: eva.bump, bumpScale: 0.9, roughness: 0.8 }),
      baseSide: new THREE.MeshStandardMaterial({ color: '#6f7571', roughness: 0.86 }),
    };

    const mesh = (geo, top, side, layer) => {
      const m = new THREE.Mesh(geo, [top, side]);
      m.castShadow = !lite;
      m.receiveShadow = !lite;
      m.userData.layer = layer;
      return m;
    };

    this.base = mesh(layerGeometry(outline, THICK.base), mats.baseTop, mats.baseSide, 'base');
    this.air = mesh(layerGeometry(outline, THICK.functional, holes), mats.airTop, mats.airSide, 'functional');
    this.dry = mesh(layerGeometry(outline, THICK.functional), mats.dryTop, mats.drySide, 'functional');
    this.comfort = mesh(layerGeometry(outline, THICK.comfort), mats.comfortTop, mats.comfortSide, 'comfort');
    this.stack.add(this.base, this.air, this.dry, this.comfort);

    // Chi tiết: đường chỉ may + nhãn vải ở gót
    this.comfort.add(stitch(outline, 0.016, THICK.comfort + 0.002, '#b99d74'));
    this.dry.add(stitch(outline, 0.022, THICK.functional + 0.002, '#c3b393'));
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(0.66, 0.194),
      new THREE.MeshStandardMaterial({ map: labelTexture(anisotropy), roughness: 0.9, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2 })
    );
    label.rotation.x = -Math.PI / 2;
    label.position.set((0.165 - 0.5) * LENGTH, THICK.comfort + 0.003, 0);
    this.comfort.add(label);

    // Bóng tiếp xúc mềm
    const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTexture(), color: '#123a33', transparent: true, opacity: 0.5, depthWrite: false });
    shadowMat.userData.alwaysTransparent = true;
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(LENGTH * 1.18, LENGTH * 0.5), shadowMat);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.renderOrder = -1;
    this.stack.add(this.shadow);

    // Hạt: không khí qua lỗ (AIR) và giọt nước (DRY)
    const holesWorld = holes.map(([u, v]) => [(u - 0.5) * LENGTH, -v * LENGTH]);
    this.airFlow = createAirFlow(holesWorld, { count: coarse ? 110 : 280 });
    this.airFlow.points.position.y = THICK.functional;
    this.air.add(this.airFlow.points);

    const rand = mulberry32(99);
    const landing = [];
    while (landing.length < (coarse ? 12 : 26)) {
      const p = [0.08 + rand() * 0.86, -0.17 + rand() * 0.32];
      if (pointInPolygon(p, outline)) landing.push([(p[0] - 0.5) * LENGTH, -p[1] * LENGTH]);
    }
    this.droplets = createDroplets(landing);
    this.droplets.points.position.y = THICK.functional;
    this.dry.add(this.droplets.points);

    this.opacity = { comfort: 1, functional: 1, base: 1 };
    this.anchorLocal = new THREE.Vector3();
    this.modeP = 0;
  }

  get functional() {
    return this.modeP < 0.5 ? this.air : this.dry;
  }

  pickables() {
    return [this.comfort, this.functional, this.base];
  }

  /** Điểm neo của từng lớp (mũi miếng lót, giữa độ dày) — dùng cho đường chú thích. */
  layerAnchor(name, out) {
    const mesh = name === 'comfort' ? this.comfort : name === 'base' ? this.base : this.functional;
    const t = name === 'comfort' ? THICK.comfort : name === 'base' ? THICK.base : THICK.functional;
    this.anchorLocal.set(1.86, t * 0.5, 0.1);
    return out.copy(this.anchorLocal).applyMatrix4(mesh.matrixWorld);
  }

  /**
   * s = { explode 0..1, peel 0..1, modeP 0(AIR)..1(DRY), focus, focusMix, fx, scale, viewportH }
   */
  update(dt, time, s) {
    const e = s.explode;
    const p = s.modeP;
    this.modeP = p;
    const lift = Math.sin(Math.PI * p) * 0.45; // nâng lớp tiếp xúc khi đổi lớp chức năng
    const fy = THICK.base;

    this.base.position.y = -GAP * e;
    this.base.rotation.y = -0.05 * e;

    // Đổi lớp chức năng như kéo ngăn kéo: lớp cũ trượt ra phía gót, lớp mới trượt vào.
    // Đế nền đứng yên — đúng thông điệp "chỉ thay lớp giữa".
    const airOut = easeInOut(clamp(p / 0.62, 0, 1));
    const dryIn = easeInOut(clamp((p - 0.38) / 0.62, 0, 1));
    const arc = (t) => Math.sin(t * Math.PI);
    this.air.position.set(-airOut * SLIDE, fy + arc(airOut) * 0.22, 0);
    this.air.rotation.z = -arc(airOut) * 0.12;
    this.dry.position.set(-(1 - dryIn) * SLIDE, fy + arc(dryIn) * 0.22, 0);
    this.dry.rotation.z = -arc(dryIn) * 0.12;

    // Lớp tiếp xúc mở ra như nắp (bản lề ở gót) để lộ lớp chức năng
    const theta = (s.peel || 0) * 0.4 + lift * 0.35;
    const heelX = -LENGTH / 2;
    this.comfort.rotation.set(0, 0.05 * e, theta);
    this.comfort.position.set(heelX * (1 - Math.cos(theta)), fy + THICK.functional + GAP * e + lift * 0.4 - heelX * Math.sin(theta) * 0.92, 0);

    this.shadow.position.y = this.base.position.y - 0.06;
    this.shadow.material.opacity = 0.5 * (1 - e * 0.4);

    // Làm mờ các lớp không được chọn
    const f = s.focus;
    const target = (name) => (!f || f === name ? 1 : 0.14);
    for (const name of ['comfort', 'functional', 'base']) {
      this.opacity[name] = damp(this.opacity[name], target(name), 7, dt);
    }
    const airVis = 1 - smoothstep(0.7, 1, airOut);
    const dryVis = smoothstep(0, 0.3, dryIn);
    this.air.visible = airVis > 0.01;
    this.dry.visible = dryVis > 0.01;
    setOpacity(this.comfort, this.opacity.comfort);
    setOpacity(this.base, this.opacity.base);
    if (this.air.visible) setOpacity(this.air, this.opacity.functional * airVis);
    if (this.dry.visible) setOpacity(this.dry, this.opacity.functional * dryVis);

    // Lớp được chọn nhô lên một chút
    const pop = (name) => (f === name ? 0.14 * s.focusMix : 0);
    this.comfort.position.y += pop('comfort');
    this.base.position.y -= pop('base');

    const restAir = 1 - smoothstep(0.02, 0.2, p);
    const restDry = smoothstep(0.8, 0.98, p);
    const ghost = (name) => (f && f !== name ? 0.2 : 1);
    this.airFlow.update(time, s.fx * restAir * ghost('functional'), s.scale, s.viewportH);
    this.droplets.update(time, s.fx * restDry * ghost('functional'), s.scale, s.viewportH);
  }
}
