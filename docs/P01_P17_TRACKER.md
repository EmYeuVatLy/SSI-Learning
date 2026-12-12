# Ma trận yêu cầu và tình trạng

Mốc kiểm tra: 12/12/2026. “Đã kiểm thử local” là bằng chứng trên Docker/Chrome của máy phát triển; không đồng nghĩa đã xuất bản online hoặc nghiệm thu chính sách nội bộ.

| Mục | Đã thực hiện | Bằng chứng/điểm còn lại |
|---|---|---|
| P01 Mục tiêu | Website desktop cho thực tập/học việc, phân biệt hồ sơ/khóa/đợt | Không nhập dữ liệu nhân sự thật |
| P02 Kiến trúc | React/TS + Hono + Supabase/Auth/Storage; cấu hình Vercel và phương án Worker | Entry point Vercel được thử với Auth thật; cần dự án cloud và kiểm thử online |
| P03 Đăng nhập | Hai bootstrap, username thật, đổi mật khẩu lần đầu, sessions/CSRF/rate limit | Google có state/PKCE/nonce và kiểm tra ID token; chưa thử OAuth thật vì thiếu cấu hình |
| P04 Phân quyền | Admin, mentor theo đợt, manager tổng hợp, learner; RLS và thu hồi phiên/phạm vi | Test đọc trái quyền, thu hồi, ẩn điểm ở DB thật |
| P05 Giao diện | Be Vietnam Pro, menu tách vai trò, biểu mẫu/modal, chia tải từng trang | Kiểm thử Chrome desktop; không làm giao diện điện thoại |
| P06 Đợt/hồ sơ | Tạo/sửa đợt, ghi danh lô atomic, 4 mốc, tạm dừng/mở lại/chuyển đợt | Test lỗi lô không ghi một phần, CAS và giữ hồ sơ cũ |
| P07 Khóa/nội dung | Khóa, 4 nhóm, học liệu/link/tệp, bài tập, quiz | Tạo khóa/lưu đợt/mở khóa được thử bằng UI |
| P08 Điểm/đào tạo | Điểm 0/NULL, điểm ẩn, lịch sử, điểm danh và học bù; tiêu chí hoàn thành | Test chấm bài, tự luận, manual grade, học bù giữ vắng gốc |
| P09 Chấm công | Vào/ra riêng, admin đối chiếu, thông báo, revision, archive/manual/correction | UI hai tài khoản; chặn tự duyệt/trùng/ghi đè/giờ tương lai |
| P10 Chương trình | 7 buổi, 9 giai đoạn, 20 checklist; đóng băng phiên bản đã dùng; thêm/sửa lịch thực tế có revision/lý do | Người phụ trách cần chốt chính sách/lịch tham chiếu; buổi đã điểm danh giữ lịch gốc |
| P11 Nhật ký/KPI | Tuần ISO, 11 chỉ số, thiếu khác 0, tính theo giai đoạn, snapshot và duyệt | SQL tự tính; không nhận điểm kết luận do client gửi |
| P12 Kèm cặp | Biên bản chia sẻ/ghi chú riêng, việc giao, minh chứng và duyệt | Test schema thật và ngăn học viên xem ghi chú riêng |
| P13 Dashboard/lịch | Bảng việc, lịch, thông báo, hỗ trợ/thảo luận, nhắc hạn độc lập trình duyệt | Cron/local runner đã có; pg_cron thật đã thử tại local; cần bật và kiểm tra lại ở cloud |
| P14 API/tệp | RLS gateway, private bucket, hoàn tất tải và link có hạn | Test upload/download ở phiên khác, sai scope/MIME/kích thước |
| P15 Lịch sử/sao lưu | Revision/snapshot; database+Auth+tệp có checksum; restore lab riêng | Phục hồi, restart, đăng nhập và đọc tệp đã qua |
| P16 Kiểm thử | Unit, integration DB thật, E2E hai context; dữ liệu 100 học viên | 100 lượt/10 đồng thời local đạt 0 lỗi; không suy thành 100 người đồng thời online |
| P17 Bàn giao | Mã nguồn, migration, hướng dẫn, cấu hình deploy và kiểm tra cài mới | Chưa có URL fullstack online; chờ kết nối Supabase/hosting và nghiệm thu |

Kết quả từng lần chạy được lưu riêng ở `.review` trên máy, không đưa token, tài khoản QA hay backup vào Git. Báo cáo kết quả đã xác minh nằm trong `PILOT_REVIEW.md`.
