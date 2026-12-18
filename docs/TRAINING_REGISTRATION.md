# Đăng ký training và talkshow

Tại **Lịch học**, admin hoặc mentor phụ trách đợt chọn **Tạo buổi đăng ký**. Chọn đợt, loại Training/Talkshow, tên buổi, thời gian bắt đầu/kết thúc, hạn đăng ký và địa điểm. Hạn đăng ký phải nằm trước hoặc bằng giờ bắt đầu. Hệ thống gửi thông báo tới các học viên đang tham gia đợt, kể cả người chưa ghi danh khóa học.

Học viên chọn **Đăng ký tham gia** hoặc **Không tham gia**, có ghi chú. Có thể đổi lựa chọn khi còn mở đăng ký và chưa được điểm danh. Mỗi học viên có một lựa chọn hiện hành. Admin/mentor xem danh sách người tham gia và không tham gia, đóng/mở lại đăng ký trước hạn và điểm danh tại **Danh sách & điểm danh**.

Điểm danh mở khi buổi bắt đầu, áp dụng với học viên đã đăng ký tham gia. Người phụ trách chọn Có mặt, Đi muộn, Vắng hoặc Có phép. Học viên thấy trạng thái của mình. Mỗi lần đổi trạng thái lưu người xác nhận, thời gian, ghi chú và lịch sử. Revision chặn ghi đè khi hai người thay đổi cùng lúc. Học viên không được tự xác nhận. Mentor bị thu hồi phân công mất quyền ngay.

Module dùng bảng training_sessions và session_attendance hiện có, thêm training_registrations ở migration 0072. Buổi đăng ký theo đợt có course_id rỗng. Các buổi cũ của khóa tiếp tục theo luồng hiện hành. Điểm danh buổi và chấm công hằng ngày là hai nguồn dữ liệu độc lập.

## Triển khai

Sao lưu database/Auth và byte Storage, kiểm tra archive, rồi áp dụng migration 0071 và 0072 theo thứ tự. Phát hành web và APK cùng source commit. Khi quay lại giao diện cũ, giữ dữ liệu và migration, kiểm tra tương thích client cũ. Để đảo quy tắc nghiệp vụ, dùng migration tiếp theo đã kiểm tra.
