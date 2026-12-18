# Hướng dẫn bản thử nghiệm SSI Training

Cập nhật 11/12/2026: mở từ **Khóa học & thực tập → Điểm thành phần & lộ trình**. Một khóa Moodle liên kết toàn bộ nhật ký, checklist, đào tạo và kèm cặp; menu riêng cũ đã gộp. Admin có tạo khóa và ghi danh nhiều tài khoản từ tìm kiếm/CSV. Xem [hướng dẫn thay đổi, điểm số và điều chỉnh công](FEEDBACK2-2026-12-11.md). Các quy tắc nghiệp vụ bên dưới vẫn áp dụng.

Phạm vi: thực tập sinh và học việc, chạy cục bộ. Không tự nhập danh sách nhân sự thật trong tài liệu tham chiếu. Không triển khai Internet trong đợt công việc này.

## 1. Truy cập

Mở `http://localhost:8000/local/ssi/portal.php`, hoặc chọn **Thực tập & học việc** từ trang học tập SSI. Dùng tài khoản Moodle quản trị đã cấp trước. Google và email khôi phục mật khẩu chưa cấu hình; không coi đây là hai luồng đã hoạt động.

Tài khoản chưa được thêm vào đợt sẽ thấy hướng dẫn liên hệ quản trị, không thấy dữ liệu của đợt khác. Khóa học Moodle và hồ sơ thực tập là hai đối tượng riêng.

## 2. Quản trị tạo đợt và phân quyền

Chọn **Tạo đợt thực tập**, đặt mã duy nhất, tên, chương trình, ngày đào tạo chung và ngày kết thúc. Cùng tháng vẫn có thể có nhiều đợt, ví dụ `K-202612-A`, `K-202612-B`.

Trong đợt, chọn **Thêm thành viên** và tài khoản Moodle có sẵn. Nhập riêng ngày thực tập, đào tạo, lộ trình và ngày kết thúc. Không đổi mốc lộ trình sau khi đã có nhật ký. Khi chuyển đợt, cập nhật hồ sơ cũ thành kết thúc/dừng tham gia rồi tạo hồ sơ mới; kết quả cũ giữ theo ID hồ sơ cũ.

**Phân công mentor** có hai quyền khác nhau:

| Vai trò | Quyền trong đợt được giao |
|---|---|
| Mentor | Xem hồ sơ, duyệt nhật ký, xác nhận checklist/đào tạo, ghi buổi kèm cặp và giao việc |
| Quản lý | Chỉ xem số liệu tổng hợp; không được mở hồ sơ hoặc tải CSV chi tiết |
| Người học | Xem và cập nhật hồ sơ đang hoạt động của chính mình |
| Quản trị site | Quản lý toàn hệ thống, chương trình, đợt, thành viên và đối soát công |

Phân công này không tự cấp quyền giáo viên trong Moodle. Dùng **Quản trị → Thành viên & ghi danh** để ghi danh khóa học và cấp đúng vai trò giáo viên khi người phụ trách cần chấm bài Moodle. Không cấp quản trị site chỉ để làm mentor.

## 3. Chương trình và học liệu

Biểu mẫu **Phiên bản chương trình** cho chỉnh ngưỡng KPI, giờ hạn nhật ký, lịch bảy buổi, liên kết khóa học, giai đoạn và định mức, toán tử đối chiếu và hạn checklist. Các nhóm dài có thể đóng/mở. Phiên bản mới chỉ có hiệu lực từ ngày mai; kỳ đã tồn tại giữ phiên bản đã ghi nhận.

Mẫu tham chiếu gồm bảy buổi trong năm tuần đầu, tuần sáu học bù/kèm cặp. Đây là một chương trình có thể liên kết nhiều hoạt động/khóa Moodle, không bắt buộc tạo bảy khóa riêng. Nội dung thật, tiêu chí đạt, hạn nộp và lịch cần được chủ nhiệm đào tạo cấu hình và nghiệm thu.

