/* Lớp trung gian: các section đăng ký neo/tương tác ngay từ đầu,
   kể cả khi three.js chưa tải xong hoặc máy không hỗ trợ WebGL (khi đó mọi lệnh là no-op
   và trang dùng hình SVG minh họa tĩnh). */
export class StageFacade {
  constructor() {
    this.impl = null;
    this.anchors = [];
    this.drags = [];
    this.after = new Set();
    this.readyFns = [];
    this.mode = 'air';
    this.focus = null;
    this.override = null;
  }

  get ready() {
    return !!this.impl;
  }

  registerAnchor(el, provider, { reach = 0.5 } = {}) {
    const anchor = { el, provider, reach };
    this.anchors.push(anchor);
    this.impl?.addAnchor(anchor);
  }

  enableDrag(el, options) {
    this.drags.push([el, options]);
    this.impl?.enableDrag(el, options);
  }

  onAfterRender(fn) {
    this.after.add(fn);
    this.impl?.afterRender.add(fn);
  }

  onReady(fn) {
    if (this.impl) fn();
    else this.readyFns.push(fn);
  }

  attach(impl) {
    this.impl = impl;
    this.anchors.forEach((a) => impl.addAnchor(a));
    this.drags.forEach(([el, o]) => impl.enableDrag(el, o));
    this.after.forEach((fn) => impl.afterRender.add(fn));
    impl.setMode(this.mode, true);
    impl.setFocus(this.focus);
    impl.setExplodeOverride(this.override);
    this.readyFns.splice(0).forEach((fn) => fn());
  }

  setMode(mode) {
    this.mode = mode;
    this.impl?.setMode(mode);
  }

  setFocus(name) {
    this.focus = name;
    this.impl?.setFocus(name);
  }

  setExplodeOverride(value) {
    this.override = value;
    this.impl?.setExplodeOverride(value);
  }

  projectLayer(name) {
    return this.impl ? this.impl.projectLayer(name) : null;
  }
}
