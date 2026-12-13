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

Chỉ dùng miễn phí, không thêm thẻ, store, license BI, OTA hoặc nâng cấp hosting. Không có thiết bị iPhone/Android thật để xác nhận; không gọi giả lập là nghiệm thu máy thật.

## Rollback

Promote deployment checkpoint hoặc tạo commit mới phục hồi **file ứng dụng** từ tag pre-performance, giữ 0061/schema/event/data mới. Không reset/down migration, force-push hoặc restore database để quay giao diện. API/RPC mới là phần thêm, web/APK 0.2.0 vẫn tương thích. Giữ worker kill-switch/cache theo [PWA.md](PWA.md); rollback trước dashboard vẫn có PWA nên worker sẽ kiểm tra phiên bản và người dùng cập nhật lúc an toàn.

Android: cài lại artifact 0.2.0 đã giữ, cùng debug signing key. Hạ versionCode có thể bị Android chặn; không hứa `adb install -r` đủ để downgrade. Chỉ trong lab dùng tùy chọn downgrade phù hợp hoặc uninstall/reinstall sau xác nhận mất phiên/tệp cục bộ; không xóa dữ liệu thiết bị người dùng tự động. Có thể build commit rollback thành versionCode mới để phân phối nội bộ mà không downgrade. Chưa dùng OTA/store.
