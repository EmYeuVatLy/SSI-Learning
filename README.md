# SSI Learning — SSI Training

## SSI Projects (2) — 11/12/2026

Bản 2.2.0-pilot tích hợp đợt thực tập vào khóa Moodle, ghi danh nhiều người từ tìm kiếm/CSV, điểm thành phần và KPI đã duyệt, dashboard có biểu đồ bấm lọc, lịch mở đúng hoạt động và hỗ trợ học tập. Admin có bổ sung/sửa giờ, xóa để chấm lại, khôi phục và kết luận đúng giờ/đi trễ có lịch sử. Font Be Vietnam Pro và phần đầu trang thực tập đã được làm gọn cho điện thoại.

**501 kiểm tra chức năng đạt.** Xem [thay đổi và cách dùng](docs/FEEDBACK2-2026-12-11.md), [bằng chứng](docs/VERIFICATION-2026-12-11-FEEDBACK2.json) và [kiểm thử](docs/TESTING.md). Admin: `http://localhost:8000/local/ssi/?view=manage`; người học: `http://localhost:8000/local/ssi/`. Vẫn chạy thử cục bộ, Google OAuth/SMTP chưa cấu hình.

Local có đợt cũ cần chạy migration theo tài liệu trên sau `Start-SSILearning.ps1`. Sao lưu dữ liệu trước nâng cấp; checkout tag mã cũ không tự hạ schema database.

## Xác nhận chấm công — 10/12/2026

Đã thêm xác nhận riêng giờ vào/ra của site admin, ghi giờ thực tế có căn cứ, lịch sử xử lý và thông báo trong tài khoản admin khi bắt đầu/kết thúc ca. Giờ tự bấm được giữ riêng; chỉ công có đủ hai xác nhận hợp lệ mới có thời lượng đã xác nhận. Xem [hướng dẫn xác nhận](docs/CLOCK-VERIFICATION.md) và [kiểm thử](docs/TESTING.md). Bản này tiếp tục chạy thử trên localhost.

**Kiểm chứng bản mới:** 389 kiểm tra đạt; bốn thông báo vào/ra tới hai admin được xác minh, gồm tài khoản tắt popup. Đã thử lưu trên trình duyệt và phục hồi full backup qua HTTP trong môi trường riêng, 40 file hashes khớp trước/sau restart. [Bằng chứng đã làm sạch](docs/VERIFICATION-2026-12-10-CLOCK.json).

## Phân hệ thực tập và học việc — 09/12/2026

Đã bổ sung frontend, backend và schema cho đợt thực tập, phân công mentor/quản lý, chương trình có phiên bản, lộ trình, nhật ký tuần, KPI, checklist, học bù, kèm cặp, hiện trạng có nguồn, lịch sử theo ngày và đề nghị điều chỉnh công. Mở **Thực tập & học việc** trên menu hoặc `http://localhost:8000/local/ssi/portal.php`.

| Tài liệu / công cụ | Nội dung |
|---|---|
| [Hướng dẫn sử dụng](docs/INTERNSHIP-USER-GUIDE.md) | Luồng người học, mentor, quản trị và các quy tắc đang chờ chốt |
| [Theo dõi S01–S26](docs/ACCEPTANCE.md) | Phạm vi đã làm, bằng chứng và điều kiện nghiệm thu còn lại |
| [Ánh xạ 14 sheet](docs/REFERENCE-MAP.md) | Những nội dung kế thừa và điều chỉnh so với workbook |
| [Kiểm thử & phục hồi](docs/TESTING.md) | Tái lập kiểm tra, dữ liệu giả, tải và môi trường phục hồi riêng |
| [Kết quả kiểm chứng](docs/VERIFICATION-2026-12-09.json) | 275 assertions chức năng, đo tải và bằng chứng full restore |
| `Run-SSIInternshipTests.ps1` | Kiểm tra nghiệp vụ, Moodle assessment, HTTP và tải bằng tài khoản giả |
| `Restore-SSILearningTest.ps1` | Kiểm chứng full backup bằng instance riêng, không ghi đè site đang dùng |

