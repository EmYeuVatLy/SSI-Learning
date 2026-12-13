# SSI Training — nghiệm thu 13/12/2026

Bản tiếp theo mobile/PWA/Android và migration 60 được ghi riêng tại [MOBILE_RELEASE.md](MOBILE_RELEASE.md). Phần dưới giữ bằng chứng của baseline trước mobile, không phải trạng thái mới nhất.

Checkpoint đã push trước khi sửa: `88d1385adcdc864f388d1a7f55eaf9dc94eb808b`, tag `checkpoint/pre-readiness-fixes-20261213`. Giữ giao diện desktop, nhận diện SSI, font Be Vietnam Pro; responsive web, không thêm PWA/native. Không nâng cấp gói hay thêm phương thức thanh toán.

## Thay đổi

| Nhóm | Kết quả |
|---|---|
| Quyền chấm công | Database cho admin/mentor hiện hành xác nhận đúng phạm vi; chặn tự duyệt, ngoài đợt, quyền đã thu hồi và revision cũ. Bổ sung/sửa/lưu trữ vẫn chỉ admin. |
| Ngày thực tập | Guard INSERT tại database lấy giao của ngày hồ sơ và ngày đợt; end_date hồ sơ rỗng dùng ngày kết thúc đợt. Kiểm tra trạng thái, current membership, tài khoản và UTC+7. Áp dụng cả bổ sung công; ca đã có được kết thúc, không xóa lịch sử. |
| Ngày nghỉ | Ngoại lệ **theo ngày đã duyệt** > ngày nghỉ admin > lịch tuần đã duyệt/mặc định thứ 2–6. Học viên gửi/rút, admin/mentor đúng đợt duyệt; lý do, thông báo, audit, revision, chống tự duyệt và duyệt ngược ngày. |
| Phục hồi | Backup cloud mã hóa gồm SQL/Auth và byte Storage, manifest/checksum; phục hồi local cô lập và kiểm tra sau restart. Xem `CLOUD_BACKUP.md`. |
| Mobile | Drawer, header, bảng cuộn riêng có nhãn/focus, tab, form, modal, action wrap và nút chạm. Giữ bố cục desktop. |
| Frontend headers | CSP với origin học liệu cụ thể, frame-ancestors none/X-Frame-Options DENY, nosniff, referrer policy; font self-hosted. Local production static dùng cùng header để E2E kiểm tra. |
| Database | 2 search_path cố định; bỏ PUBLIC/anon EXECUTE trên SECURITY DEFINER, giữ authenticated RPC/helper cần dùng, trigger/internal riêng tư. Gộp OR các policy permissive cùng tập role, giữ ngữ nghĩa; scalar initplan cho identity độc lập hàng, giữ scope theo hàng. |
| Health/hiệu năng | `/api/live` kiểm tra tiến trình, `/api/ready` thử DB và Storage với deadline 4 giây, 200/503. Request ID/Server-Timing và log 5xx có phạm vi. Poll chỉ lấy token revision, full workspace khi thay đổi, luôn xác minh phiên mới; không cache quyền/dữ liệu cá nhân dùng chung. |
| Accessibility | Chữ #7A889E chuyển #56657A, focus bàn phím vùng cuộn, trap/restore focus modal và drawer, Esc/body scroll, kiểm tra axe AA. |
| An toàn QA | Harness có ghi chặn hosted URL, actor/đích phải thuộc QA; chọn khóa bằng ID và fixture đã kiểm chứng. Registry riêng tư cho cleanup đúng ID sau test bị ngắt; không chạy broad E2E/load lên production. |

## Kiểm thử và giới hạn

Typecheck/build qua; **18/18 unit, 49/49 integration, 3/3 Vercel adapter, 33/33 E2E** qua. Fresh install đủ **58 migration** kiểm tra Auth/RLS/private upload/nộp và chấm bài qua. `npm audit` toàn bộ dependency không báo lỗ hổng đã biết tại thời điểm chạy. Artifact `.review/` chứa bằng chứng riêng tư, không deploy. Unit/integration/Vercel/E2E và load chạy local Docker, không tương đương cam kết năng lực hosted.

