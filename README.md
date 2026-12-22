# SSI Training — V4 Duplicate

Bản kiểm thử giao diện học viên và quản trị bằng React, TypeScript và Vite. Nhánh `duplicate/ssi-training` chứa ứng dụng đầy đủ, không phải trang HTML tĩnh. Không dùng bản xem thử thay cho hệ thống thực tế.

## Khởi chạy

Cài Node.js 24 LTS, tải source của nhánh hoặc clone repository. Mở terminal tại thư mục chứa `package.json`:

```sh
npm ci
npm run preview:qa
```

Trên Windows có thể mở trực tiếp `PREVIEW-V4.cmd`.

- [Giao diện học viên](http://127.0.0.1:4181/hoc-vien/hieu-suat)
- [Giao diện quản trị](http://127.0.0.1:4182/quan-tri)

Bản xem thử sử dụng dữ liệu hư cấu, chạy cục bộ. Giữ terminal mở; Ctrl+C để dừng. Xem [hướng dẫn V4](README-V4-STRICT.md) để kiểm thử giao diện và các luồng nghiệp vụ.

## Kiểm thử source

```sh
npm run typecheck
npm test
npm run build
npm run test:preview:workflows
```

Mã backend, migration và các tài liệu dự án trong `docs/` vẫn được giữ lại. Cần kiểm thử tích hợp với database QA riêng trước khi hợp nhất hoặc triển khai.