Đây vẫn là bản thử nghiệm cục bộ. Chương trình/định mức là cấu hình tham chiếu cần chủ nhiệm xác nhận; Google OAuth và SMTP chưa cấu hình. Các phần “đã kiểm tra” ngày 08/12 bên dưới là lịch sử kiểm thử của bản cũ, không thay cho tracker hiện tại.

Mã nguồn giao diện SSI, plugin Moodle `local_ssi`, cấu hình Docker và các script vận hành/kiểm thử. Repo này không chứa database, bài nộp, lịch sử chấm công, mật khẩu hay mã nguồn thư viện Moodle được tải về trên máy phát triển.

```powershell
git clone https://github.com/EmYeuVatLy/SSI-Learning.git
cd SSI-Learning
Copy-Item .env.example .env
```

Điền mật khẩu riêng vào `.env`, rồi thực hiện mục **Hướng dẫn cài nền tảng ban đầu** ở cuối tài liệu. `Start-SSILearning.ps1` dùng để mở lại một bản đã cài; nó không tự cài mới Moodle. Cần tải nền tảng Moodle, theme Academi và plugin Attendance theo hướng dẫn trước khi chạy lần đầu.

| Thành phần | Vị trí |
| --- | --- |
| Frontend SSI Training và backend PHP | `local_ssi/` |
| Chấm công, lịch ca, dashboard và báo cáo | `local_ssi/index.php`, `schedule.php`, `course.php`, `workforce.php` |
| Schema và nâng cấp database | `local_ssi/db/` |
| Docker / cấu hình mẫu | `compose.yaml`, `config.example.php`, `.env.example` |
| Kiểm thử | `Run-SSITests.ps1`, `acceptance.php`, `feedback_acceptance.php`, `verify_feedback.py` |
| Phương án triển khai | `docs/DEPLOYMENT.md` |
| Nguồn và giấy phép các thành phần | `THIRD_PARTY_NOTICES.md` |


## Cập nhật theo feedback SSI Projects.docx — 08/12/2026

Đã triển khai 7 nhóm feedback trên cả giao diện nhân viên và admin, với backend PHP/Moodle và PostgreSQL thật. Tài liệu góp ý gốc chỉ được đọc để đối chiếu; không bị chỉnh sửa.

| Feedback | Bản đã triển khai |
| --- | --- |
| Nhận diện | SSI Training, logo SSI lớn hơn, bỏ dòng Học tập & Phát triển; đồng bộ màn đăng nhập, menu và footer. |
| Chấm công | Một lần vào ca mỗi ngày theo giờ Việt Nam; khóa bấm lặp bằng khóa theo người dùng và unique index trong database; chỉ kết thúc ca một lần. Admin đặt giờ vào, giờ tan và ngưỡng trễ. |
| Thông báo | Khi vào ca, các site admin khác nhận thông báo nội bộ Moodle kèm thời gian và tình trạng trễ, dẫn đến bảng công. Không gửi email. |
| Bài kiểm tra | Be Vietnam Pro đồng nhất cho câu hỏi và đáp án, 16px desktop/15px màn hình nhỏ, giãn dòng 1.85; các lựa chọn có vùng đọc riêng rõ ràng. |
| Dashboard đợt | Mỗi khóa có dashboard, thời gian đợt, lọc nhóm, biểu đồ tiến độ, điểm tổng kết và số lượt điểm danh Attendance thực tế theo từng học viên. Có mục Dashboard đợt đào tạo trong menu khóa học. |
| Tên và ảnh khóa | Admin sửa bằng chức năng Course settings của Moodle, upload ảnh bìa; thẻ của nhân viên đọc tên và file ảnh đã lưu. Không có ảnh thì dùng minh họa SSI dự phòng. |
| Form và điều hướng | Form giữ đầy đủ chức năng Moodle với khoảng cách gọn hơn. Header về một hàng; icon chuông/tin nhắn dùng SVG rõ nét, có số thông báo chưa đọc. Dashboard đợt không bị mục lục bài học che trên điện thoại. |