Lượt E2E trước có 1 test reload ngay sau click checkout làm trình duyệt hủy request (trace status -1); đã sửa test chờ response 200 và trạng thái lưu trước reload. Không nới assertion hoặc timeout; lượt 33 test sau đó qua toàn bộ.

Mobile kiểm tra 360, 390, 414, 768, 1440 px cho admin/học viên. Upload, delay mạng xác định 120 ms, xoay màn hình và reload/tiếp tục/nộp quiz được chạy bằng Chrome và WebKit giả lập có touch. API fullscreen chỉ được gọi nếu có, từ user gesture, lỗi không chặn bài thi; WebKit vẫn hoàn tất bài khi không vào fullscreen. **Chưa có điện thoại iPhone/Android thật**, chưa xác nhận bàn phím ảo, file picker camera, Safari phần cứng hoặc mạng radio mất hẳn. Cần nghiệm thu các tình huống này trước khi bắt buộc thi trên điện thoại.

CSP cho phép Supabase private preview, YouTube/no-cookie, Vimeo, Google Docs/Drive. Các luồng login/upload/quiz được E2E trên local với CSP; không đảm bảo nội dung bên thứ ba tùy ý hoặc tài liệu cần đăng nhập Google sẽ luôn cho nhúng. Origin học liệu mới cần xét duyệt và kiểm tra lại, không mở wildcard script/frame.

## Số đo authenticated local

| Phép đo | Trước | Sau |
|---|---:|---:|
| 100 user, 10 đồng thời, 100 workspace reads: p50 | 1035 ms | 261 ms |
| Cùng load: p95 / lỗi | 1323 ms / 0 | 321 ms / 0 |
| Admin 2000 checklist rows | 1731 ms | 1233 ms |
| Full workspace vs idle probe (20 lần tuần tự mỗi route trên cùng backend mới): p50/p95 | 112/131 ms | 25/28 ms |
| Body full workspace vs idle probe | 42261 byte | 218 byte |

Body idle giảm 99,5%. Load fixture cô lập xác nhận không rò dữ liệu; không quy toàn bộ thay đổi độ trễ cho riêng RLS vì nhiều thay đổi được triển khai cùng lượt. Probe vẫn có request mỗi 15 giây nhưng không tải toàn bộ workspace khi không đổi; revision toàn cục có thể làm tài khoản khác refetch nếu nhiều hoạt động, có thể tối ưu theo phạm vi sau khi có số đo thực tế. Production chỉ smoke nhẹ.

## Triển khai và rollback

1. Backup mã hóa cloud trước thay đổi. Chạy kiểm tra local và fresh install. Áp dụng migration mới **0056 → 0057 → 0058**, không reset cloud.
2. Push nhánh `fullstack/ssi-training`, đợi Vercel Git deploy Ready, kiểm tra commit gắn Production/alias `ssi-training.vercel.app`, region `sin1`, headers, `/api/live`, `/api/ready`, auth/updates và cron. Production không chạy harness ghi toàn bộ.
3. Lấy backup cloud sau deploy; kiểm tra không sót QA và số lượng nghiệp vụ thật không đổi.

Smoke online có phạm vi riêng: `npx tsx scripts/smoke-production.ts`. Script cố định domain/dự án, tạo identity QA mới cho từng role, chỉ đăng nhập/đọc workspace/updates/logout, kiểm tra header/font/bố cục và so số lượng nghiệp vụ trước/sau. Registry riêng tư cho cleanup nếu bị ngắt. Không nhập/chỉnh khóa, đợt, ngày nghỉ hay chấm công thật. Không dùng nó để suy ra sức tải cloud.

