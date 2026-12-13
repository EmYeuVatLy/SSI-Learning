# Kết quả và checklist mobile

Các cổng trước triển khai: typecheck/build, unit, integration SQL/RLS/API, Vercel adapter, E2E trên local Docker; fresh install và smoke nhẹ online. Harness ghi/load không nhận hosted target. Fixture có UUID/prefix QA và registry cleanup khi bị ngắt; test ngày nghỉ toàn cục chạy tuần tự.

## Đã thực thi trong giai đoạn này

- 22 unit gồm queue đáp án, mất phản hồi, bounded flush và clock monotonic.
- 51 integration gồm CAS/replay/expiry/legacy client, trực tiếp RPC trái quyền và operations admin-only.
- 3 Vercel adapter; hồi quy 8 auth/session/principal sau sửa refresh.
- E2E thêm quiz unreliable network/đổi giờ, PWA privacy/offline/đổi tài khoản, update nhiều tab có quiz thật, rollback worker và hidden-tab polling.
- Fresh install đủ 60 migration, Auth/RLS/private Storage/nộp và chấm bài.
- Android APK build+unit policy và emulator smoke bốn vai trò; xem ANDROID.md.

Lượt E2E toàn bộ ban đầu 37/38 qua, phát hiện install banner che nút trong bảng. Đã sửa banner thành thành phần trong flow trang; 19 E2E mobile/PWA/workflow liên quan sau đó qua. Helper đăng nhập cũ chờ mọi thẻ aside được thay bằng khung `.ssi-shell`; đây là siết điều kiện chờ, không nới assertion. Kiểm thử refresh mới chờ đủ response thành công trước khi gây sự cố tiếp theo.

## Nghiệm thu thiết bị thật còn chờ

| Tình huống | Android thật | iPhone Safari/standalone |
|---|---|---|
| Cài/mở lại và cập nhật PWA | Chưa chạy | Chưa chạy |
| Bàn phím, zoom, focus và safe area | Chưa chạy | Chưa chạy |
| Chọn ảnh/tệp/camera, cấp/từ chối quyền | Chưa chạy | Chưa chạy |
| Upload mạng chậm/mất mạng | Chưa chạy | Chưa chạy |
| Quiz, khóa màn hình, đổi app, resume | Chưa chạy | Chưa chạy |
| Fullscreen best-effort và xoay màn hình | Chưa chạy | Chưa chạy |
| Screen reader và thao tác chạm | Chưa chạy | Chưa chạy |

Không chấm công/thi offline, không dùng fullscreen/đổi app làm kết luận gian lận. Khi hết giờ chỉ đáp án server đã nhận hợp lệ được tính. Không hứa OS giữ form/tiến trình hoặc gửi thông báo nền đúng giờ.

## CI

Workflow Isolated SSI Training checks dùng standard Ubuntu runner cho repo public, không dùng larger runner/cache/artifact tính phí. Tạo Supabase local trên runner; không có production secret hoặc backup dữ liệu thật. Nếu repo private thì job bị skip để tránh tự phát sinh compute phí. Không tính CI là đã qua trước khi kiểm tra run thực tế.
