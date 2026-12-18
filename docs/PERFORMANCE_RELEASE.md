# SSI Training — dashboard web và Android

## Checkpoint giữ lại

Nguồn web/PWA và Android trước dashboard: **3765a4f75f41c41390a161e51ab37fa7859ae75c**, tag mới `checkpoint/pre-performance-dashboards-20261213`, đã xác minh pushed trước chỉnh sửa. Giữ nguyên tag mobile-pilot và pre-mobile cũ.

APK 0.2.0 được giữ riêng tại `artifacts/checkpoint-mobile-pilot-20261213/ssi-training-0.2.0-debug.apk`, SHA-256 `577350d0f41876c9c099e78c1b06b09a37caa4319667c034904c7485b6dccc7d`. APK, key và dữ liệu không thuộc Git. Hash Git giữ **mã nguồn app**, không phải byte của APK hoặc backup dữ liệu.

## Thiết kế và chức năng

Thêm mục Dashboard hiệu suất dùng chung React cho desktop, mobile web/PWA và Capacitor. Admin có Tổng quan, Hiệu suất mentor, Thực tập sinh và drill-down cá nhân; mentor có Nhóm phụ trách theo đợt; TTS có Cá nhân. Manager giữ nguyên báo cáo tổng hợp hiện có. Không thêm quyền hoặc phân công mới.

Giữ Be Vietnam Pro, SSI đỏ/trắng và shell hiện có. Bố cục gồm bộ lọc kỳ/đợt/khóa/trạng thái, chỉ số kèm độ phủ, biểu đồ dễ đọc, bảng server-paged và chi tiết KPI 11 chỉ số/phản hồi/việc cần làm. Không dùng dịch vụ BI hoặc visual trả phí. Nguồn tham khảo do operator cung cấp:

