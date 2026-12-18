# SSI Learning — phương án triển khai Moodle

Ngày khảo sát: 07/12/2026. Site mẫu: https://lms.uel.edu.vn/

## 1. Kết luận kỹ thuật

UEL công khai ghi ở chân trang rằng LMS chạy trên Moodle. Trang đã đăng nhập dùng theme `academi` (CSS `/theme/styles.php/academi/...`). Vì vậy nền tảng gần nhất để làm giao diện và chức năng tương đương cho SSI là **Moodle LMS tự lưu trữ + Academi + bộ nhận diện SSI**. Không sao chép cơ sở dữ liệu, tài khoản, bài giảng hoặc ảnh của UEL. Có thể xem mã HTML/CSS/JS được gửi tới trình duyệt; không thể lấy mã máy chủ, cấu hình hay dữ liệu riêng của UEL từ quyền truy cập người học.

Moodle LMS là mã nguồn mở GPLv3; Academi là theme miễn phí, có bản cho Moodle 5.3. Kiểm tra phiên bản thực tế của Academi và plugin Attendance trong môi trường thử nghiệm trước khi chốt phiên bản Moodle.

### Các mã nguồn mở đã đối chiếu

| Nền tảng | Phù hợp với yêu cầu SSI | Nhận xét |
| --- | --- | --- |
| Moodle LMS + Academi | **Cao nhất** | UEL đang dùng cùng lõi và theme; có Assignment, Quiz, Gradebook, enrolment; thêm Attendance tương thích. Ít phải tái tạo chức năng. |
| Open edX | Phù hợp khóa trực tuyến quy mô lớn | Nguồn mở, có LMS và Studio, nhưng muốn giống giao diện UEL phải làm lại theme và luồng quản trị; triển khai thường dùng Tutor. |
| Canvas LMS | Có thể làm LMS đầy đủ | Nguồn mở nhưng giao diện và kiến trúc khác UEL; chi phí tùy biến để trông tương tự cao hơn Moodle. |

Vì yêu cầu là **giống UEL cả giao diện lẫn thao tác**, Moodle được chọn. Đây là quyết định kiến trúc, không phải bản sao mã riêng của UEL.

## 2. Những gì đã quan sát trên UEL

| Khu vực | Chức năng thấy được | Ánh xạ SSI |
| --- | --- | --- |
| Trang chủ | Banner, tìm khóa học, khóa của tôi, danh mục, footer | Logo, ảnh, liên hệ và danh mục SSI |
| Trang cá nhân | Timeline hạn nộp, tổng quan khóa học, tìm/lọc/sắp xếp | Dashboard nhân viên |
| Khóa học | Chương/chủ đề thu gọn, tài nguyên, hoạt động, tab thành viên/điểm/năng lực | Khóa đào tạo SSI |
| Thành viên | Danh sách, vai trò, nhóm, bộ lọc, lần truy cập | Danh sách người học theo khóa/phòng ban |
| Attendance | Buổi học, trạng thái, điểm chuyên cần, báo cáo | Điểm danh **buổi đào tạo** |
| Assignment | Hạn nộp, trạng thái, tệp nộp, nhận xét, rubric, điểm | Giao bài, nộp bài, chấm theo tiêu chí |

Không có quyền quản trị UEL nên chưa quan sát được màn tạo khóa học, thêm thành viên, cấu hình Google, chấm bài ở góc nhìn giảng viên, hay tất cả loại câu hỏi/báo cáo. Đó là khả năng cần kiểm thử trên bản SSI.

## 3. Phạm vi chức năng SSI