Học liệu, bài tập, bài kiểm tra, nộp tệp, điểm và hoàn thành khóa sử dụng các chức năng Moodle hiện có. Tiến độ hoạt động 100% không tự thay thế các tiêu chí hoàn thành hoặc đạt điểm của khóa.

## 4. Người học gửi nhật ký và minh chứng

Chọn hồ sơ → **Nhật ký & KPI → Viết nhật ký tuần này**. Kỳ báo cáo bắt đầu thứ Hai; hạn tham chiếu là 20:00 Chủ nhật giờ Việt Nam. Tuần đầu có thể không trọn vẹn và tuần lộ trình của báo cáo gắn theo ngày cuối kỳ. Quy tắc này đang chờ chủ nhiệm xác nhận.

Lưu nháp trước, kiểm tra số liệu rồi chọn gửi mentor. Số video bằng 0 vẫn là nhật ký hợp lệ nếu có mô tả và minh chứng phù hợp. Trống nghĩa là thiếu dữ liệu; `0` nghĩa là đã xác nhận không phát sinh; `na` giữ nguyên khai báo không áp dụng để mentor đối soát, không tự xóa một mục tiêu đang được áp dụng.

| Kiểu chỉ tiêu | Cách nhập / tính |
|---|---|
| Video, buổi live, lượt xem | Số phát sinh trong kỳ; không tự coi là số tích lũy |
| Follower, cộng đồng | Số dư cuối kỳ; không cộng số dư giữa các tuần |
| Thời lượng trung bình | Tổng phút / số buổi, ví dụ `180/2` |
| Người xem đồng thời trung bình | Tổng có trọng số / tổng trọng số; cần thống nhất cách lấy trọng số |
| Tỷ lệ hoạt động | Số đạt / tổng số, ví dụ `5/10` = 50% |
| VIP, tài khoản mới | Cộng phát sinh trong giai đoạn; mục tiêu tham chiếu phân bổ theo tuần giai đoạn |
| Checklist xây kênh | Backend tính từ các mục xây kênh đã được mentor xác nhận; không cho tự khai tỷ lệ |

Giá trị vượt mục tiêu vẫn được lưu, tỷ lệ tính điểm tối đa 100%. Thiếu một chỉ tiêu đang áp dụng hoặc thiếu kỳ trước cần cộng dồn làm điểm tổng chưa đủ dữ liệu; không tự ghi thành đạt. Thẻ KPI đạt/cần cải thiện/cần hỗ trợ chỉ tính kết quả đã duyệt; chi tiết báo cáo chờ duyệt vẫn có điểm tạm tính và CSV có cột trạng thái nhật ký để phân biệt. Không nhập CCCD, danh tính khách hàng hoặc thông tin tài khoản khách hàng vào minh chứng.

Sau khi gửi, người học không sửa trực tiếp. Mentor chọn **yêu cầu chỉnh sửa** hoặc **duyệt** và phải ghi lý do. Sau khi duyệt, muốn sửa phải được mentor mở lại. Lần sửa cũ vẫn có trong lịch sử. Hai tab có cùng phiên bản không được âm thầm ghi đè nhau.

## 5. Checklist, đào tạo và kèm cặp

Checklist: người học gửi minh chứng, mentor xác nhận riêng; checklist đã xác nhận phải được mentor mở lại có lý do trước khi sửa.

Đào tạo: mentor xác nhận có mặt/đi trễ/vắng theo từng buổi. **Học bù** chỉ áp dụng cho buổi đã ghi vắng, gắn cùng mã buổi và tính một lần; lịch sử vắng vẫn còn. Phân hệ này không ghi đè Attendance gốc trong Moodle. Cần chọn một quy trình đối soát chính thức trước khi vận hành, tránh nhập hai nơi không kiểm soát.

