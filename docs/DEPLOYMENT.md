# Triển khai bản thử và bàn giao

## 1. Trạng thái

Đã chạy và kiểm thử fullstack local. Chưa có dự án Supabase cloud được kết nối; plugin Supabase đã được đề xuất nhưng hiện chưa cài/kết nối. Chưa có cấu hình Google OAuth thật và chưa xuất bản backend lên hosting. URL AI Studio cũ vẫn là demo giao diện riêng.

Việc còn cần từ chủ dự án là kết nối tài khoản Supabase và tài khoản hosting dùng để tạo tài nguyên thử. Không gửi password, service role key, access token hoặc OAuth secret vào khung chat. Điền qua kết nối hoặc phần Secrets của dịch vụ.

Chủ tài khoản đã thông báo đăng nhập dashboard Supabase và Vercel trong Codex. CLI tại máy và các kết nối công cụ hiện chưa được xác thực; phiên đăng nhập website không cung cấp token cho CLI. Cần quyền điều khiển tab đang mở hoặc kết nối tương ứng để triển khai. Script `scripts/connect-preview.ps1` mặc định mở luồng Supabase + Vercel nếu chọn dùng CLI; chưa tạo tài nguyên, deploy hoặc mua gói.

## 2. Phương án không mua tên miền trong giai đoạn thử

Lựa chọn hiện tại của chủ dự án là **Vercel + Supabase**. Mã và kiểm thử đã được thêm, xem [VERCEL.md](VERCEL.md). Chỉ dùng phương án không phát sinh phí; không thêm phương thức thanh toán. Cần kiểm tra gói Vercel phù hợp với mục đích dùng thử và sử dụng nội bộ trước khi deploy.

Phương án dự phòng là frontend/static assets và API Hono trên Cloudflare Workers, cùng Supabase Free cho database/Auth/private Storage. Dùng tên miền thử do hosting cấp; chưa cần thuê VPS hoặc mua domain. Trên máy local, tiếp tục chạy Node + Docker cho đến khi bản online qua kiểm thử. Các bước Cloudflare bên dưới được giữ làm phương án dự phòng.

Tại ngày đối chiếu 12/12/2026, Supabase Free công bố 50.000 MAU, database 500 MB, kho tệp 1 GB, egress 5 GB và tối đa 2 dự án hoạt động; dự án không hoạt động một tuần có thể bị tạm dừng. Số tài khoản 100 người nằm dưới hạn MAU, nhưng phải quản lý dung lượng tệp và đo tải thực. Ví dụ 100 người × 5 tệp × 2 MB đã gần 1 GB. Không lưu video dài trong bucket thử. [Bảng giá Supabase](https://supabase.com/pricing).

Workers Free công bố 100.000 request/ngày, CPU 10 ms/request, 50 subrequest/request và 128 MB bộ nhớ. Gateway mới gộp dữ liệu workspace qua một RPC để giảm số subrequest. Vẫn cần đo CPU/độ trễ trên bản đã deploy trước khi kết luận gói Free đáp ứng; chưa bật nâng cấp trả phí. [Giới hạn Workers](https://developers.cloudflare.com/workers/platform/limits/).

## 3. Thứ tự tạo bản online

1. Kết nối tài khoản, kiểm tra đúng tổ chức và các dự án hiện có. Tạo dự án thử Free mới, ưu tiên khu vực gần người dùng Việt Nam; không sửa đè dự án đang dùng.
2. Với CLI Supabase 3.6.0 đã đăng nhập đúng tài khoản, áp dụng migration bằng `npx supabase migration up --remote=PROJECT_REF`. Kiểm tra danh sách thay đổi trước thao tác cloud; không chạy `db reset` trên dự án thật.
3. Cấu hình biến môi trường server theo `.env.example`/`.dev.vars.example`. `SUPABASE_SERVICE_ROLE_KEY`, `SESSION_SECRET`, OAuth secret chỉ nằm phía server, không đặt tiền tố `VITE_`.
4. Chạy seed có chủ đích trên dự án mới bằng môi trường cloud riêng; giữ `.env` local. Seed tạo hai tài khoản bootstrap và chương trình tham chiếu, không nhập điểm/công demo hoặc nhân sự thật.
5. Kiểm tra tên Worker chưa trùng tài nguyên khác. Cấu hình secrets trên Cloudflare, build rồi deploy bằng Wrangler; đặt APP_URL bằng URL HTTPS thực.
6. Giữ `[assets].run_worker_first=["/api/*"]` để request API luôn qua backend thay vì bị SPA trả HTML. Cấu hình này theo [hướng dẫn Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/).
7. Nếu bật Gmail cá nhân: tạo OAuth client của dự án, khai báo callback `APP_URL/api/auth/google/callback`, đúng các origin được dùng; cấu hình client ID/secret phía server. Admin liên kết và phê duyệt Gmail trước. Thử đăng nhập, email chưa được duyệt, state sai và tài khoản khóa.
8. Chạy lại hai context admin/học viên, tải tệp private, quiz hết giờ khi đóng tab, duyệt công, CSV, thu hồi quyền, CPU/request budget và sao lưu/phục hồi. Chỉ xuất URL nghiệm thu sau khi các bước này qua.

## 4. Tiêu chí trước khi đưa dữ liệu thật

| Điều kiện | Cần xác nhận |
|---|---|
| Chính sách | Chủ chương trình chốt 7 buổi, lịch, KPI/mục tiêu từng giai đoạn, điểm đạt và tiêu chí hoàn thành |
| Tài khoản | Hai bootstrap đổi mật khẩu; danh sách Gmail được duyệt rõ ràng; xác minh lại phân quyền mentor/manager |
| Nghiệp vụ | Admin tạo đợt/khóa và ghi danh được; học viên mở khóa, nộp bài, quiz, nhật ký; admin đối soát công |
| Tệp | Bucket private; không truy cập chéo; theo dõi storage/egress; tệp thực hành không chứa dữ liệu khách hàng thật |
| Khả năng phục hồi | Có bản database/Auth/tệp và checksum; thử phục hồi độc lập rồi đăng nhập/đọc tệp sau restart |
| Hạ tầng | Có URL HTTPS thực, cron chạy, logs không lộ bí mật, có người phụ trách sao lưu và hỗ trợ |
| Nghiệm thu | Người dùng thử hoàn thành kịch bản, ghi nhận lỗi và duyệt trước khi vận hành |

Backup database không thay thế backup nội dung Storage. Script local đã lấy cả hai; khi chuyển sang cloud phải thiết lập quy trình backup tương ứng cho cloud và thử phục hồi lại. [Hướng dẫn backup/restore Supabase](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).
