# Cảnh phân tử cellulose + nước — ghi chú

Module: `js/three/molecule.js` · Trang thử: `lab/molecule.html`

## API
```js
import { createMoleculeScene, MOLECULE_LEGEND } from './three/molecule.js';
const mol = createMoleculeScene(el, { reducedMotion, interactive: true });
gsap.ticker.add((time, deltaMs) => mol.tick(deltaMs / 1000, time));
mol.setBonding(progress);  // 0..1, gắn với scroll
```
- `tick(dt)` tự cộng dồn thời gian nội bộ (bỏ qua `elapsed`), nên `setActive(false)` dừng hẳn biên đạo; dt bị kẹp ≤ 1/20 s.
- `reducedMotion: true`: tư thế tĩnh, setter áp dụng tức thì và vẽ lại ngay; kéo xoay vẫn được (không quán tính).
- `setAutoRotate`: đung đưa chậm, có biên (không quay 360° để chuỗi không bị nhìn thẳng đầu).
- Kéo xoay có quán tính; sau ~4 s không chạm, tư thế tự trôi về góc nhìn mặc định.

## Khoa học (minh họa, không phải mô phỏng)
- 3 đơn vị β-D-glucopyranose, ghế 4C1 (làm dẹt nhẹ), nối bằng cầu O β(1→4); trục xoắn bậc 2: mỗi đơn vị xoay 180°.
- Góc C1–O–C4' = 116°, bước lặp 5,24 Å; cấu dạng nhóm CH2OH: tg (như cellulose I).
- –OH ở C2, C3, C6 hiện đủ H; **H gắn trên C được lược bỏ** cho dễ đọc.
- Hướng H của –OH được chọn để chỗ đón nước thoáng và nhìn rõ; trong tinh thể thật nhiều –OH tạo liên kết hydro nội chuỗi (O3–H···O5', O2–H···O6').
- Liên kết hydro vẽ là O–H···O(nước), nước quay cặp e⁻ tự do về phía H.
- Hai đầu chuỗi: nửa liên kết + dấu chấm lửng = polymer còn tiếp diễn.

## Hiệu năng
5 draw call (2 InstancedMesh nguyên tử, 1 liên kết, 1 vạch đứt, 1 quầng). ~44k tam giác với 12 phân tử nước, ~39k với 8.
