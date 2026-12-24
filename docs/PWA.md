# PWA SSI Training

Manifest và icon SSI cho phép trình duyệt hỗ trợ cài vào màn hình chính/standalone. Android dùng nút cài khi browser phát `beforeinstallprompt`; iPhone xem hướng dẫn menu Chia sẻ → Thêm vào Màn hình chính. Chưa coi đây là nghiệm thu thiết bị thật.

Worker `/sw.js` được sinh từ build, cache prefix `ssi-training-static-<hash>`. Chỉ allowlist shell HTML tĩnh không cá nhân hóa, JS/CSS/font woff2 và icon. Không cache API/Auth/workspace/điểm/đáp án/private Storage/signed URL. Offline mở lại chỉ có shell và báo không kết nối được server; không xác nhận chấm công, nộp hay duyệt offline. Dữ liệu đang chỉnh chỉ ở RAM, có thể mất khi OS đóng ứng dụng.

Update không tự skipWaiting: người dùng chọn cập nhật, worker hỏi mọi tab. Tab đang quiz, còn form chưa lưu, modal hoặc request ghi sẽ chặn. Nếu tab không trả lời trong 4 giây, cũng không kích hoạt. Worker mới giữ cache asset cũ cho đến khi mọi client đã nhận phiên bản mới, tránh lỗi lazy chunk ở tab chưa reload. Không tự reload giữa bài thi/upload.

## Rollback

1. Dùng Git/deployment để quay ứng dụng về checkpoint; giữ migration và dữ liệu mới.
2. Worker kiểm tra `/pwa-config.json` khi điều hướng. Nếu `enabled:false`, config mất hoặc deployment cũ trả HTML thay JSON, worker tự unregister và dọn đúng cache prefix SSI trước khi trả trang online.
3. Có thể deploy config `{"enabled":false}` để tắt PWA trước khi promote bản cũ. Cần có mạng để nhận kill-switch.
4. Tab đang mở không bị tự giật reload; hướng dẫn người dùng lưu/đóng bài rồi mở lại. Trong sự cố có thể dùng Application → Service Workers → unregister và xóa cache có prefix SSI; không xóa dữ liệu app khác.

E2E local đã kiểm tra cache isolation, offline boot không giữ workspace, đổi tài khoản, update qua hai bản giả lập trên server cô lập có quiz thật, và rollback về cấu hình HTML cũ. Giả lập không thay cho cài thực tế trên iPhone/Android.

Tài liệu: https://web.dev/learn/pwa/installation/ . Không có push nền trong phạm vi này.

## Thông báo tức thời

Trên iPhone / iPad từ 16.4, mở Safari → Chia sẻ → Thêm vào Màn hình chính. Đăng nhập từ biểu tượng này. Trên Android dùng Chrome hoặc kết nối Chrome từ APK 0.3.23. Chọn chuông → Bật thông báo tức thời → Cho phép. Chọn Gửi thử để kiểm tra. Nếu bị chặn, cần cho phép thông báo của trang và của trình duyệt trong hệ điều hành. Một đăng ký gắn với một phiên, thay đổi tài khoản trên cùng trình duyệt có thể yêu cầu bật lại. Mỗi trình duyệt chỉ nhận tin của tài khoản đã kết nối gần nhất.

Khi có bản ghi mới trong notifications, hàng đợi ssi_push dùng pg_net chuyển một vé dùng một lần đến máy chủ. Máy chủ chỉ gửi thông báo chung sau khi kiểm tra người nhận, phiên, quyền và trạng thái hộp thư. Không gửi nội dung học tập, mã nhân sự hoặc dữ liệu điểm. Các nhắc việc chỉ tồn tại trên giao diện không sinh sự kiện này. Nếu ngoại tuyến, dịch vụ có thể giữ tin tối đa 20 phút. Gửi lại tối đa hai lần khi yêu cầu đến dịch vụ gặp lỗi. Không có bảo đảm thời gian nhận.

Áp dụng migration 0080. Đặt SSI_WEB_PUSH_KEYS trong vùng bí mật Production, dạng JSON do generateVAPIDKeys của web-push tạo. Không đổi cặp khóa khi phát hành phiên bản mới. Sau khi kiểm tra /api/push/key và endpoint /api/push/deliver trên ssi-training.vercel.app, bật gửi bằng INSERT INTO ssi_push.config(enabled) VALUES(true) ON CONFLICT DO NOTHING. Để tạm ngừng gửi, xóa dòng cấu hình này. Không bật trên bản sao kiểm thử. Không đưa vé liên kết, thông tin đăng ký hay khóa riêng vào log.
