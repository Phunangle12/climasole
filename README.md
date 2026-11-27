# CLIMASOLE — website dự án (đội SOLEUTION)

Website giới thiệu CLIMASOLE – hệ thống lót giày mô-đun thích ứng khí hậu.
HTML/CSS/JavaScript thuần, **không cần bước build**. Thư viện đã nằm sẵn trong `vendor/`.

- **Link công khai:** https://phunangle12.github.io/climasole/
- **Mã QR:** `assets/qr/climasole-qr.png` (in ấn, 1200 px) · `assets/qr/climasole-qr.svg` (vector)

## Cập nhật website đang chạy

Website được phục vụ bằng GitHub Pages từ nhánh `main` của repo `Phunangle12/climasole`. Sửa file, rồi:

```bash
git add -A
git commit -m "Cập nhật nội dung"
git push
```

Khoảng 1 phút sau, bản mới sẽ lên link công khai.

## Xem thử trên máy

```bash
node dev-server.mjs
```

Mở http://localhost:5173. (Phải chạy qua server; mở thẳng file `index.html` thì JavaScript dạng module sẽ không chạy.)

## Sửa nhanh sau bàn giao

| Muốn sửa | Sửa ở đâu |
|---|---|
| Chữ, số liệu, tiêu đề | `index.html` (mỗi section có chú thích `SECTION 0x`) |
| Link Heyzine / file PDF cẩm nang | `js/config.js` |
| File PDF cẩm nang | `assets/docs/CLIMASOLE-cam-nang.pdf` |
| Màu, font, khoảng cách | `css/style.css`, mục `1. TOKENS` |
| Ảnh minh họa | `assets/img/` |

Số liệu khảo sát nằm trong `index.html` (section 10). Mọi con số lấy nguyên văn từ brief và flipbook (23 người tham gia). Không thêm số liệu mới.

## Cấu trúc

```
index.html              toàn bộ nội dung trang
css/style.css           token thiết kế + Hero, Cấu tạo, AIR/DRY
css/sections-2.css      Tính mới, Khảo sát, Vòng đời, Cẩm nang
css/components/         CSS của thành phần nạp khi cần (vòng đời, sách 3D)
js/main.js              điểm khởi động
js/config.js            link Heyzine, đường dẫn PDF
js/motion/              cuộn mượt, preloader, chữ, con trỏ, dải chữ chạy, số lăn
js/sections/            mã từng section
js/three/               mô hình 3D miếng lót (Three.js) + phân tử, sợi vật liệu
js/diagrams/            sơ đồ khoa học SVG có chuyển động
js/data/insole-outline.js  dáng miếng lót dùng chung cho 3D, SVG, preloader
tools/build-svg.mjs     sinh lại hình SVG dự phòng: node tools/build-svg.mjs
lab/                    trang thử riêng từng thành phần (không thuộc website chính)
```

## Nguyên tắc nội dung (không được vi phạm)

- Đúng 3 lớp: Comfort Layer · Functional Layer (AIR/DRY) · Reusable Base. Không phải đôi giày, không điện tử.
- Hình sản phẩm luôn ghi "Hình minh họa thiết kế". Trạng thái: Concept Design.
- Không tuyên bố khử mùi 100%, chống thấm tuyệt đối, phân hủy hoàn toàn, đã kiểm nghiệm, hay phát minh đầu tiên.
- 1.200.000 đồng là kinh phí phát triển nguyên mẫu, không phải giá bán.

## Khả năng truy cập

- Tôn trọng cài đặt "giảm chuyển động" của hệ điều hành.
- Máy không hỗ trợ WebGL sẽ thấy hình SVG minh họa thay cho mô hình 3D.