| Yêu cầu | Cách thực hiện trên Moodle | Kiểm thử nghiệm thu |
| --- | --- | --- |
| Gmail/Google login | OAuth 2 Google; Google Cloud OAuth client, callback `https://<ten-mien-ssi>/admin/oauth2callback.php` | Nhân viên có tài khoản Moodle trước đăng nhập; email lạ bị chặn |
| Admin tạo nhân viên trước | Tạo thủ công hoặc import CSV; tắt tự đăng ký và bật `authpreventaccountcreation` | Không thể tự tạo tài khoản chỉ bằng Gmail |
| Gán nhân viên vào khóa | Manual enrolment cho cá nhân; Cohort sync theo phòng ban/đợt | Thêm/bỏ nhân viên khỏi cohort làm thay đổi enrolment theo chính sách |
| Vai trò | Admin hệ thống, Manager/HR, Teacher/người đào tạo, Student/nhân viên | HR chỉ quản lý phạm vi được giao; nhân viên không xem điểm của người khác |
| Bài học/tài liệu | Course topics + File/Page/Book/URL; completion tracking | Học viên thấy học phần và tiến độ chính xác |
| Bài tập/nộp bài | Assignment với nộp tệp hoặc văn bản, hạn nộp, phản hồi | Tải tệp, nộp, xem trạng thái, giáo viên chấm và trả nhận xét |
| Kiểm tra/điểm | Quiz, question bank, rubric, gradebook | Điểm và điều kiện đạt được tính đúng |
| Điểm danh học tập | Plugin Attendance; tạo buổi, trạng thái có mặt/vắng/trễ | Nhân viên xem lịch sử, người dạy ghi nhận, HR xuất báo cáo |
| Chấm công nhân sự | Tích hợp riêng với HRIS nếu SSI yêu cầu | Chỉ công nhận khi có quy trình xác thực giờ làm và đối soát HR |
| Báo cáo | Completion, gradebook, attendance, cohort; xuất CSV/XLSX nếu hỗ trợ | HR xem theo khóa/phòng ban và giới hạn quyền |

**Điểm danh khóa học khác chấm công đi làm.** Attendance của Moodle đo tham gia buổi học; không nên dùng trực tiếp làm bảng lương hoặc thời gian làm việc.

## 4. Giao diện và nội dung SSI

1. Dùng bản Academi phù hợp với Moodle đã chọn. Cấu hình logo SSI, favicon, màu đỏ SSI, font, menu, banner trang chủ, footer và email hỗ trợ trong theme/site settings. Thay chữ UEL bằng SSI trong các chuỗi được quản trị, không sửa trực tiếp Moodle core.
2. Tạo danh mục ví dụ: Hội nhập; Tuân thủ & An toàn thông tin; Nghiệp vụ chứng khoán; Sản phẩm & Dịch vụ; Kỹ năng quản lý. Tên, mô tả, hạn học và tài liệu thực tế cần SSI phê duyệt.
3. Dùng ảnh/logo do SSI cung cấp hoặc nguồn chính thức đã được SSI cho phép sử dụng. Đã lưu logo và banner từ `www.ssi.com.vn` trong `ssi-moodle-pilot/assets/` để thử giao diện; SSI cần xác nhận việc dùng trong LMS nội bộ. Demo tĩnh hiện tại vẫn dùng đồ họa và dữ liệu giả.
4. Kiểm tra giao diện desktop và mobile ở các màn: trang chủ, dashboard, danh mục, khóa học, Assignment, Attendance, Gradebook, Participants, đăng nhập.

## 5. Đăng nhập và cấp quyền

1. **Đã chốt: nhân viên dùng Gmail cá nhân.** Admin lập danh sách email Gmail được duyệt và tạo tài khoản Moodle tương ứng trước. Không lọc theo domain SSI; email Google phải trùng email trong tài khoản được cấp.
2. Tạo Google Cloud OAuth client dạng Web application, Audience là External, chỉ xin các scope nhận dạng cơ bản `openid`, `email`, `profile`; dùng domain HTTPS và callback của Moodle, giữ Client Secret ở nơi quản lý bí mật của SSI. Dùng project riêng cho staging và production. Kiểm tra yêu cầu Brand verification và trạng thái Publishing của Google tại thời điểm mở thật; không để project production ở Testing.
3. Trong Moodle: Server → OAuth 2 services → Google, bật Show on login page; Plugins → Authentication → OAuth 2. Tắt email self-registration và bật **Prevent account creation when authenticating**.
4. Import nhân viên với email duy nhất, mã nhân viên ổn định và phòng ban. Kiểm thử tài khoản đã có, tài khoản chưa có, nhân viên nghỉ việc, đổi email và khóa tài khoản. Với tài khoản đã tạo trước, Moodle có thể yêu cầu liên kết Google với tài khoản cùng email ở lần đầu; cần chạy thử chính luồng này trước khi mở cho toàn bộ nhân viên. Admin phải có quy trình xác minh khi nhân viên đổi/mất Gmail cá nhân.
5. Dùng cohort theo phòng ban/đợt tuyển dụng; dùng Cohort sync cho khóa bắt buộc theo nhóm và manual enrolment cho ngoại lệ. Quy định rõ việc bỏ khỏi cohort có hủy quyền học/giữ điểm ra sao trước khi áp dụng cho khóa đã học.