- [Christmas Gift Sales](https://disco-twill-ef4.notion.site/Christmas-Gift-Sales-62a4fc9311b9451bb20fa57a4692af0d)
- [HR Analysis Dashboard](https://disco-twill-ef4.notion.site/HR-Analysis-Dashboard-d2ca6b9fbd33456ab2e2536d53537002)
- [HR Analysis Report](https://disco-twill-ef4.notion.site/HR-Analysis-Report-f5228acefd2e4ac8b4f9dc775bdddbe9)

Browser hiện không khả dụng trong lượt triển khai; Notion không đọc đủ nội dung qua web, có trang trả 429. HR Analysis Dashboard đã xem hình ở lượt thiết kế trước; nguồn tác giả HR công khai xác nhận cấu trúc tabs/filter/đổi góc nhìn. Không tuyên bố đã kiểm tra đầy đủ ba báo cáo tương tác hoặc sao chép nguyên mẫu. Tham khảo phong cách phân tầng số tổng quan–biểu đồ–bảng chi tiết, không đưa dữ liệu SSI sang Notion/Power BI.

Từ điển chỉ số, phạm vi và giới hạn: [PERFORMANCE_METRICS.md](PERFORMANCE_METRICS.md). Báo cáo mô tả hiện trạng trong khoảng ngày, không phải cơ chế tự động đánh giá nhân sự.

## Kiểm thử và triển khai

Migration mới 0061 thêm report SECURITY INVOKER, event log với unique key, mốc bắt đầu tracking và RLS tối thiểu. Không sửa 60 migration cũ hoặc cấp lại raw score. Phần KPI tái sử dụng snapshot DB công bố. Không backfill sự kiện phản hồi chưa có lịch sử.

Các kiểm thử mới xác nhận scope A/B, ID giả, role manager, thu hồi mentor, khóa/bắt đổi mật khẩu, phân trang/count/filter, công bố/missing/zero, sự kiện report/review chống retry, snapshot CSV, mobile/accessibility/error/retry. E2E toàn bộ và kết quả release được bổ sung sau khi kiểm tra thực tế.

Android 0.3.0, versionCode2, vẫn min26/target37. Asset đóng gói mới, không dùng server.url hoặc PWA worker. Bridge auth giữ nguyên; thêm chia sẻ CSV private và native print, không mở navigation/CORS/SSL. Emulator đã mở được chooser/print với tệp QA công khai; đây chưa phải nghiệm thu báo cáo trên điện thoại thật. APK phải build lại sau mỗi thay đổi UI, không tự nhận UI mới từ deployment web.

## Bằng chứng kiểm thử

24 unit, 55 integration, 3 Vercel adapter và **42 E2E** local qua; sau chỉnh sửa luồng native export, chạy thêm 6 dashboard/PWA E2E liên quan đều qua. Axe AA trong dashboard và viewport 360/390/414/768/1440 qua; toàn bộ hồi quy quiz, phiên, reset mật khẩu, công, lịch/ngày nghỉ/ngoại lệ và worker update/rollback được giữ. Audit dependency không báo lỗ hổng đã biết tại thời điểm chạy.

Fresh install **61 migration** qua Auth/RLS/private upload/nộp/chấm, cùng RPC dashboard learner và mốc tracking. Tests có ghi chỉ local cô lập, ngày nghỉ chạy tuần tự; một lượt test bổ sung bị ngắt trước khi hoàn tất đã được cleanup bằng registry và chạy lại đầy đủ. Không tính lượt bị ngắt là pass.

CI [49119243344](https://github.com/EmYeuVatLy/SSI-Learning/actions/runs/49119243344) tại `2aed2ad` và [49119883619](https://github.com/EmYeuVatLy/SSI-Learning/actions/runs/49119883619) tại `4a371a6` nhánh Production qua toàn bộ. Sửa bridge native kế tiếp được build/unit policy và smoke emulator thực tế, không suy từ CI web thành test native.

Benchmark local: 100 Auth QA, 2000 checklist, 20 người/trang; server ấm, không chạy test/build khác đồng thời. Admin 20 request p50/p95 **1025/1107 ms**, body chưa nén **10274 byte**, 0 lỗi; learner 20 request **134/150 ms**, **1820 byte**, 0 lỗi. Workspace admin rộng hơn 5 request **857/933 ms**, **1202750 byte**. Payload nhỏ hơn nhưng phép tổng hợp dashboard admin vẫn khoảng 1 giây; không khẳng định nó nhanh hơn workspace hoặc đây là số đo cloud. Chưa có endpoint dashboard ở baseline để đo trước/sau tương đương. Không thêm index thiếu query-plan/số đo.

Cloud đã backup trước 0061 bằng công cụ cũ: archive `cloud-2026-12-13T14-07-08-781Z`, 62 bảng và đầy đủ byte của 5 Storage object, mã hóa/giải mã/checksum kiểm tra, 50 giây; không xuất khóa hoặc upload archive lên Git. Không thiết lập portable key hoặc backup tự động mới theo lựa chọn của operator.

Deployment web `4a371a6502f070b087a6b8bc7997689c3e546656` Ready tại `ssi-training-nw5bn4b3z-ssi-learning1.vercel.app`, alias [ssi-training.vercel.app](https://ssi-training.vercel.app). Cloud có 61 migration. Smoke bốn vai trò qua: dashboard API/UI cho admin/mentor/learner, manager403; QA learner/mentor không có phân công nhận phạm vi rỗng, không lộ hồ sơ thật. Live/ready200, anonymous dashboard401, headers/font, 390px, offline/static-only cache và no-store qua. Đây là smoke nhẹ; không ghi bài/công hoặc load production.

APK debug cuối 0.3.0: **6558986 byte**, SHA-256 **af6dd416a8c9d4ed39a7b83cd5f040361bc3714532ef92caaa9680e1ec61b415**. Đã cài và chạy Android API37 emulator với backend Production: dashboard API/UI ba vai trò, manager403, CSV chooser, print dialog và giữ report DOM khi print đang mở; bốn vai trò login/refresh/logout, khóa/reset/bắt đổi mật khẩu, background/cold reopen, không token WebView/SW hoặc mật khẩu QA trong log. TTS QA rỗng được dùng cho xuất/in; không gọi đó là nghiệm thu báo cáo nhiều trang hoặc máy thật. CSV chờ ActivityResult, print chờ adapter onFinish; Back khi đang export không điều hướng nhầm trang bên dưới.

QA source được cleanup đúng ID; số thật trước/sau giữ **8 hồ sơ, 0 công, 3 metadata uploaded, 5 Storage object**. Không tạo lịch/phân công hoặc sửa hồ sơ thật để làm dashboard có dữ liệu đẹp. Các sửa bridge sau deployment trên không đổi API/schema; web/native tiếp tục dùng cùng dữ liệu và guard. Mốc commit/deployment cuối được xác minh khi bàn giao.

Chỉ dùng miễn phí, không thêm thẻ, store, license BI, OTA hoặc nâng cấp hosting. Không có thiết bị iPhone/Android thật để xác nhận; không gọi giả lập là nghiệm thu máy thật.

## Rollback

Promote deployment checkpoint hoặc tạo commit mới phục hồi **file ứng dụng** từ tag pre-performance, giữ 0061/schema/event/data mới. Không reset/down migration, force-push hoặc restore database để quay giao diện. API/RPC mới là phần thêm, web/APK 0.2.0 vẫn tương thích. Giữ worker kill-switch/cache theo [PWA.md](PWA.md); rollback trước dashboard vẫn có PWA nên worker sẽ kiểm tra phiên bản và người dùng cập nhật lúc an toàn.

Android: cài lại artifact 0.2.0 đã giữ, cùng debug signing key. Hạ versionCode có thể bị Android chặn; không hứa `adb install -r` đủ để downgrade. Chỉ trong lab dùng tùy chọn downgrade phù hợp hoặc uninstall/reinstall sau xác nhận mất phiên/tệp cục bộ; không xóa dữ liệu thiết bị người dùng tự động. Có thể build commit rollback thành versionCode mới để phân phối nội bộ mà không downgrade. Chưa dùng OTA/store.