Cập nhật tương tác chấm công: sau khi kết thúc ca, nút vẫn hiện ở trạng thái khóa kèm giờ kết thúc và lý do. Admin có hai nút trực tiếp trên trang: Đặt giờ ca & ngưỡng trễ và Thử chấm công (`/local/ssi/clockdemo.php`). Chế độ thử chỉ lưu trong phiên admin, cho phép bắt đầu/kết thúc/đặt lại nhiều lần, không ghi bảng công hoặc gửi thông báo. Dữ liệu ngày thật và quy tắc một lần/ngày vẫn giữ nguyên. HTTP regression đã bổ sung trường hợp phân quyền, CSRF và đối chiếu CSV trước/sau ca thử.

Đường dẫn sử dụng:

- Nhân viên: `http://localhost:8000/local/ssi/`
- Admin: `http://localhost:8000/local/ssi/?view=manage`
- Lịch ca: `http://localhost:8000/local/ssi/schedule.php` (site admin).
- Bảng công và CSV theo khoảng ngày: `http://localhost:8000/local/ssi/workforce.php` (quyền báo cáo).
- Dashboard một khóa: `http://localhost:8000/local/ssi/course.php?id=<courseid>` (admin/người có quyền xem toàn bộ điểm và thành viên; nhóm tách biệt yêu cầu quyền xem tất cả nhóm).

Mặc định ca 08:00–17:00, bắt đầu tính trễ sau 08:05. Ví dụ vào 08:06:30 được ghi trễ 2 phút; vào 07:45 được ghi sớm 15 phút. Mỗi ngày lưu bản chụp lịch ca để việc thay lịch không đổi lịch sử. Nếu chưa đóng ca cũ, phải kết thúc ca đó trước khi vào ca mới. Chỉ hỗ trợ lịch ca trong cùng ngày. Thay cấu hình ca có ghi vào configuration log Moodle.

Bảng mới `local_ssi_daily` lưu bản ghi theo ngày. 10 bản ghi cũ trong `local_ssi_clock` được giữ nguyên và tổng hợp thành 3 dòng ngày để tra cứu; thời lượng cũ cộng các phiên thực tế, không cộng khoảng nghỉ giữa các lần bấm. Không áp giờ ca hoặc kết luận đi trễ cho dữ liệu trước nâng cấp. Không tự quy đổi dữ liệu này thành công được duyệt hay lương; admin vẫn phải đối soát việc có mặt thực tế.

**Kiểm thử cuối:** 14 kiểm tra tích hợp học tập + 34 kiểm tra backend feedback + 47 kiểm tra HTTP = **95 kiểm tra đạt**. Đã sửa và chạy lại qua nhiều vòng. Bao gồm nộp file/văn bản, chấm điểm, quiz tự chấm, Attendance, CSRF, quyền nhân viên/admin, ngày mới, ca chưa đóng, ngưỡng trễ, ảnh/tên khóa, cấu hình ca và CSV. Hai phiên đăng nhập độc lập gửi yêu cầu vào ca đồng thời chỉ tạo một dòng. Đã xem trực tiếp giao diện nhân viên và tài khoản admin cá nhân của chủ dự án; font câu hỏi/đáp án và icon được đối chiếu trên trình duyệt. Đã xem bố cục màn hình nhỏ; chưa kiểm thử tải 100 người đồng thời.

Chạy lại: `./Run-SSITests.ps1` trong PowerShell tại thư mục này. Cần Docker đang chạy, Python với `requests` và `beautifulsoup4`. Backend học tập ghi dữ liệu vào tài khoản giả `ssidemoemployee`; kiểm tra feedback dùng transaction và rollback. Kiểm tra HTTP tạo tài khoản `example.invalid` cùng khóa QA riêng, rồi tự dọn chúng và thông báo thử trong `finally`. Không chạy suite này trên production. Riêng HTTP: `python verify_http.py`. Kết quả HTTP lưu tại `feedback-verification.json` (gitignored).

Mã plugin: `local_ssi/`; schema nâng cấp: `local_ssi/db/upgrade.php`; lịch ca: `schedule.php`; dashboard đợt: `course.php`; báo cáo: `workforce.php` và `report.php`. `Start-SSILearning.ps1` đồng bộ vào volume Linux và chạy Moodle upgrade. Nguyên mẫu HTML tĩnh trước đây không nằm trong repo này; bản đang phát triển dùng backend Moodle thật.

