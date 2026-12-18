# Bản thử Vercel + Supabase

Dashboard hiệu suất và schema **61**: [PERFORMANCE_RELEASE.md](PERFORMANCE_RELEASE.md). Giữ origin, CSRF và các headers như trước; không dùng BI có phí.

Cập nhật mobile/PWA/Android và migration 60: [MOBILE_RELEASE.md](MOBILE_RELEASE.md). Các mốc 58/42 bên dưới là lịch sử trước mobile.

## 1. Phạm vi

Cập nhật 13/12/2026: xem [READINESS_RELEASE.md](READINESS_RELEASE.md) cho migration **58**, responsive và checklist triển khai hiện hành. Các mốc 42 migration/push `41871c0` dưới đây là lịch sử lần xuất bản đầu tiên. Readiness thực tế: `/api/live` (process), `/api/ready` (DB + Storage, timeout 4 giây, 200/503), không dùng health cấu hình cũ để kết luận dịch vụ sẵn sàng.

`vercel.json` thêm CSP, chống nhúng trang, nosniff và referrer policy cho frontend; giữ API no-store và assets immutable. CSP chỉ cho script/font nội bộ, các frame học liệu đã được xét và đúng Supabase origin. Không thêm origin tùy ý để chữa lỗi mà chưa kiểm tra luồng nhúng. Font Be Vietnam Pro được đóng gói tại chỗ. Function giữ vùng Singapore `sin1`.

Theo yêu cầu dùng thử Vercel, ứng dụng có API serverless tại `api/index.ts` và cấu hình `vercel.json` cho React/Vite. URL API và website cùng origin, Auth dùng cookie HttpOnly/Secure và CSRF như bản Node local. Tệp tiếp tục ở Supabase private Storage, không ghi vào filesystem tạm của Vercel.

Vercel không thay thế Supabase. Hai tài khoản website được tạo bởi script seed phía server sau khi có database/Auth của dự án cloud. Không đưa `.env` local, backup hoặc thông tin Auth thử local lên Vercel.

## 2. Chi phí cần kiểm tra trước triển khai

Vercel Hobby miễn phí nhưng dành cho mục đích cá nhân/phi thương mại. Chủ dự án xác nhận bản thử này dùng cho mục đích cá nhân, phi thương mại và cần truy cập từ nhiều máy. Gói Hobby không giới hạn website vào một thiết bị; mức sử dụng tài nguyên vẫn có hạn. Nếu sau này chuyển sang vận hành đào tạo nội bộ như hoạt động doanh nghiệp, cần xem lại điều khoản trước khi tiếp tục dùng Hobby. [Vercel Hobby](https://vercel.com/docs/plans/hobby), [Điều khoản Vercel](https://vercel.com/legal/terms#4-hobby-plan).

Trong mọi trường hợp không thêm thẻ, không mua tên miền, không bật nâng cấp tính phí khi chưa có chỉ dẫn riêng. Supabase dùng dự án Free mới; không chuyển các dự án khác lên gói có phí.

## 3. Nhập mã vào Vercel

Nguồn: kho `EmYeuVatLy/SSI-Learning`, nhánh **fullstack/ssi-training**. Nhánh `main` là Moodle cũ; không chọn nhầm để build frontend mới. Root Directory là thư mục gốc của nhánh này. Chọn Vite, Build Command `npm run build`, Output Directory `dist`, Node.js 24; cấu hình có sẵn trong `vercel.json`. Các đường dẫn `/api/*` đi tới function trước SPA fallback, không trả HTML thay JSON.

Thêm biến môi trường phía server ở đúng môi trường Preview/Production:

| Biến | Nội dung |
|---|---|
| SUPABASE_URL | URL dự án cloud đã tạo |
| SUPABASE_ANON_KEY | Khóa anon của đúng dự án |
| SUPABASE_SERVICE_ROLE_KEY | Khóa server; đánh dấu sensitive, không dùng tiền tố VITE_ |
| SESSION_SECRET | Chuỗi ngẫu nhiên riêng cho môi trường |
| APP_URL | Origin HTTPS cố định `https://ssi-training.vercel.app`; cần đặt để CSRF chấp nhận URL Production thay vì URL riêng từng lần deploy |
| GOOGLE_OAUTH_CLIENT_ID/SECRET | Chỉ thêm sau khi cấu hình Google OAuth thật; callback là APP_URL/api/auth/google/callback |

Sau khi cập nhật biến, redeploy. OAuth nên dùng domain ổn định với callback đã đăng ký, không tự thay domain callback theo mọi preview. Không sao chép password bootstrap vào biến frontend.

## 4. Tác vụ nền trong Supabase

Vercel serverless không giữ tiến trình Node/setInterval. Cấu hình ứng dụng dùng Supabase Cron, chạy SQL mỗi 5 phút để chốt quiz hết giờ và gửi nhắc hạn; không thêm endpoint cron public hoặc API key vào querystring.

Dự án Supabase Free `ssi-training-pilot` đã có đủ 42 migration và job `ssi-training-maintenance` được bật; `cron.job_run_details` đã ghi nhận lần chạy `succeeded`. SQL thiết lập nằm ở `supabase/operations/enable-scheduled-jobs.sql`; script `disable-scheduled-jobs.sql` chỉ tắt job của SSI Training.

Đã thử bằng pg_cron thật ở local với quiz hết giờ: worker cron chốt kết quả mà không có request từ trình duyệt. Cần kiểm tra lại trên dự án cloud sau khi triển khai. [Supabase Cron](https://supabase.com/docs/guides/cron).

## 5. Kết nối và kiểm tra bản online

Vercel đã xuất bản Production tại [ssi-training.vercel.app](https://ssi-training.vercel.app). Trang chủ, `/api/health`, đăng nhập API hai vai trò và yêu cầu đổi mật khẩu lần đầu đã được xác nhận. GitHub repo `EmYeuVatLy/SSI-Learning` đã kết nối; Production Branch là `fullstack/ssi-training`. Push `41871c0` đã tự tạo deployment Production ở trạng thái Ready, sau đó `/api/health` và đăng nhập admin tiếp tục hoạt động.

Trước nghiệm thu cần đổi mật khẩu hai tài khoản bootstrap, rồi kiểm tra ghi danh/mở khóa, tải tệp private, nộp/chấm điểm, lịch đào tạo, chấm công và duyệt, quiz hết giờ qua cron, báo cáo, thu hồi quyền và sao lưu/phục hồi. Chỉ gọi đây là bản online sử dụng được sau các bước đó.

Nguồn kỹ thuật: [Node Functions](https://vercel.com/docs/functions/runtimes/node-js), [Hono on Vercel](https://vercel.com/docs/frameworks/backend/hono).