Đã xác nhận Vercel Git deployment `ssi-training-790aitobc-ssi-learning1.vercel.app` Ready, build log ghi commit **7eac742**, API `sin1`, alias Production `ssi-training.vercel.app`. HTML có đủ headers, font self-hosted 200/immutable, live/ready 200 và workspace anonymous 401. QA learner/mentor/manager/admin đăng nhập, workspace, bố cục và đăng xuất đều qua; không có pageerror. Learner QA chưa ghi danh đo nhẹ 5 request/route: full workspace 10264 byte, p50/p95 **407/1021 ms**; idle probe 217 byte, **239/356 ms**, 0 lỗi. Đây là ít mẫu trên tài khoản rỗng, không tương đương benchmark dữ liệu thật hay load hosted.

Cleanup online đã xác minh: 8 hồ sơ thật tổng cộng, 0 bản ghi công, 1 metadata tệp uploaded và 3 Storage object giữ nguyên trước/sau; không sót identity QA của lượt này. Backup/restore sau deploy qua với 62 bảng, 4 tệp tính cả QA proof, 91 giây gồm backup 48 giây. Cloud → local cô lập; chưa phục hồi sang hosted mới.

Rollback nhanh: promote deployment ứng dụng của checkpoint, hoặc tạo commit mới phục hồi **file ứng dụng** từ tag checkpoint rồi push. **Giữ nguyên** thư mục `supabase/migrations` với 0056–0058 và lịch sử migration cloud; không chạy down/reset, không nhập backup đè dữ liệu đã phát sinh. Schema thêm bảng/RPC/field tương thích client cũ, nhưng các guard an toàn ngày/ngày nghỉ vẫn có hiệu lực. Rollback ứng dụng có thể làm nút mentor cũ hiển thị sai và ẩn màn hình ngoại lệ; nếu cần sửa nghiệp vụ database, tạo migration tiến mới có review. Archive chỉ dùng cho sự cố mất/hỏng dữ liệu qua quy trình phục hồi riêng.

## Vận hành miễn phí và phần còn lại

Cloud đã áp dụng đủ **58 migration**. Advisors WARN sau migration: **0 search_path mutable, 0 anon SECURITY DEFINER EXECUTE, 0 auth/RLS initplan, 0 multiple permissive policies**. Giữ **53 cảnh báo authenticated SECURITY DEFINER** có chủ đích: helper phân quyền và RPC nghiệp vụ cần được gọi từ phiên đăng nhập, bên trong vẫn kiểm tra session/role/scope/revision. Đây không phải kết luận mọi hàm tuyệt đối an toàn; các hồi quy gọi trực tiếp đã kiểm tra tình huống trái quyền. Còn **1 cảnh báo leaked-password protection**: Supabase chỉ cung cấp tính năng đó từ Pro, nên giữ Free và không bật nâng cấp. Mật khẩu ứng dụng tối thiểu 8 ký tự, có rate-limit và thu hồi phiên khi reset/khóa. [Supabase password security](https://supabase.com/docs/guides/auth/password-security).

Kiểm tra cloud ngay sau migration: cron active `*/5 * * * *`, lần gần nhất succeeded; database khoảng **17,8 MB**, Storage **7,89 MB / 3 object**. Những số này là snapshot, không bao gồm số đo egress tháng.

`npm run check:operations` xác nhận cron gần nhất succeeded và đo database/Storage. Chưa có hệ thống theo dõi liên tục hay lịch backup tự động; operator chịu trách nhiệm chạy/check và bố trí bản sao khác máy cùng khóa khôi phục. SQL không đo được egress/billing của Vercel/Supabase: cần xem Usage dashboard khi mở nghiệm thu và sau khi có người dùng thật. Giữ Free/Hobby theo mục đích cá nhân phi thương mại đã xác nhận; nếu thay đổi mục đích cần xem lại điều khoản. [Vercel Hobby](https://vercel.com/docs/plans/hobby), [Supabase Free limits](https://supabase.com/pricing).

Mức sẵn sàng: desktop có thể mở đợt pilot có giám sát sau production smoke; mobile web có thể cho dùng thử, chưa nên coi là đã nghiệm thu thiết bị thật. Không cam kết SLA hoặc tải đồng thời trên cloud từ số đo local.