## Nền tảng frontend và backend

Toàn bộ skin SSI dùng **Be Vietnam Pro**, gồm các trọng lượng 400/500/600/700 được phục vụ cục bộ từ `local_ssi/assets/fonts/`; giấy phép SIL OFL và thông tin tác giả được giữ trong `OFL.txt` từ Google Fonts. Không cần gọi dịch vụ font bên ngoài lúc mở trang. `clarity.css` tăng độ tương phản/cỡ chữ, tách rõ tiêu đề–nội dung–nút, giảm nhãn và mô tả lặp, bỏ hiệu ứng làm mờ khi vào trang. Đã kiểm tra font thực tế bằng CDP Platform Fonts trên dashboard và trang khóa học (BeVietnamPro-SemiBold/Bold); responsive ở innerWidth 390px có scrollWidth 377px, một cột, không ảnh lỗi. Nguồn font: https://github.com/google/fonts/tree/main/ofl/bevietnampro .

Giao diện đã được thiết kế lại: thanh điều hướng bên trái trên desktop, điều hướng cuộn ngang trên điện thoại, banner SSI, chỉ số tiến độ thật, thẻ khóa học có minh họa SVG riêng, danh sách bài tập/kiểm tra và liên kết thông báo. Hover và chuyển trạng thái dùng CSS ngắn, có `prefers-reduced-motion`. `local_ssi/moodle.css` đồng bộ kiểu chữ, nút, ô nhập, màn đăng nhập và các trang hoạt động Moodle; `apply_design.php` áp skin này vào Academi. Script `Start-SSILearning.ps1` tự đồng bộ và áp thiết kế. Đã xem lại dashboard, thẻ khóa, khóa học và đăng nhập; đăng nhập tài khoản người dùng thành công. Bộ HTTP mới theo feedback đã qua 47 bước. Bố cục nhỏ được kiểm tra ở chiều rộng CSS khoảng 355px, không tràn ngang toàn trang và không có ảnh lỗi.

Mở **http://localhost:8000/local/ssi/**. Trang này dùng phiên đăng nhập, khóa học, phân quyền và database Moodle thật. Không dùng `localStorage` để lưu bài nộp hay điểm. Plugin SSI ở `local_ssi/`, chạy cùng Moodle/Academi/Attendance trong Docker với PostgreSQL 17.

Khởi động lại bản đã cài: chạy `./Start-SSILearning.ps1` trong PowerShell tại thư mục này. Script khởi động Docker nếu cần, chạy container, đồng bộ mã plugin và cập nhật plugin. Chỉ dùng `-InitializeSampleCourses` khi muốn khởi tạo/bổ sung dữ liệu mẫu; script không xóa các khóa đang có. Cài mới Moodle và volume mã nguồn trên máy khác theo các bước bên dưới trước khi dùng script khởi động.

- Nhân viên: dashboard SSI, tìm khóa đã được giao, tiến độ, tài liệu, diễn đàn hỏi đáp, nộp bài (3 tệp, tối đa 10 MB/tệp) và văn bản, quiz 3 câu/10 phút/3 lần, xem điểm, lịch và điểm danh.
- Admin/HR theo quyền Moodle: tạo/import/khóa tài khoản, cohort theo phòng ban, gán khóa, tạo/sửa hoạt động, chấm bài, sổ điểm và báo cáo. Khu tổng hợp quản trị: `/local/ssi/?view=manage`.
- Chấm công: `/local/ssi/?view=clock`, giờ do máy chủ ghi; chặn mở hai ca cùng lúc bằng khóa theo user. Giờ vào/ra cần site admin đối chiếu riêng; báo cáo CSV theo khoảng ngày cấp cho capability `local/ssi:viewreports` (admin/manager mặc định). Chưa tích hợp tính lương hoặc HRIS.
- Chạy cron mỗi phút trong service `cron`; service này và web/database tự khởi động lại khi Docker chạy. Tệp và dữ liệu nằm trong volume bền vững.
- `local_ssi/classes/privacy/provider.php` hỗ trợ các luồng xuất/xóa dữ liệu cá nhân qua công cụ Privacy của Moodle.