## 6. Hạ tầng để nhân viên truy cập

**Đề xuất chính: self-hosted Moodle cho SSI.** Hiện chưa có domain/máy chủ dự kiến. Đề nghị SSI IT tạo subdomain thuộc domain chính do SSI quản lý, ví dụ `learning.ssi.com.vn` **nếu SSI phê duyệt và quản lý DNS**; như vậy không cần mua một website hay domain mới. Nếu không thể dùng domain hiện có, SSI mua domain đứng tên pháp nhân của mình. Cần thuê VM/VPS Linux hoặc nhà cung cấp Moodle, HTTPS, web server, PHP, cơ sở dữ liệu, vùng lưu `moodledata` nằm ngoài web root, email SMTP, cron, backup và giám sát. Nhân viên truy cập URL qua Internet hoặc mạng/VPN theo chính sách SSI.

**Cấu hình đề xuất để bắt đầu báo giá:** 1 VM Linux 4 vCPU, 8 GB RAM, khoảng 100 GB SSD cho ứng dụng, PostgreSQL và tệp học liệu; bản sao lưu ở vị trí lưu trữ khác, HTTPS và tên miền riêng. Đây là giả định cho pilot/đợt đầu ít người học đồng thời, **chưa phải cấu hình đủ cho toàn SSI**. Khi biết tổng nhân viên, số truy cập đồng thời, dung lượng video/tệp và mục tiêu phục hồi, chạy kiểm thử tải rồi tăng tài nguyên hoặc tách database/lưu tệp. Video dài nên dùng nền tảng lưu trữ/video được SSI duyệt thay vì upload toàn bộ lên VM nhỏ.

Moodle 5.3 LTS yêu cầu tối thiểu PHP 8.3 64-bit, PostgreSQL 17 / MySQL 8.4 / MariaDB 11.4; từ Moodle 5.1 web root trỏ vào thư mục `public`. Chọn bản vá mới nhất được hỗ trợ khi triển khai. Không chốt cấu hình CPU/RAM hay chi phí khi chưa biết số người dùng đồng thời, dung lượng video/tệp, nơi lưu dữ liệu, SLA và phương án bảo mật của SSI.

Phương án MoodleCloud khởi động nhanh và đã gồm Attendance, nhưng quản trị không thể cài theme/plugin riêng, nên khó tái tạo Academi và tùy biến sâu. Nếu mục tiêu là giống UEL và có tích hợp HRIS, self-hosted hoặc đơn vị vận hành Moodle chuyên nghiệp phù hợp hơn. Mã Moodle miễn phí; chi phí phát sinh ở domain (nếu cần), máy chủ, lưu trữ/backup, bảo trì, thiết kế theme, nội dung và tích hợp. Cần xin báo giá dựa trên quy mô thật.

## Đánh giá cho một chi nhánh khoảng 100 người — 08/12/2026

Người dùng xác định phạm vi khoảng 100 thực tập sinh và nhân viên của một chi nhánh giao dịch. Đây là tổng số tài khoản dự kiến; chưa có số lượt truy cập đồng thời hay lịch thi tập trung.

Moodle LMS tự cài là phần mềm miễn phí theo GPL, không có gói dung lượng hay hạn mức tài khoản do MoodleCloud áp vào; dung lượng, tốc độ và số truy cập đồng thời phụ thuộc hạ tầng và cấu hình. Không bao gồm máy chủ miễn phí. Đề xuất triển khai cho chi nhánh: một VM Linux 4 vCPU/8 GB RAM/100 GB SSD, HTTPS, backup ngoài máy chủ, email và cron; giữ video dài trên vùng lưu trữ đã được SSI duyệt. Đây là cấu hình ban đầu cần kiểm thử tải, không bảo đảm sẵn 100 lượt làm Quiz đồng thời.

