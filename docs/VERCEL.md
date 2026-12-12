# Bản thử Vercel + Supabase

## 1. Phạm vi

Theo yêu cầu dùng thử Vercel, ứng dụng có API serverless tại `api/index.ts` và cấu hình `vercel.json` cho React/Vite. URL API và website cùng origin, Auth dùng cookie HttpOnly/Secure và CSRF như bản Node local. Tệp tiếp tục ở Supabase private Storage, không ghi vào filesystem tạm của Vercel.

Vercel không thay thế Supabase. Hai tài khoản website được tạo bởi script seed phía server sau khi có database/Auth của dự án cloud. Không đưa `.env` local, backup hoặc thông tin Auth thử local lên Vercel.

## 2. Chi phí cần kiểm tra trước triển khai

Vercel Hobby miễn phí nhưng dành cho mục đích cá nhân/phi thương mại. Không mặc định coi hệ thống đào tạo nội bộ SSI được vận hành miễn phí lâu dài trên Hobby. Nếu tài khoản có Pro Trial, có thể thử trong giới hạn trial mà không thêm phương thức thanh toán; không tự bật gói trả phí. Tài liệu Pro Trial nêu thời hạn 14 ngày, và không bị tính tiền nếu không thêm phương thức thanh toán. Sau trial, cần chọn phương án phù hợp trước khi sử dụng cho chi nhánh. [Vercel Pricing](https://vercel.com/pricing), [Pro Trial](https://vercel.com/docs/plans/pro-plan/trials).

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
| APP_URL | Origin HTTPS của website; nếu bỏ trống trong môi trường Vercel, API dùng VERCEL_URL do nền tảng cung cấp |
| GOOGLE_OAUTH_CLIENT_ID/SECRET | Chỉ thêm sau khi cấu hình Google OAuth thật; callback là APP_URL/api/auth/google/callback |

Sau khi cập nhật biến, redeploy. OAuth nên dùng domain ổn định với callback đã đăng ký, không tự thay domain callback theo mọi preview. Không sao chép password bootstrap vào biến frontend.

## 4. Tác vụ nền trong Supabase

Vercel serverless không giữ tiến trình Node/setInterval. Cấu hình ứng dụng dùng Supabase Cron, chạy SQL mỗi 5 phút để chốt quiz hết giờ và gửi nhắc hạn; không thêm endpoint cron public hoặc API key vào querystring.

Áp dụng toàn bộ migration trước. Sau đó dùng SQL Editor của đúng dự án để chạy `supabase/operations/enable-scheduled-jobs.sql` bằng quyền postgres. Script tạo đúng một job có tên `ssi-training-maintenance`; chạy lại không tạo job trùng. Hàm bảo trì nằm trong schema riêng, các role ứng dụng không được gọi. Xem `cron.job_run_details` để kiểm tra chạy thành công. Script `disable-scheduled-jobs.sql` chỉ tắt job của SSI Training.

Đã thử bằng pg_cron thật ở local với quiz hết giờ: worker cron chốt kết quả mà không có request từ trình duyệt. Cần kiểm tra lại trên dự án cloud sau khi triển khai. [Supabase Cron](https://supabase.com/docs/guides/cron).

## 5. Kết nối và kiểm tra bản online

Đăng nhập dashboard trong browser là một phiên truy cập website. Để triển khai qua CLI/kết nối, chủ tài khoản cần hoàn tất luồng cấp quyền tương ứng. Dùng kết nối Supabase/Vercel của cuộc chat hoặc chạy `powershell -File scripts/connect-preview.ps1`; script chỉ mở đăng nhập, chưa tạo tài nguyên, deploy hoặc bật gói.

Sau deploy cần kiểm tra URL HTTPS thật, đăng nhập hai vai trò, đổi mật khẩu lần đầu, ghi danh/mở khóa, tải tệp private, nộp/chấm điểm, lịch đào tạo, chấm công và duyệt, quiz hết giờ qua cron, báo cáo và thu hồi quyền. Chỉ gọi đây là bản online sử dụng được sau các bước đó. Khi chưa có dự án cloud và URL đã xác minh, bản local vẫn là môi trường thử đang hoạt động.

Nguồn kỹ thuật: [Node Functions](https://vercel.com/docs/functions/runtimes/node-js), [Hono on Vercel](https://vercel.com/docs/frameworks/backend/hono).