Kèm cặp: ghi kết quả buổi trao đổi và việc tiếp theo có hạn, người thực hiện, trạng thái, minh chứng. Người học gửi kết quả, mentor xác nhận hoàn thành. Ghi chú riêng của buổi kèm cặp chỉ tác giả và quản trị được xem, không có trong trang người học hoặc CSV.

Ghi nhận cần hỗ trợ khác với vi phạm đã xác nhận. Vi phạm chỉ được ghi khi mentor chủ động xác nhận và nêu minh chứng. Hệ thống không tự đưa ra quyết định tuyển dụng, kỷ luật hay tính lương.

## 6. Chấm công và đối soát

Khi bắt đầu/kết thúc ca, site admin nhận thông báo trong tài khoản. Trong **Chấm công → Bảng công mọi người**, chọn **Xác nhận vào/ra**, nhập quyết định, ngày giờ thực tế và căn cứ. Chỉ đủ hai xác nhận hợp lệ mới có thời lượng đã xác nhận; người học xem kết quả trong chấm công cá nhân. Không tự xác nhận công của mình. Xem [hướng dẫn chi tiết](CLOCK-VERIFICATION.md).

Vào/ra ca sử dụng giờ máy chủ Việt Nam, một bản ghi mỗi ngày. Ca chưa kết thúc từ hôm trước cần đóng hoặc đối soát trước khi vào ca mới. **Đề nghị điều chỉnh & đối soát công** cho người học gửi giờ vào/ra đề nghị và lý do; quản trị duyệt hoặc từ chối. Không được tự duyệt yêu cầu của mình. Bản ghi gốc và quyết định được lưu trong audit; lịch ca cũ không bị thay khi đổi cấu hình ca mới.

**Thử chấm công** của quản trị chỉ dùng phiên trình duyệt, không ghi công thật và không gửi thông báo thật.

## 7. Báo cáo, hiện trạng và nhập/xuất

Dashboard có lọc ngày và giai đoạn. Thẻ tổng hợp tính hồ sơ đang tham gia; bảng chi tiết và CSV giữ trạng thái để đối soát. Ngày báo cáo sử dụng phiên bản dữ liệu đã được ghi nhận đến cuối ngày đó, không lấy lần sửa sau này. Giai đoạn theo lịch không tự chứng minh thực hành đạt. Tên tài khoản hiện tại vẫn dùng để nhận diện người; không có lịch sử đổi tên tài khoản trong phân hệ này.

Hiện trạng có ngày chốt, nguồn, nguyên văn, đơn vị và kiểu số/khoảng/mô tả. Một khoảng 30–40 giữ nguyên hai đầu mút. Không cộng snapshot nền vào thành tích tuần.

Import thành viên: quản trị dán CSV UTF-8 đúng tiêu đề, kiểm tra trước, sửa lỗi rồi xác nhận. Khóa ghép là `userid` Moodle và ID đợt; không dùng tên hoặc vị trí dòng. Một dòng sai sẽ chặn cả lần nhập. Preview hết hạn sau 15 phút. CSV không thực thi công thức; CSV xuất có bảo vệ chuỗi bắt đầu bằng ký tự công thức và không chứa ghi chú riêng.

## 8. Những phần cần chốt trước dùng thật

Chủ nhiệm cần xác nhận tuần đầu/hạn Chủ nhật, định nghĩa lượt xem và trọng số, mục tiêu theo giai đoạn, toán tử `>`/`>=`, tiêu chí hoàn thành khóa, danh mục học liệu và cơ chế Attendance/đào tạo chính thức. Cần người học, mentor và quản trị dùng thử một chu trình thật bằng dữ liệu giả trước khi nghiệm thu.

Google OAuth cần client do SSI quản lý; email khôi phục cần SMTP. Chưa cấu hình các dịch vụ này, chưa thử Google login hoặc gửi mail ra ngoài. Bản hiện tại tiếp tục ở localhost.
