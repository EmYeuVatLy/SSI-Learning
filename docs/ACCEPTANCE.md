# Theo dõi hoàn thiện SSI Training — S01–S26

Ngày thực hiện: 09/12/2026. Phạm vi chỉ localhost; dùng dữ liệu giả, giữ dữ liệu người dùng hiện có. “Đã triển khai” nghĩa là có backend và giao diện thực hiện, không đồng nghĩa đã nghiệm thu nghiệp vụ hoặc được phép triển khai máy chủ.

## 1. Bảng theo dõi

| Mã | Mức | Công việc và kết quả thực hiện | Bằng chứng kiểm tra / tiêu chí | Còn cần hoàn thiện hoặc xác nhận |
|---|---|---|---|---|
| S01 | P0 | Tách đợt, khóa Moodle, ba ngày bắt đầu, kỳ lịch, tuần lộ trình, điểm và trạng thái; ghi giả định trong cấu hình | `policy.php`, hướng dẫn sử dụng, `REFERENCE-MAP.md` | Chủ nhiệm chốt tuần đầu, lượt xem, trọng số, định mức, toán tử và điều kiện đạt |
| S02 | P0 | 14 bảng mới bên cạnh 2 bảng công; ID ổn định, unique kỳ/người và snapshot audit | XMLDB upgrade; service tests về trùng, sửa, lịch sử và phiên bản | Chính sách lưu trữ/xóa dữ liệu thực tế cần đơn vị phê duyệt |
| S03 | P0 | Người học riêng mình; mentor theo đợt; quản lý chỉ tổng hợp; admin toàn hệ thống; thu hồi quyền và hết thời hạn | Backend và HTTP chặn profile/export/import/admin truy cập chéo | Google OAuth/SMTP chưa có thông tin cấu hình; dùng manual login trong pilot |
| S04 | P0 | Tạo/sửa đợt, thêm/cập nhật thành viên, phân công và thu hồi mentor/quản lý; lịch sử hồ sơ cũ được giữ | Service tests đa đợt và ổn định ID | Chốt danh sách người tham gia thật; chưa tự nhập danh sách Excel |
| S05 | P0 | Mẫu 7 buổi/6 tuần, liên kết khóa Moodle; giai đoạn, chỉ tiêu, ngưỡng và hạn được chỉnh bằng biểu mẫu; phiên bản hiệu lực tương lai | HTTP render form và từ chối ngưỡng sai; API chặn backdate và đổi kết quả cũ | Lịch/nội dung và quy tắc chính thức chưa được chủ nhiệm duyệt |
| S06 | P1 | Giữ khóa Moodle, ảnh bìa thật, học liệu/forum và điều hướng; không ghi đè khóa do người dùng tạo | HTTP upload/sửa ảnh và tên khóa qua Moodle thật | Cần học liệu, mô tả và ảnh khóa chính thức do SSI cung cấp |
| S07 | P0 | Tận dụng bài tập Moodle: nháp, xác nhận nộp, hạn/cutoff, mở lại, tệp, điểm/phản hồi | `acceptance.php`, `lms_boundaries.php`: draft, cutoff, file ACL, reopen giữ tệp và gradebook | Cấu hình hạn, quy tắc nộp lại của chương trình thật; người phụ trách dùng thử |
| S08 | P0 | Quiz native có lưu đáp án, khôi phục, tự nộp hết giờ, chấm điểm và giới hạn lượt; số hoàn thành khóa dùng completion API | Native assessment tests; bỏ suy luận “100% activity = course complete” ở dashboard | Chốt review visibility, điểm đạt và tiêu chí completion cho học liệu thật |
| S09 | P0 | Xác nhận buổi và học bù liên kết; không đếm hai lần, giữ lịch sử vắng; tách công thực tập | Backend + HTTP đánh dấu vắng rồi học bù | Chọn quy trình chính thức giữa Attendance gốc và xác nhận chương trình; native report hiện đếm mã P/L |
| S10 | P0 | Công theo ngày/giờ máy chủ, khóa bấm lặp, snapshot ca; đề nghị và duyệt/từ chối điều chỉnh có lý do | 34 clock backend + HTTP concurrency; API correction giữ bản gốc và chặn tự duyệt | Quản trị cần đối soát thực tế; không dùng làm bảng lương |
| S11 | P0 | 9 giai đoạn, 26 tuần và duy trì; tách vị trí theo lịch với giai đoạn báo cáo và kết quả | Policy boundaries; trang Lộ trình; form phiên bản | Chủ nhiệm xác nhận các mốc nếu khác mẫu |
| S12 | P0 | 20 checklist, hạn theo tuần, bằng chứng, mentor xác nhận và mở lại có lý do | API và HTTP submit/confirm; xác nhận cũ không bị người học ghi đè | Rà soát câu chữ theo thực hành SSI chính thức |
| S13 | P0 | Nháp → gửi → cần sửa → gửi lại → duyệt → mở lại; audit và optimistic revision | Backend + HTTP hai phiên độc lập; một bản ghi mỗi kỳ; readonly có giải thích | Dùng thử với người học/mentor thực tế bằng dữ liệu giả |
| S14 | P0 | 11 kiểu KPI; flow/stock/weighted/rate riêng; giữ raw, cap điểm, phân biệt 0/trống/N/A; thiếu kỳ cộng dồn không coi bằng 0 | Pure scorer + service tests: weighted mean, stock latest, stage sum, missing, strict operator, frozen scores | Định nghĩa dữ liệu/trọng số/định mức tham chiếu vẫn chờ chốt; không có API mạng xã hội tự động |
| S15 | P0 | Tách thiếu dữ liệu, trễ báo cáo, điểm cần hỗ trợ và vi phạm mentor chủ động xác nhận; sắp hết hạn khác đã hết hạn | Summary snapshots; case tests và giao diện ghi nhận kèm minh chứng | Cần thống nhất quy trình xử lý ghi nhận; không có quyết định nhân sự tự động |
| S16 | P1 | Buổi kèm cặp, phản hồi chung, ghi chú riêng, việc có hạn/owner, gửi kết quả và mentor xác nhận | HTTP task flow; private notes không có trong HTML người học, audit chung hoặc CSV | Người phụ trách nghiệm thu cách dùng thực tế |
| S17 | P1 | Snapshot nền có nguồn/ngày, nguyên văn, đơn vị, số/khoảng/mô tả; không cộng vào thành tích | Backend + HTTP giữ khoảng 30–40, không tự lấy 35; baseline không đổi score | Dữ liệu thật chưa được nhập và cần duyệt chuẩn hóa trước khi dùng |
| S18 | P1 | Dashboard cá nhân, buổi còn thiếu, hạn/công việc, nhật ký, checklist và phản hồi | HTTP 8 tab người học; thử trực tiếp trên browser | UAT về thứ tự ưu tiên thông tin và câu chữ |
| S19 | P1 | Dashboard đợt, phạm vi mentor/quản lý, ngày/giai đoạn, hàng đợi và drilldown cho người đủ quyền | HTTP manager aggregate không lộ danh sách; CSV cùng bộ lọc giai đoạn | Mentor được phân theo đợt; nếu cần chia sâu tới từng người trong cùng đợt sẽ cần mở rộng scope |
| S20 | P1 | Timeline 30 kỳ; snapshot theo thời điểm dữ liệu đã được ghi nhận, giữ bản duyệt cũ | API chọn trạng thái approved quá khứ thay vì lần reopen về sau | Tên tài khoản dùng tên hiện tại; phân hệ không tái dựng lịch sử tên hay toàn bộ gradebook Moodle trước khi có audit |
| S21 | P1 | Be Vietnam Pro local, SSI light UI, phân cấp, tab, trạng thái, breadcrumb, đăng xuất; bảng cuộn trong vùng riêng | Browser thực ở CSS 360/390/768/1366; kiểm tra ảnh và thao tác tab/biểu mẫu | Ảnh chụp thực tế lưu trong `docs/screenshots`; vẫn cần UAT thiết bị thật và nghiệm thu thẩm mỹ |
| S22 | P1 | Moodle popup, lịch hạn tuần, nhắc việc; ledger unique và lock chống lặp; calendar + ledger cùng transaction | Test chạy reminder/calendar hai lần không thêm sự kiện trùng trên dữ liệu giả | Email ngoài hệ thống/SMTP chưa cấu hình; chưa có thư mời email |
| S23 | P1 | CSV thành viên preview, kiểu ngày/ID, trùng, khóa tham chiếu và commit all-or-nothing; export ACL/no-store/formula protection | API import ổn định ID và reject duplicate; HTTP export và filter | Import hiện nhận CSV thành viên, không nhập toàn workbook nhật ký/KPI/hồ sơ thật |
| S24 | P0 | Gate backend, CSRF, escaped output, unique DB, lock, audit, privacy export/delete; tệp học tập theo Moodle ACL | HTTP CSRF/XSS/cross-role; privacy metadata/discovery/purge chỉ context giả được chọn | Chưa phải kiểm định bảo mật độc lập; cần chính sách lưu trữ và bảo mật khi vận hành thật |
| S25 | P1 | Tách policy/service/presentation/forms/views, schema upgrade, project Compose cố định, script sync/lint/test, tài liệu cài đặt | Lint PHP, native runtime, kiểm thử sau recreate web; cấu hình bí mật ngoài Git | Fresh install nền Moodle còn theo hướng dẫn; khôi phục chính xác qua full backup, không có installer tải nền tự động |
| S26 | P0 | Full backup gồm DB/runtime code/moodledata, checksum; đã restore instance riêng, đăng nhập và mở dashboard qua Apache HTTP; 100 tài khoản giả, tải 5/10/20 phiên | Backup `20261209-232528`; restore pass `23:42` ngày 09/12, 36 file hashes đúng; xem `VERIFICATION-2026-12-09.json` | Restore dùng DB RAM riêng do ổ C ít chỗ; độ bền bản chính qua recreate đã kiểm tra bằng persistent volumes. Vẫn cần UAT và chốt nghiệp vụ trước bàn giao máy chủ |

## 2. Những phần không tự đánh dấu hoàn tất

Google OAuth và SMTP cần thông tin do người quản lý dịch vụ cấp. Học liệu thật, lịch, định mức và quy tắc chưa chốt cần chủ nhiệm duyệt. Việc nhập người thật cần yêu cầu rõ; workbook chỉ được đọc tham chiếu. Nghiệm thu người học/mentor/quản trị và quyết định chuyển máy chủ thuộc giai đoạn sau.

Các kiểm thử là bằng chứng cho trường hợp đã chạy, không phải cam kết không còn lỗi. Không có mua dịch vụ, thay DNS, triển khai Internet hoặc push GitHub trong đợt này.
