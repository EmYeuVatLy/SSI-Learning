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
