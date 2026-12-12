# Bản thử Vercel + Supabase

## 1. Phạm vi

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
| APP_URL | Origin HTTPS của website; nếu bỏ trống trong môi trường Vercel, API dùng VERCEL_URL do nền tảng cung cấp |
| GOOGLE_OAUTH_CLIENT_ID/SECRET | Chỉ thêm sau khi cấu hình Google OAuth thật; callback là APP_URL/api/auth/google/callback |

Sau khi cập nhật biến, redeploy. OAuth nên dùng domain ổn định với callback đã đăng ký, không tự thay domain callback theo mọi preview. Không sao chép password bootstrap vào biến frontend.

## 4. Tác vụ nền trong Supabase

Vercel serverless không giữ tiến trình Node/setInterval. Cấu hình ứng dụng dùng Supabase Cron, chạy SQL mỗi 5 phút để chốt quiz hết giờ và gửi nhắc hạn; không thêm endpoint cron public hoặc API key vào querystring.

Dự án Supabase Free `ssi-training-pilot` đã có đủ 42 migration và job `ssi-training-maintenance` được bật. Xem `cron.job_run_details` để kiểm tra chạy thành công. SQL thiết lập nằm ở `supabase/operations/enable-scheduled-jobs.sql`; script `disable-scheduled-jobs.sql` chỉ tắt job của SSI Training.

Đã thử bằng pg_cron thật ở local với quiz hết giờ: worker cron chốt kết quả mà không có request từ trình duyệt. Cần kiểm tra lại trên dự án cloud sau khi triển khai. [Supabase Cron](https://supabase.com/docs/guides/cron).

## 5. Kết nối và kiểm tra bản online

Đăng nhập dashboard trong browser là một phiên truy cập website. Để triển khai qua CLI/kết nối, chủ tài khoản cần hoàn tất luồng cấp quyền tương ứng. Dùng kết nối Vercel của cuộc chat hoặc đăng nhập Vercel CLI; không bật gói trả phí.

Sau deploy cần kiểm tra URL HTTPS thật, đăng nhập hai vai trò, đổi mật khẩu lần đầu, ghi danh/mở khóa, tải tệp private, nộp/chấm điểm, lịch đào tạo, chấm công và duyệt, quiz hết giờ qua cron, báo cáo và thu hồi quyền. Chỉ gọi đây là bản online sử dụng được sau các bước đó. Khi chưa có URL đã xác minh, bản local vẫn là môi trường thử đang hoạt động.

Nguồn kỹ thuật: [Node Functions](https://vercel.com/docs/functions/runtimes/node-js), [Hono on Vercel](https://vercel.com/docs/frameworks/backend/hono).