| Phương án | Tài khoản | Dung lượng toàn site | Chi phí/đặc điểm |
| --- | --- | --- | --- |
| MoodleCloud dùng thử | 50 | 1 GB | 28 ngày; không đủ dùng thật cho 100 người |
| MoodleCloud Mini | 100 | 2,5 GB | Trang giá hiển thị khoảng 250 USD/năm ngày khảo sát |
| MoodleCloud Small | 200 | 5 GB | Trang giá trực tiếp hiển thị khoảng 460 USD/năm ngày khảo sát; phù hợp số tài khoản hơn Mini |
| Moodle LMS tự cài | Theo máy chủ, không hạn mức license theo user | Theo ổ đĩa/vùng lưu tệp được cấp | Mã nguồn miễn phí; cần chi phí hạ tầng và vận hành |

Giá MoodleCloud hiển thị bằng USD để tham khảo, thanh toán/invoice thực tế theo AUD, trả trước năm, thuế có thể phát sinh; kiểm tra checkout trước khi mua. Tài khoản admin, teacher và manager cũng tính vào quota active; suspended users không tính theo tài liệu hiện hành. Vì thế 100 người học cộng người quản lý sẽ vượt gói Mini.

Dung lượng phải tính cả bài nộp. Ví dụ dự trù (không phải số liệu thực tế): 100 người × 10 bài nộp × 5 MB ≈ 5 GB chỉ cho bài nộp, trước tài liệu và tệp khác. 2,5 GB sẽ chật nếu nộp nhiều tệp hoặc upload video trực tiếp.

MoodleCloud có LMS cốt lõi, Attendance và Custom Certificate cài sẵn, nhưng admin không thể tự cài theme/plugin. Mục tiêu giống Academi của UEL và chấm công riêng vì vậy vẫn nghiêng về tự cài. Điểm danh đào tạo không thay thế HRIS chấm công/tính lương. Quyết định: tiếp tục Moodle self-hosted cho SSI, lấy 100 người làm phạm vi đợt đầu; chưa mua dịch vụ hay tạo thuê bao.

Nguồn kiểm tra: https://www.moodlecloud.com/standard-plans/ ; https://support.moodle.com/support/solutions/articles/80000833221-moodlecloud-plans-overview ; https://support.moodle.com/support/solutions/articles/80000831611 ; https://support.moodle.com/support/solutions/articles/80001075420-how-to-get-a-moodle-site .

## 7. Trình tự triển khai

1. SSI xác nhận chủ sở hữu hệ thống, subdomain hoặc domain mới, số nhân viên và người truy cập đồng thời, bộ ảnh/logo, 1–2 khóa học mẫu, vai trò HR/giảng viên, chính sách lưu dữ liệu. Phương thức Gmail cá nhân đã được chọn.
2. Dựng môi trường staging của Moodle 5.3 + Academi tương thích + Attendance. Không đưa dữ liệu nhân viên thật vào demo tĩnh.
3. Cấu hình thương hiệu và OAuth; import 5–10 tài khoản thử; tạo cohort; thiết lập một khóa học gồm tài liệu, Quiz, Assignment, rubric, Attendance và completion.
4. Nghiệm thu từng vai trò và trên điện thoại. Đặc biệt kiểm tra người ngoài allowlist, quyền xem bài nộp/điểm và thao tác nộp tệp.
5. Chuẩn bị production: HTTPS, DNS, SMTP, cron, backup cả database lẫn moodledata, restore thử, cập nhật bảo mật và giám sát. Chuyển cấu hình/nội dung đã duyệt, rồi mở dần theo phòng ban.

## 8. Trạng thái dự án hiện tại

`ssi-learning-demo/` là prototype HTML/JS tĩnh có dashboard, danh sách khóa, quiz, thao tác điểm danh/chấm công minh họa và màn HR. Dữ liệu lưu bằng `localStorage`; đổi vai trò trong dropdown chỉ đổi góc nhìn. Nó **không** có xác thực, phân quyền, lưu tệp nộp, chấm bài thật, đồng bộ nhân viên hay báo cáo production. Không dùng bản này để lưu thông tin SSI hoặc chấm công thực tế.

