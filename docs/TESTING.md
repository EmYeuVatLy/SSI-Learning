# Kiểm thử và phục hồi SSI Training

## Cập nhật 11/12/2026

**501 kiểm tra chức năng đạt**, gồm 38 backend và 74 HTTP mới cộng 389 trường hợp nền. Xem [thay đổi/phạm vi](FEEDBACK2-2026-12-11.md) và [bằng chứng](VERIFICATION-2026-12-11-FEEDBACK2.json). Số liệu ngày cũ phía dưới được giữ làm lịch sử, không cộng lặp.

```powershell
.\Run-SSIFeedback2Tests.ps1
# Giữ fixtures chỉ khi cần xem UI:
.\Run-SSIFeedback2Tests.ps1 -KeepFixtures
# Docker đã chuyển sang D; chọn đúng ổ dữ liệu:
.\Restore-SSILearningTest.ps1 -BackupDirectory '.\backups\<timestamp>' -DockerDataDrive 'D:\'
```

Runner dùng tài khoản `ssiqa-intern-*`, intake mã `SSI-QA-*` và khóa DỮ LIỆU GIẢ. Chạy tuần tự các runner ghi DB. Manifest có mật khẩu thử nằm trong `.review`, không commit. Restore kiểm tra thêm bảng lưu công và liên kết đợt–khóa. Không đo lại tải trong vòng này.

Kết quả mới nhất ngày 10/12/2026: **389 kiểm tra đạt** (14 LMS, 34 backend công, 43 backend xác nhận công, 101 HTTP, 67 nghiệp vụ thực tập, 16 assessment biên, 114 HTTP thực tập). Có thêm kiểm tra bốn lượt thông báo vào/ra tới hai admin và thao tác CUA bằng dữ liệu giả. Full backup `20261210-110040` phục hồi thành công trong project cách ly, đối chiếu 40 file hashes trước/sau restart và đăng nhập HTTP; tài nguyên thử đã dọn. Xem [bằng chứng](VERIFICATION-2026-12-10-CLOCK.json). Không đo tải lại trong vòng này.

## 1. Cách chạy kiểm tra

Chạy từ thư mục repo bằng PowerShell, Docker Desktop đang mở và đã cài nền Moodle. Python cần `requests`, `beautifulsoup4`; đọc workbook tham chiếu cần `openpyxl`. Cấu hình tài khoản local nằm trong `.env`, không in ra log.

```powershell
.\Start-SSILearning.ps1
.\Run-SSITests.ps1
.\Run-SSIInternshipTests.ps1
```

Runner internship đồng bộ plugin vào Linux code volume trước khi chạy, chạy schema upgrade, kiểm tra service, các biên assessment Moodle, chuẩn bị 100 learner giả và 3 vai trò hỗ trợ, chạy HTTP và tải. Mặc định dọn fixtures trong `finally`. `-SkipLoad` bỏ phần đo tải; `-KeepFixtures` giữ fixtures để quan sát UI. Hai mã `SSI-QA-PILOT-A/B` và username `ssiqa-intern-* @example.invalid` dành riêng cho kiểm thử; không sử dụng làm hồ sơ thật. Kiểm tra legacy trên `ssidemoemployee` nay rollback database sau khi xác nhận, tránh tiếp tục tiêu tốn lượt quiz hoặc thay điểm của tài khoản demo khi chạy lặp.

Manifest fixtures được lưu riêng trong Moodle temp và `.review`, không đưa lên Git. Cleanup kiểm tra mã QA và email giả trước khi xóa; có nhánh phục hồi khi container bị tạo lại và mất `/tmp`. Các test service tự dọn chỉ dữ liệu có marker. Bài tập/quiz biên sử dụng khóa tạm riêng và xóa sau kiểm tra; không sửa bài thật hoặc khóa do người dùng tạo.

## 2. Bằng chứng

