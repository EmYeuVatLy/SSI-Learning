# Triển khai bản thử và bàn giao

Dashboard web/Android **0.3.1**, schema **62**, sửa kỳ báo cáo và trạng thái chờ chấm: [DASHBOARD_RELIABILITY.md](DASHBOARD_RELIABILITY.md). Mốc dashboard 0.3.0 được giữ tại [PERFORMANCE_RELEASE.md](PERFORMANCE_RELEASE.md); định nghĩa hiện hành: [PERFORMANCE_METRICS.md](PERFORMANCE_METRICS.md).

Trạng thái mobile mới nhất và quy trình rollback PWA: [MOBILE_RELEASE.md](MOBILE_RELEASE.md), schema hiện 60 migration. Các số 58/42 bên dưới là mốc trước mobile được giữ để đối chiếu.

## 1. Trạng thái

Cập nhật ngày **13/12/2026**: bộ migration mới nhất là **58**, gồm quyền mentor xác nhận công, giới hạn thời gian/ngày nghỉ và ngoại lệ theo ngày, hardening RLS/RPC, token cập nhật workspace. Báo cáo hiện hành là [READINESS_RELEASE.md](READINESS_RELEASE.md); quy trình backup cloud/Auth/Storage và giới hạn phục hồi là [CLOUD_BACKUP.md](CLOUD_BACKUP.md). Các đoạn mô tả 42 migration và push `41871c0` dưới đây là lịch sử triển khai đầu tiên, không phải phiên bản hiện hành.

Kiểm tra readiness mới bằng `/api/live` và `/api/ready`; `/api/health` giữ tương thích và chỉ kiểm tra cấu hình. Không dùng `/api/health` làm bằng chứng DB/Storage đang hoạt động. Harness test có ghi chỉ chấp nhận local, tuyệt đối không cấu hình E2E/load cả bộ lên production. `npm run test:cleanup` dọn đúng registry QA local khi không có test chạy.

Đã chạy và kiểm thử fullstack local. Dự án Supabase Free `ssi-training-pilot` đã có đủ 42 migration, hai tài khoản bootstrap và chương trình tham chiếu. Job `ssi-training-maintenance` chạy mỗi 5 phút và đã có lần `succeeded` trong `cron.job_run_details`. Website đã xuất bản tại [ssi-training.vercel.app](https://ssi-training.vercel.app); `/api/health` và đăng nhập API admin/học viên đã qua. Chưa kiểm thử toàn bộ luồng online hoặc cấu hình Google OAuth thật. URL AI Studio cũ vẫn là demo giao diện riêng.

Vercel CLI và Supabase CLI tại máy đã xác thực. Bốn biến server Production nằm trong Vercel Environment Variables; `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SESSION_SECRET` được đánh dấu Secret. Hai mật khẩu bootstrap ngẫu nhiên lưu trong `.cache/ssi-training-bootstrap.txt` tại máy, ngoài Git; đổi mật khẩu ngay khi đăng nhập lần đầu. Không gửi password, service role key, access token hoặc OAuth secret vào khung chat.

Vercel đã kết nối GitHub repo `EmYeuVatLy/SSI-Learning`, Production Branch `fullstack/ssi-training`. Push `41871c0` đã tự tạo deployment Production và đạt trạng thái Ready; URL chính, `/api/health` và đăng nhập admin đã kiểm tra lại sau deploy. Không nâng cấp gói hoặc thêm phương thức thanh toán.

## 2. Phương án không mua tên miền trong giai đoạn thử

Lựa chọn hiện tại của chủ dự án là **Vercel Hobby + Supabase Free** cho mục đích cá nhân, phi thương mại. Vercel phục vụ frontend và API, Supabase phục vụ database/Auth/private Storage và chạy job bảo trì. URL HTTPS do Vercel cấp có thể được truy cập từ nhiều máy. Dùng tên miền thử do hosting cấp; chưa cần thuê VPS hoặc mua domain. Trên máy local, tiếp tục chạy Node + Docker cho đến khi bản online qua kiểm thử. Cloudflare Workers Free vẫn là phương án dự phòng.

Tại ngày đối chiếu 12/12/2026, Supabase Free công bố 50.000 MAU, database 500 MB, kho tệp 1 GB, egress 5 GB và tối đa 2 dự án hoạt động; dự án không hoạt động một tuần có thể bị tạm dừng. Số tài khoản 100 người nằm dưới hạn MAU, nhưng phải quản lý dung lượng tệp và đo tải thực. Ví dụ 100 người × 5 tệp × 2 MB đã gần 1 GB. Không lưu video dài trong bucket thử. [Bảng giá Supabase](https://supabase.com/pricing).

Workers Free công bố 100.000 request/ngày, CPU 10 ms/request, 50 subrequest/request và 128 MB bộ nhớ. Gateway mới gộp dữ liệu workspace qua một RPC để giảm số subrequest. Vẫn cần đo CPU/độ trễ trên bản đã deploy trước khi kết luận gói Free đáp ứng; chưa bật nâng cấp trả phí. [Giới hạn Workers](https://developers.cloudflare.com/workers/platform/limits/).

## 3. Thứ tự tạo bản online

1. Đăng nhập Vercel vào đúng tài khoản Hobby, nhập repo `EmYeuVatLy/SSI-Learning` và chọn nhánh `fullstack/ssi-training` làm nhánh Production.
2. Dùng dự án Supabase Free `ssi-training-pilot` đã có đủ 42 migration. Kiểm tra `cron.job_run_details` của job `ssi-training-maintenance` để xác nhận đã chạy thành công; không chạy `db reset` trên dự án cloud.
3. Cấu hình biến môi trường server theo `.env.example`/`.dev.vars.example`. `SUPABASE_SERVICE_ROLE_KEY`, `SESSION_SECRET`, OAuth secret chỉ nằm phía server, không đặt tiền tố `VITE_`.
4. Chạy seed có chủ đích trên dự án mới bằng môi trường cloud riêng; giữ `.env` local. Seed tạo hai tài khoản bootstrap và chương trình tham chiếu, không nhập điểm/công demo hoặc nhân sự thật.
5. Cấu hình biến môi trường trên Vercel, build rồi deploy; đặt APP_URL bằng URL HTTPS thực nếu cần Google OAuth. Không đăng ký Vercel Cron vì Supabase Cron đã chạy bảo trì.
6. Kiểm tra `/api/health` trả JSON và trang SPA không nuốt request API. Với phương án dự phòng Cloudflare, giữ `[assets].run_worker_first=["/api/*"]` theo [hướng dẫn Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/).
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

Backup database không thay thế backup nội dung Storage. `npm run backup:cloud` lấy cả SQL/Auth và byte Storage; `npm run restore:cloud:verify` đã kiểm chứng snapshot cloud vào lab local cô lập, đăng nhập và tải tệp sau restart. Xem [CLOUD_BACKUP.md](CLOUD_BACKUP.md) về khóa DPAPI, bí mật nền tảng cần cấu hình lại và bản sao khác máy còn cần bố trí. [Hướng dẫn backup/restore Supabase](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).