Repo không chứa tài khoản nhân viên hay dữ liệu đang sử dụng. Sau khi cài mới, admin tạo tài khoản và ghi danh người học qua giao diện Moodle. Mật khẩu quản trị và tài khoản giả kiểm thử được cấu hình riêng trong `.env`, không đưa vào Git. Biến tùy chọn `SSI_SAMPLE_LEARNER_EMAIL` cho phép gán một tài khoản đã tồn tại vào các khóa mẫu.

## Kiểm tra và sao lưu

`acceptance.php` kiểm tra 14 luồng học tập; `feedback_acceptance.php` kiểm tra 34 trường hợp backend chấm công/báo cáo; `verify_feedback.py` kiểm tra 47 bước HTTP với fixture riêng. Dùng `Run-SSITests.ps1` để chạy đủ ba bộ và dọn dữ liệu QA tự động. `verify_http.py` là lối vào chạy riêng bộ HTTP, tự tạo và dọn fixture.

Chạy `./Backup-SSILearning.ps1` để tạo database dump, archive moodledata, mã plugin SSI và các script vận hành trong `backups/<thời-điểm>/`, kiểm tra archive và tạo SHA-256. Script tạm dừng cron/bật bảo trì, rồi phục hồi trạng thái vận hành trong `finally`. Bản trước nâng cấp: `backups/20261208-131356/`. Bản sau nâng cấp gồm cả mã plugin: `backups/20261208-150807/`; database dump đã được phục hồi thử sang database cách ly và đọc lại được 4 bản ghi course (gồm trang chủ), 1 bài nộp và 3 bản ghi chấm công. Chưa thử phục hồi toàn bộ ứng dụng lên máy chủ khác. Giữ backup ở nơi riêng có kiểm soát truy cập; backup chứa dữ liệu và hash mật khẩu.

## Giới hạn trước khi mở cho chi nhánh

Đây là bản chạy hoàn chỉnh các luồng đã kiểm tra trên localhost; chưa triển khai Internet. Google OAuth cần domain HTTPS và OAuth client của SSI; SMTP cần tài khoản gửi mail. Video/tài liệu/quy định SSI thật cần được nhập và duyệt; các khóa hiện tại là mẫu. Mật khẩu đơn giản từng được yêu cầu cho tài khoản người dùng chỉ dành cho localhost. Cần thay bằng chính sách phù hợp trước khi mở mạng. Chưa kiểm thử tải 100 người cùng làm bài, chưa tích hợp HRIS, chưa thực hiện kiểm thử xâm nhập. Image MoodleHQ hiện dùng phục vụ phát triển/kiểm thử; cần môi trường production được vận hành riêng theo `docs/DEPLOYMENT.md`.

## Hướng dẫn cài nền tảng ban đầu

Đây là cấu hình **chỉ để thử trên `localhost`**, không dành cho nhân viên SSI hoặc Internet. Nó dùng bản Moodle 5.3 chính thức trong `../moodle-source`, PostgreSQL 17 và image PHP/Apache của MoodleHQ. Theme Academi đặt tại `../moodle-source/public/theme/academi`; plugin Attendance đặt tại `../moodle-source/public/mod/attendance`. Docker chạy mã nguồn từ volume Linux `ssi_moodle_code` để tránh nghẽn I/O khi đọc hàng chục nghìn tệp qua Windows.