| Nhóm | Công cụ | Nội dung chính |
|---|---|---|
| Nền Moodle | `acceptance.php` | Nộp tệp/text, chấm, gradebook, quiz và Attendance mẫu |
| Chấm công | `feedback_acceptance.php`, `verify_feedback.py` | Biên giờ/ngày, ca chưa đóng, snapshot, thông báo, CSRF, 2 phiên bấm cùng lúc, demo admin, native upload/edit và CSV |
| Xác nhận công | `tests/clock_review_acceptance.php`, `verify_feedback.py` | Giờ thực tế tách bản khai, không tự duyệt, CSRF, revision/hash, lịch sử, vô hiệu sau điều chỉnh, CSV, popup tới mọi admin, chống trùng/retry và privacy |
| Nghiệp vụ thực tập | `tests/internship_acceptance.php` | Quyền, policy/KPI, revision, chuyển trạng thái, học bù, công việc, baseline, điều chỉnh công và privacy |
| Assessment biên | `tests/lms_boundaries.php` | Draft/cutoff/final submission/reopen giữ tệp; autosave/reload/autosubmit hết giờ, grade và giới hạn attempt |
| Browser/HTTP | `tests/verify_internship.py` | 8 tab, quyền chéo, CSRF/XSS, readonly, policy form, baseline khoảng, makeup, concurrent journal, scoped CSV và tải |
| Lịch | `tests/reminder_acceptance.php` | Chạy hai lần trên toàn bộ tập giả, không thêm sự kiện trùng; từ chối chạy nếu có learner thật đang hoạt động |
| UI | CUA browser | Kiểm tra trực tiếp responsive, điều hướng và forms; số đo scrollWidth không vượt innerWidth ở các độ rộng đã kiểm tra |

JSON kết quả và thông tin fixtures nằm trong `.review` (private, ignored). Báo cáo kết quả công khai chỉ chứa số đo/tên kiểm tra đã làm sạch. Không cộng lỗi của một vòng thử vào kết quả pass của vòng khác; sau sửa cần chạy lại đúng phần ảnh hưởng.

## 3. Đo tải

Mục tiêu mẫu: 100 tài khoản giả, đo 5/10/20 phiên **khác tài khoản** để khóa session của Moodle không che mất concurrency. Mỗi thread giữ một client riêng, đồng bộ thời điểm bắt đầu và gửi ba GET tuần tự (15/30/60 requests); ghi median/p95/max/error và cấu hình máy. `tests/measure_load.py` dùng chung cho runner và phép đo riêng, thời gian đăng nhập không tính trong latency. Không coi đây là 100 người đồng thời, soak test nhiều giờ, kiểm thử streaming video hoặc tải hàng trăm tệp lớn. Nên đo khi không có restore hay tác vụ nền nặng; kết quả chỉ áp dụng cho máy thử và phiên bản đã ghi.

## 4. Sao lưu và phục hồi riêng

```powershell
.\Backup-SSILearning.ps1 -IncludeCore
.\Restore-SSILearningTest.ps1 -BackupDirectory '.\backups\<timestamp>'
```

Full backup có DB dump, runtime Moodle + plugin/vendor, moodledata, plugin SSI riêng, cấu hình mẫu, scripts và checksum. Instance `config.php` có bí mật được loại khỏi code archive; chủ sở hữu phải giữ `.env` riêng. Backup bật maintenance và dừng cron tạm, rồi khôi phục trạng thái vận hành trong `finally`.

Restore dùng project/volumes riêng, network internal, URL cấu hình localhost:8001, cookie khác và email bị vô hiệu hóa. Không chạy cron trên bản phục hồi. HTTP được kiểm tra thật qua Apache **bên trong** mạng riêng bằng `verify_restore_internal.php`; cURL chỉ nối 127.0.0.1:80, giữ Host/cookie của URL cấu hình. Docker Desktop không bảo đảm host truy cập được port publish của network internal; đây không phải URL để người dùng mở xem. Kiểm tra schema, file content hashes, HTTP sign-in và dashboard; sau đó chỉ dọn tài nguyên có project label của phép thử.

Máy thử có ổ C gần đầy trong lần phục hồi đầu. Phép thử đó không được đánh dấu pass dù CLI đã kiểm tra được schema và 29 tệp. Script có kiểm tra dung lượng trước khi tạo tài nguyên. Có hai chế độ để đặt phần lớn dữ liệu thử trong `.review` trên ổ dự án D:

```powershell
# Code và moodledata trên ổ dự án; DB vẫn là volume Docker riêng.
.\Restore-SSILearningTest.ps1 -BackupDirectory '.\backups\<timestamp>' -UseWorkspaceStorage

# Chỉ cho phép thử nhỏ: DB restore tạm trong RAM tối đa 512 MiB, bị bỏ khi container dừng.
.\Restore-SSILearningTest.ps1 -BackupDirectory '.\backups\<timestamp>' -UseWorkspaceStorage -UseMemoryDatabase
```

