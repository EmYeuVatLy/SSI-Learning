# SSI Training

Website desktop đào tạo và quản lý thực tập sinh/học việc cho chi nhánh SSI. Frontend React/TypeScript/Vite, API Hono/TypeScript, Supabase PostgreSQL/Auth và kho tệp riêng. Dữ liệu nghiệp vụ được lưu trong database; không có bộ chuyển vai trò giả hoặc dữ liệu nghiệp vụ trong LocalStorage.

Nhánh `fullstack/ssi-training` chứa ứng dụng này. Nhánh `main` của kho SSI-Learning giữ bản Moodle cũ. Demo AI Studio đã xuất bản trước đây là bản giao diện riêng; chưa kết nối backend mới này.

## 1. Chạy thử local

Yêu cầu Node.js 24, Docker Desktop đang chạy, Git và Chrome để chạy kiểm thử giao diện. Thư mục dự án, cache và dữ liệu Docker của máy thử hiện đặt ở ổ D.

```powershell
npm ci
npx supabase start --exclude studio,realtime,edge-runtime,logflare,vector,imgproxy,supavisor
npm run db:migrate
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Lấy thông tin môi trường bằng `npx supabase status --output env`, rồi điền URL, anon key, service role key và SESSION_SECRET vào `.env` trên máy. Không gửi các giá trị này vào chat hoặc commit lên Git. Dùng mật khẩu khởi tạo riêng trong các biến `SEED_*_PASSWORD`.

```powershell
npm run seed:initial
npm run dev
```

Mở [http://localhost:3000](http://localhost:3000). Hai username bootstrap là `nhanvh.admin@ssi` và `kiennt.intern@ssi`; mật khẩu được đọc từ môi trường. Script chạy lại giữ nguyên tài khoản và mật khẩu đã có. Lần đầu đăng nhập phải đổi mật khẩu; API và RLS cùng chặn nghiệp vụ trước khi đổi. Không tạo khóa học hay điểm demo trong seed.

Để chạy bản đã build thay cho chế độ phát triển: `npm run build`, rồi `npm start`. Cả hai cách dùng cùng Auth/database và địa chỉ local.

Server Node tự chạy tác vụ chốt quiz hết giờ và nhắc hạn mỗi 5 phút, kể cả khi đóng trình duyệt. Có thể chạy một lượt bằng `npm run jobs`. Khi triển khai Workers, `scheduled` dùng cùng thủ tục database và ledger chống gửi trùng.

## 2. Kiểm tra và sao lưu

```powershell
npm run typecheck
npm test
npm run test:integration
npm run build
npm run dev
# Trong terminal khác khi server đang chạy:
npm run test:e2e
```

Kiểm thử tích hợp dùng tài khoản QA tạo ngẫu nhiên, Auth/DB/Storage thật và dọn đúng các ID đã tạo. Hai tài khoản bootstrap không bị đổi mật khẩu bởi bộ kiểm thử. Kiểm thử trình duyệt dùng hai context độc lập, không mock API.

`npm run test:load` tạo 100 tài khoản QA và 2.000 checklist, đo 100 lượt tải với 10 phiên đồng thời. Kết quả này phản ánh Docker local, không thay cho đo tải online.

Dừng server và mọi tác vụ ghi trước `npm run backup:local`. Bản sao trong `backups/` gồm PostgreSQL, Auth/mapping và tệp riêng kèm SHA-256. Đây là dữ liệu riêng, không nằm trong Git. `npm run restore:verify` phục hồi vào lab riêng ở cổng 55321/55322, khởi động lại rồi thử đăng nhập và đọc tệp. Lệnh này chỉ cho phép đích lab cố định, không phục hồi đè bản đang chạy.

`npx tsx scripts/verify-clean-install.ts` thử áp dụng toàn bộ migration trong lab riêng ở cổng 56321/56322. Các script lab hiện dành cho môi trường Windows/Docker đang dùng.

## 3. Phạm vi đã xây dựng

Admin tạo tài khoản, đợt, khóa học, ghi danh lô, phân công mentor/quản lý, chỉnh tiêu chí hoàn thành, quản lý nội dung, chấm bài, duyệt nhật ký/KPI, checklist, học bù và công. Học viên học liệu, nộp bài/tệp, làm quiz có giờ máy chủ, nhật ký và KPI theo phiên bản chương trình, công việc mentor giao và tự khai giờ vào/ra. Mentor làm việc trong đợt được phân công; quản lý chỉ đọc báo cáo tổng hợp của đợt được cấp quyền.

Các bước công, điểm và KPI có cơ chế lưu lịch sử; giờ vào/ra tự khai được tách khỏi giờ admin xác nhận. Tệp cần hoàn tất kiểm tra dung lượng/định dạng thực tế trước khi đính kèm. Link tải có hạn và kiểm tra RLS. Điểm ẩn được che ở cả bảng chính và lịch sử bài nộp.

Xem [hướng dẫn sử dụng](docs/USER_GUIDE.md), [API/schema](docs/API_AND_SCHEMA.md), [ma trận yêu cầu](docs/P01_P17_TRACKER.md) và [báo cáo nghiệm thu thử](docs/PILOT_REVIEW.md).

## 4. Đưa bản thử lên mạng

Theo lựa chọn mới nhất, bản thử được chuẩn bị cho Vercel + Supabase: `api/index.ts` chạy API serverless, `vercel.json` phục vụ SPA và API cùng origin; Supabase Cron chạy bảo trì độc lập. Cấu hình Cloudflare vẫn có thể dùng như một phương án khác. Chưa xuất bản backend online hoặc kết nối dự án Supabase cloud; Google OAuth thật chưa bật. Không dùng URL demo AI Studio cũ làm bằng chứng hệ thống này đã chạy online.

Sau khi kết nối tài khoản: áp dụng migration theo thứ tự, cấu hình biến bí mật phía server, bật Supabase Cron bằng script operations, chạy seed có chủ đích và kiểm thử online. `npm run test:vercel` kiểm tra entry point với Auth thật; `npm run test:db-jobs` thử pg_cron thật trong database local. Chi tiết ở [VERCEL.md](docs/VERCEL.md) và [DEPLOYMENT.md](docs/DEPLOYMENT.md). Chưa mua tên miền hoặc bật dịch vụ trả phí.
