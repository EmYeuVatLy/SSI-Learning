# Sửa thao tác admin ngày 10/12/2026

Bản trước sửa: commit `1385bdfc50e04fc6791deee2a7af91353b0abbca`, tag `ssi-before-admin-fixes-20261210`.

| Phản hồi | Nguyên nhân và thay đổi | Kiểm chứng |
|---|---|---|
| Bấm Lưu đợt nhưng không tạo được | Moodle form có action mặc định loại query string; `form`, đợt/hồ sơ và ID thao tác bị mất. Đã truyền action tường minh bằng moodle_url để giữ tham số đã làm sạch trong hidden fields. Áp dụng cho mọi form trong portal. | Tạo/sửa đợt, thêm thành viên, phân công, nhật ký/checklist/công việc và lưu phiên bản theo chính action HTML. Trực tiếp bấm Lưu trên trình duyệt cho tạo/sửa đợt và chương trình giả. |
| Mở khóa học không rõ thao tác | Tên khóa trước đây là chữ thường; admin chủ yếu thấy liên kết dashboard và chỉnh sửa. Đã liên kết tên khóa và thêm nút Mở khóa học trong quản trị. Đường Vào học gốc đã mở được khi tái hiện. | Admin và học viên mở course/view.php từ liên kết thật; giữ kiểm tra quyền Moodle, không tự ghi danh. |
| Admin chỉ thấy bảng công của mình | Trang Chấm công trước đây chỉ truy vấn user hiện tại. Đã tách Bảng công mọi người / Chấm công của tôi; mặc định admin xem bảng toàn hệ thống theo ngày. | Bộ lọc người, từ/đến ngày, shortcut ngày, số tổng hợp và CSV cùng bộ lọc. Học viên bị chặn khi truy cập scope=team hoặc báo cáo trực tiếp. |
| Cấu hình chương trình quá dài | Đã chia 7 nhóm thu gọn bằng details native; lịch chia từng buổi, lộ trình chia từng giai đoạn, nhãn ngắn và lưới 2 cột desktop/1 cột mobile. | 360/390/1366 CSS px không tràn trang; nhóm bấm mở/đóng; nút Lưu thuộc form và lưu được. Fieldset Moodle bao ngoài tránh markup legacy của date đẩy nút ra ngoài form. |
| Ngày nhập thủ công và CSS cũ | Đã dùng input date, giữ kiểm tra ISO phía server; asset CSS thêm phiên bản theo filemtime. | Native date picker; ngày kết thúc sai báo lỗi tại ô, mã trùng báo lỗi có thể sửa. Reload nhận CSS mới. |

## Kiểm thử

318 assertions đạt: 14 LMS + 34 công backend + 73 HTTP nền/admin + 67 nghiệp vụ thực tập + 16 ranh giới assessment + 114 HTTP thực tập. Các vòng HTTP mới gửi đến action của form đã render, thay vì tự POST lại URL có query ban đầu; cách cũ đã che lỗi mất context khi bấm Lưu. Có kiểm tra trình duyệt riêng cho cấu trúc DOM và nút Lưu, vì HTML parser của bài HTTP không mô phỏng đầy đủ cách trình duyệt sửa markup.

Script tái tạo: `Run-SSITests.ps1`, `Run-SSIInternshipTests.ps1 -SkipLoad`. Chỉ dọn dữ liệu có dấu QA; không thay ca hoặc bản ghi chấm công thật để làm kiểm thử đạt. Dữ liệu người dùng tạo trong lúc phát triển được giữ. Các phiên bản chương trình dùng kiểm thử thuộc mã QA riêng và được dọn; không tạo phiên bản mới cho chương trình SSI thật.

Ảnh chụp thực tế, không có hồ sơ thật: [cấu hình gọn](screenshots/program-settings-compact.jpg). Bộ lọc bảng công đã bấm thử trên browser và đối chiếu CSV trong kiểm thử HTTP. JSON tổng hợp: [VERIFICATION-2026-12-10-ADMIN.json](VERIFICATION-2026-12-10-ADMIN.json).

## Cách dùng

- Admin → Chấm công: chọn Bảng công mọi người; chọn người và ngày, bấm Xem bảng công. Xuất CSV giữ nguyên bộ lọc. Chấm công của tôi giữ thao tác vào/ra ca cá nhân.
- Quản trị & báo cáo → khóa cần xem → Mở khóa học; tên khóa ở Khóa học của tôi cũng bấm được.
- Thực tập & học việc → Tạo đợt → chọn ngày và Lưu. Mã trùng không tạo thêm đợt.
- Cấu hình chương trình → chỉ mở nhóm cần chỉnh. Lưu vẫn tạo phiên bản hiệu lực tương lai và giữ kết quả cũ.

Không có triển khai máy chủ hoặc cấu hình Google/SMTP trong đợt sửa này. Không chạy lại benchmark tải nên số đo tải trước đó vẫn là kết quả lịch sử.