Chế độ RAM dùng để kiểm chứng khôi phục toàn bộ dữ liệu và ứng dụng mà không tăng đĩa Docker trên C; không chứng minh độ bền lưu trữ của DB phục hồi qua restart, không dùng để vận hành. Bản pilot chính luôn giữ PostgreSQL trong persistent volume. Dung lượng tối thiểu: mặc định 10 GiB trống trên ổ dữ liệu Docker; workspace mode 2 GiB; workspace + RAM DB 1 GiB và ổ dự án 10 GiB. Archive được giải nén bằng Python hỗ trợ Unicode và `filter=data`, tránh lỗi đường dẫn tiếng Việt và ghi hàng chục nghìn tệp qua VM. PHP limits được mount trước khi Apache khởi động. Cleanup filesystem xác minh đường dẫn nằm trong `.review/<project>/code|data` trước khi xóa. `-KeepOnFailure` chỉ giữ instance lỗi để chẩn đoán; phải dọn đúng project của phép thử sau khi xử lý.

Docker images được khóa bằng digest trong Compose và `runtime.lock.json`; đây là PHP 8.3.37 / PostgreSQL 17.12 đã kiểm tra trên máy. Thư viện Python kiểm thử được ghi trong `requirements-test.txt`. Khi thay image hoặc nền Moodle cần cập nhật lock và chạy lại kiểm tra phù hợp.

## 5. Điều kiện kết thúc pilot

Kết quả ngày 09/12/2026: 275 assertions chức năng đã qua (107 nền/công/HTTP cũ + 67 nghiệp vụ thực tập + 16 assessment biên + 85 HTTP thực tập). Có thêm kiểm tra calendar chạy hai lần không trùng, kiểm tra trình duyệt responsive và phép đo tải riêng. Full backup `20261209-232528` đã phục hồi thành công qua HTTP trong project riêng; 36 file hashes khớp. Bản chính còn dữ liệu sau khi tạo lại cả ba service với image digest cố định.

| Phiên độc lập | Requests | Median (giây) | p95 (giây) | Lỗi HTTP |
|---|---:|---:|---:|---:|
| 5 | 15 | 0,104 | 2,192 | 0 |
| 10 | 30 | 0,105 | 2,199 | 0 |
| 20 | 60 | 0,138 | 2,374 | 0 |

Đây là lượt đo cuối sau khi đã dừng công việc phục hồi nặng; các lượt trước có độ trễ cao hơn. Máy Intel i5-12450HX, 23,7 GiB RAM, Docker được cấp 12 CPU và 11,54 GiB RAM. Xem JSON kết quả có cấu hình/phạm vi tại `VERIFICATION-2026-12-09.json`. Sau đo tải, giữ 3 learner giả và 3 vai trò hỗ trợ để xem UI; không giữ 100 account đang hoạt động.

Không còn lỗi chặn sử dụng/sai quyền/sai dữ liệu trong luồng đã thống nhất; chốt quy tắc PENDING; các vai trò dùng thử; khớp dashboard/chi tiết/CSV; dữ liệu tồn tại qua recreate/restart; full restore có kết quả pass; tải được đo và thống nhất mức chấp nhận. Chỉ sau đó mới quyết định phương án máy chủ.

## Ảnh giao diện bàn giao ngày 10/12/2026

Ảnh chụp browser thực, chỉ hiển thị hồ sơ giả: [quản trị đợt](screenshots/admin-pilot.jpg), [hồ sơ desktop](screenshots/profile-desktop.jpg), [hồ sơ mobile](screenshots/profile-mobile.jpg). Ảnh hồ sơ được chụp bằng quyền quản trị để minh họa bố cục; hành trình và quyền riêng của người học đã kiểm tra bằng HTTP và browser ở vòng trước. Đây là ảnh chụp thủ công, không phải bộ visual regression tự động.

Sau khi sửa nhãn thẻ khóa học để dùng tiêu chí completion của Moodle, đã chạy lại đủ 107 kiểm tra hồi quy nền, công và HTTP; tất cả đạt.

## Kho Docker đã chuyển sang D ngày 10/12/2026

Đã kiểm tra phục hồi mới bằng persistent volumes, bao gồm restart DB/web và 38 file hashes. Không còn giới hạn chỉ xác minh DB RAM của lượt trước. Khi chạy restore, dùng `-DockerDataDrive "D:\"`. Chi tiết vị trí, kiểm tra và giới hạn: [DOCKER-STORAGE.md](DOCKER-STORAGE.md), bằng chứng [VERIFICATION-2026-12-10-STORAGE.json](VERIFICATION-2026-12-10-STORAGE.json).

## Sửa thao tác admin ngày 10/12/2026

Bộ kiểm tra mở rộng đạt 318 assertions. Luồng HTTP theo action/hidden fields thật; kiểm tra thêm DOM và bấm Lưu trên browser. Xem [ADMIN-FIXES-2026-12-10.md](ADMIN-FIXES-2026-12-10.md).