`ssi-moodle-pilot/` là **bản Moodle thật chạy cục bộ** tại `http://localhost:8000` trên máy khảo sát, dùng Moodle 5.3.1+, PostgreSQL 17, Academi và Attendance. Đã cài và xác nhận cơ sở dữ liệu/plugin gồm Assignment, Quiz, OAuth2 auth, Cohort enrolment, Academi và Attendance; HTTP chuyển đến trang đăng nhập. Theme có logo, banner, màu SSI, lời chào/footnote SSI và gói ngôn ngữ Việt (gói cộng đồng hiện dịch khoảng 49% chuỗi nên vẫn có nhãn tiếng Anh). Có ba khóa **demo**, một Assignment nhận tệp/văn bản, một Attendance với buổi mẫu, một cohort và một tài khoản giả `example.invalid` đã được tự động ghi danh vào khóa Hội nhập. Xác thực mật khẩu của tài khoản demo và một lần chạy cron đã thành công. Đây là dữ liệu thử, chưa phải nội dung SSI chính thức.

**Cập nhật theo feedback 08/12/2026:** Bản Moodle dùng nhận diện SSI Training và Be Vietnam Pro. Đã bổ sung chấm công một lần/ngày, giờ ca và ngưỡng trễ do admin đặt, lưu lịch ca cùng từng bản ghi, thông báo nội bộ cho site admin và bảng công/CSV theo khoảng ngày. Dashboard mỗi khóa/đợt hiển thị thời gian, nhóm học viên, biểu đồ tiến độ, điểm tổng kết và dữ liệu Attendance thực tế. Admin sửa tên/ảnh bìa qua chức năng Moodle; thẻ khóa nhân viên đọc đúng dữ liệu đã lưu. Form/điều hướng và bố cục câu hỏi–đáp án được làm rõ, icon chuông/tin nhắn dùng SVG. Đã qua 95 kiểm tra (14 học tập, 34 backend feedback, 47 HTTP), gồm upload ảnh, sửa khóa, lưu lịch ca, phân quyền, CSRF và hai phiên chấm công đồng thời. Có script chạy lại `../Run-SSITests.ps1`, tạo và tự dọn dữ liệu QA; 10 phiên chấm công cũ được giữ nguyên. Giao diện đã kiểm tra bằng tài khoản nhân viên và admin của chủ dự án. Chi tiết và đường dẫn thao tác nằm trong README.

**Chưa hoàn thành cho production:** Google OAuth chưa bật vì cần domain HTTPS và Google Cloud client do SSI kiểm soát; cần SMTP, HTTPS, giám sát, cấu hình production thay image phát triển, phục hồi toàn hệ thống ở môi trường độc lập và kiểm thử tải 100 người dùng đồng thời. Chấm công mới ghi nhận giờ do nhân viên thao tác, chưa có phê duyệt HR/tính lương hay tích hợp HRIS. Khóa học hiện tại là mẫu, chưa phải tài liệu SSI chính thức. Chi tiết và cách chạy nằm trong `../README.md`.

## Nguồn chính

- Moodle LMS: https://github.com/moodle/moodle
- Moodle 5.3 requirements: https://moodledev.io/general/releases/5.3
- Academi versions: https://marketplace.moodle.com/plugins/theme_academi/versions
- OAuth 2 authentication: https://docs.moodle.org/503/en/OAuth_2_authentication
- OAuth 2 services: https://docs.moodle.org/503/en/OAuth2_Services
- Google OAuth app status: https://developers.google.com/identity/protocols/oauth2/production-readiness/overview
- Google OAuth policies: https://developers.google.com/identity/protocols/oauth2/policies
- Cohort enrolment: https://docs.moodle.org/503/en/Cohort_enrolment
- Assignment: https://docs.moodle.org/503/en/mod/assignment/online
- Attendance: https://docs.moodle.org/404/en/Attendance_module
- Moodle installation: https://docs.moodle.org/503/en/Install
- Moodle Vietnamese language pack: https://download.moodle.org/langpack/5.3/
- MoodleCloud plugin limits: https://support.moodle.com/support/solutions/articles/80000831611
- Open edX: https://openedx.org/platform/ và https://docs.openedx.org/en/latest/site_ops/install_configure_run_guide/index.html
- Canvas LMS: https://github.com/Canvas-LMS/canvas-lms-latest