1. Tải bản Moodle 5.3 mới nhất từ `https://download.moodle.org/releases/latest/` và giải nén vào `../moodle-source`.
2. Tải nhánh `MOODLE_503_STABLE` của `https://github.com/lmsace/academi` và `https://github.com/danmarsden/moodle-mod_attendance` vào đúng thư mục plugin. Kiểm tra release trước khi dùng.
3. Tạo `../moodle-source/config.php` từ `config.example.php`. Tạo `.env` trong thư mục này với `MOODLE_DB_PASSWORD=<mật-khẩu-ngẫu-nhiên>`, `MOODLE_ADMIN_PASSWORD=<mật-khẩu-ngẫu-nhiên-khác>` và `MOODLE_DEMO_PASSWORD=<mật-khẩu-ngẫu-nhiên-thứ-ba>`; không commit file này.
4. Tải Composer PHAR từ `https://getcomposer.org/composer-stable.phar` vào thư mục này và kiểm tra SHA-256 với checksum chính thức. Cài thư viện PHP vào `../moodle-source` bằng Composer. Tạo volume `docker volume create ssi_moodle_code`, rồi sao chép toàn bộ `../moodle-source` sang volume bằng container phụ (dùng `cp -a /from/. /to/` với bind mount nguồn và volume đích); sau đó `docker compose up -d`. Khi sửa mã nguồn ở Windows, phải đồng bộ lại volume. Nếu máy có proxy/phần mềm bảo vệ quét HTTPS, xuất chứng chỉ gốc tin cậy thành `local-ca.crt` ở định dạng PEM và thêm `-f compose.local-ca.yaml` vào lệnh Compose; chạy `update-ca-certificates` trong container trước Composer. Kiểm tra log và yêu cầu môi trường của Moodle.
5. Cài cơ sở dữ liệu bằng CLI trong container dưới người dùng `www-data`, dùng mật khẩu admin thử nghiệm trong `.env`. Cài gói tiếng Việt chính thức từ `https://download.moodle.org/langpack/5.3/` vào `/var/www/moodledata/lang/vi`. Sau khi cài xong, chạy `docker compose exec -u www-data -T web php /opt/ssi-bootstrap.php` để bật Academi, tiếng Việt, màu SSI, logo và banner.
6. Chạy `docker compose exec -u www-data -T web php /opt/ssi-seed-courses.php` và `docker compose exec -u www-data -T web php /opt/ssi-seed-activities.php` để tạo dữ liệu mẫu. Khi chạy script khóa học với biến môi trường `MOODLE_DEMO_PASSWORD` lấy từ `.env`, mật khẩu tài khoản thử sẽ được đặt đúng giá trị đó. Các script chạy lặp lại được. Truy cập `http://localhost:8000`; đăng nhập cục bộ bằng `admin` hoặc `ssidemoemployee` và mật khẩu tương ứng trong `.env`. Google OAuth chưa cấu hình vì cần domain HTTPS và Google Cloud client do SSI quản lý.

Để mở lại sau khi khởi động máy, bật Docker Desktop rồi chạy `docker compose -f compose.yaml -f compose.local-ca.yaml up -d` trong thư mục này. Chứng chỉ cục bộ `local-ca.crt` chỉ cần trên máy có proxy/antivirus thay chứng chỉ HTTPS; nếu không có, dùng `docker compose up -d`. Dữ liệu PostgreSQL, moodledata và mã nguồn trong volume Docker tồn tại qua việc dừng container.

**Trạng thái đã kiểm tra:** Moodle 5.3.1+ cài thành công; Academi, Attendance, Assignment, Quiz và Cohort enrolment có trong database; trang HTTP chuyển đến đăng nhập. Ba khóa demo, một bài tập, một hoạt động/buổi điểm danh và một tài khoản giả `example.invalid` đã được tạo. Tài khoản giả được ghi danh qua cohort sync và kiểm tra xác thực cục bộ thành công. Gói vi chỉ dịch khoảng 49% chuỗi của Moodle 5.3, nên nhãn chưa dịch dùng tiếng Anh. Tất cả dữ liệu và thông tin đăng nhập chỉ dành cho localhost.

Thư mục `assets/` có logo và ảnh banner tải ngày 07/12/2026 từ website chính thức của SSI: `https://www.ssi.com.vn/frontend/images/logo_lg.png` và `https://www.ssi.com.vn/upload/files/Home/hero-banner-web-redesign-png-no-text.png`. Dùng chúng cho staging sau khi SSI xác nhận quyền sử dụng trong LMS nội bộ; ảnh banner chưa có chữ nên có thể thêm thông điệp đào tạo trong cấu hình Academi.

Image MoodleHQ phục vụ môi trường phát triển/kiểm thử. Khi triển khai production, dùng hạ tầng và quy trình bảo mật riêng như tài liệu `docs/DEPLOYMENT.md`.
