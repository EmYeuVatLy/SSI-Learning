# Xác nhận chấm công — 10/12/2026

## 1. Luồng sử dụng

Người học bấm **Bắt đầu ca** như trước. Máy chủ ghi giờ Việt Nam và gửi thông báo trong tài khoản tới mọi site admin đang hoạt động, trừ chính người vừa chấm công. Bấm chuông để mở **Thông báo SSI**, rồi chọn **Xác nhận giờ vào** ở thông báo tương ứng. Khi kết thúc ca, hệ thống gửi thêm thông báo giờ ra.

Admin mở **Chấm công → Bảng công mọi người**, chọn ngày và người cần đối chiếu. Cột **Xác nhận admin** có hai thao tác **Xác nhận vào** và **Xác nhận ra**. Mỗi thao tác mở biểu mẫu quyết định, ngày giờ thực tế và căn cứ. Chỉ xác nhận sau khi đối chiếu sự có mặt thực tế; nếu không đủ căn cứ, chọn từ chối và ghi rõ lý do. Admin phải nhờ một admin khác xác nhận công của mình.

Ví dụ người học bấm vào lúc 08:00 nhưng thực tế đến 09:15, admin nhập 09:15. Nếu họ về lúc 15:00 nhưng đến 17:00 mới bấm ra, admin nhập giờ ra 15:00. Hệ thống giữ cả giờ tự bấm và giờ đã đối chiếu, thay vì ghi đè lịch sử.

## 2. Trạng thái và kết quả

| Trạng thái | Ý nghĩa |
|---|---|
| Chờ xác nhận | Đã có giờ tự ghi nhận, chưa có quyết định admin |
| Đã xác nhận | Admin đã đối chiếu và nhập giờ thực tế |
| Từ chối | Chưa công nhận lượt ghi nhận này; có lý do |
| Cần xác nhận lại | Bản khai hoặc quyết định giờ vào đã thay đổi sau lần đối chiếu |
| Chưa ra ca | Chưa có lượt kết thúc để xác nhận giờ ra |
| Lịch sử chưa đối soát | Dữ liệu gộp từ phiên bản cũ; chỉ dùng tra cứu |

Chỉ khi **cả giờ vào và giờ ra** được xác nhận hợp lệ mới tính **Thời lượng đã xác nhận**, đi trễ và về sớm theo giờ thực tế. Xác nhận giờ ra yêu cầu giờ vào đã được xác nhận; giờ ra không được trước giờ vào và không được thuộc tương lai. Ngày giờ dùng múi giờ Việt Nam. Các bản ghi có trước nâng cấp không được tự động phê duyệt hoặc gửi thông báo hồi tố.

Người học xem kết quả và lý do trong chấm công cá nhân. CSV theo bộ lọc xuất riêng các cột giờ tự ghi nhận, trạng thái vào/ra, giờ thực tế, người xác nhận, lý do và số phút đã xác nhận. Đây không phải quy trình tính lương hoặc quyết định kỷ luật tự động.

## 3. Lịch sử, thông báo và quyền

Chỉ **site admin** được xác nhận; quyền xem báo cáo đơn thuần không cấp quyền xác nhận. Biểu mẫu yêu cầu đăng nhập, CSRF, lý do, phiên bản và dấu kiểm tra dữ liệu. Hai admin mở cùng bản cũ không thể âm thầm ghi đè nhau. Mọi quyết định và lần xử lý lại đều có lịch sử. Duyệt điều chỉnh bản khai sẽ làm xác nhận cũ mất hiệu lực, cần đối chiếu lại.

Thông báo lưu bằng hệ thống message của Moodle và hiển thị trong **Thông báo SSI** riêng theo tài khoản, kể cả khi tài khoản cũ đã tắt popup toàn hệ thống. Không thay thiết lập email, không gửi Gmail hoặc email ra ngoài. Hộp thư có đánh dấu đã đọc, phân trang và liên kết tới thông báo Moodle khác. Lượt gửi có khóa chống trùng và bảng theo dõi riêng; tác vụ cron mỗi phút thử lại những lượt còn thiếu. Chuông trên giao diện SSI cập nhật số chưa đọc mỗi 30 giây khi trang đang được xem, hoặc khi quay lại tab; danh sách có nút **Làm mới**. Đây không phải push notification khi đã đóng trình duyệt.

Xác nhận thủ công hỗ trợ kiểm soát việc tự khai giờ; admin vẫn cần đối chiếu thực tế. Chưa có định vị, máy chấm công hoặc bằng chứng tự động về sự có mặt tại văn phòng.

## 4. Kỹ thuật và kiểm tra

Plugin `local_ssi` phiên bản `2026121002`. Bảng `local_ssi_clockreview` giữ quyết định hiện hành và revision; `local_ssi_audit` giữ các lần thay đổi; `local_ssi_clocknotice` chống gửi trùng từng ngày/lượt/admin. Các timestamp và snapshot lịch ca trong `local_ssi_daily` được giữ riêng. Privacy export/delete bao phủ dữ liệu mới, bao gồm ẩn người xác nhận mà vẫn giữ quan sát của người học khác.

Chạy `Run-SSITests.ps1` để kiểm tra nghiệp vụ, phân quyền, CSRF, xung đột, CSV, thông báo và làm sạch fixture. `tests/clock_review_acceptance.php` dùng transaction rollback; HTTP chỉ duyệt các bản ghi tài khoản QA `example.invalid`. Không xác nhận công của người thật khi chạy kiểm thử. Sao lưu trước nâng cấp được giữ riêng trong `backups/20261210-103158`; Git tag trước thay đổi là `ssi-before-clock-approval-20261210`. Không hạ mã plugin cũ trên database mới; muốn quay lui toàn bộ phải phục hồi bản sao lưu vào môi trường riêng trước.

Bản cuối đạt **389 kiểm tra**, đã lưu xác nhận vào/ra bằng trình duyệt trên tài khoản giả, kiểm tra màn hình nhỏ và chuông tự cập nhật. Full backup `20261210-110040` đã phục hồi qua HTTP trong môi trường cách ly và giữ dữ liệu sau restart; 40 file hashes khớp. [Kết quả chi tiết](VERIFICATION-2026-12-10-CLOCK.json).

![Biểu mẫu xác nhận trên hồ sơ QA giả](screenshots/clock-approval-form.jpg)
