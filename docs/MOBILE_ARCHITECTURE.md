# Giai đoạn mobile — kiến trúc và cổng nghiệm thu

Baseline bất biến: `ee2e4777942a6d3260be6fae129b82cf0ca2851b`, tag `checkpoint/pre-mobile-next-phase-20261213`. Phát triển ở `feature/mobile-next-phase`; chưa đưa thay đổi chưa kiểm thử lên Production.

## Reliability

Quiz mới ghi từng đáp án qua RPC CAS: revision kỳ vọng và request UUID. Một queue trong RAM xếp thứ tự, gộp thay đổi nhanh, gửi lại cùng UUID nếu mất phản hồi trước khi ghi giá trị mới. Không có queue offline bền vững. Legacy client vẫn dùng API cũ; trigger nâng revision khi nội dung đổi. Server khóa attempt và kiểm tra live session, owner, course, câu hỏi, định dạng và hạn thi; không tin giờ client. Flush trước submit có giới hạn; hết hạn chỉ đối chiếu/chốt dữ liệu server đã nhận.

Header `X-Server-Time` neo đồng hồ hiển thị vào thời gian server cộng elapsed monotonic; đổi Date.now của thiết bị không kéo dài/rút ngắn timer. Resume lấy giờ server lại. Request refresh có timeout và lỗi mạng tách khỏi session hết hạn.

## Các đầu ra theo giai đoạn

1. Reliability và hồi quy.
2. Theo điều chỉnh mới của người dùng: dùng Git commit/tag làm mốc quay mã nguồn; chưa mở rộng portable backup key hay đặt lịch backup. Git không thay thế backup dữ liệu; công cụ backup cũ vẫn dùng trước migration.
3. Đo polling/load, mobile safe-area và trạng thái mạng.
4. PWA với cache allowlist, không cache dữ liệu cá nhân, cập nhật có kiểm soát và kill-switch worker.
5. Android đóng gói asset, chứng minh auth trước khi nghiệm thu build.
6. CI/test/backup/migration/deploy/smoke/rollback và bàn giao.

## Quyết định auth native đã qua spike

Giữ nguyên backend cookie HttpOnly + CSRF và principal/RLS. Android dùng bridge HTTP native riêng chỉ nhận đường dẫn `/api/` tới đúng origin cấu hình, quản lý cookie ở lớp native được AndroidKeyStore bảo vệ, tự gửi Origin/CSRF chính xác. JavaScript không được đọc access/refresh cookie. Không thêm bearer endpoint hoặc nới CORS/CSRF; Origin tự nó không phải xác thực, session hợp lệ vẫn bắt buộc.

Emulator đã kiểm tra login/refresh/logout bốn vai trò, khóa/reset/bắt đổi mật khẩu, cookie path và cold reopen. Hồi quy web/local tiếp tục kiểm tra scope và quyền thu hồi; smoke native QA rỗng không thay nghiệm thu mọi nghiệp vụ. Không dùng remote `server.url`, cleartext, wildcard navigation hay service worker PWA trong native build.

## Giới hạn hạ tầng

Windows operator; không có macOS/Xcode hay điện thoại thật được xác nhận. JDK/SDK đã cài trên D sau kiểm tra dung lượng; Android debug APK đã build và chạy trên emulator API37. Không mua store account, cloud build, domain hoặc nâng hosting. PWA iPhone và native Android báo riêng giả lập/build/thiết bị thật; không cam kết fullscreen hay push nền.
