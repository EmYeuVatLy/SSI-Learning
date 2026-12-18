# Nghiệm thu SSI Training V4

V4 áp dụng cùng hệ thống màu, kiểu chữ và điều hướng cho 7 mục của học viên và 10 mục của quản trị. Quyền hiển thị của mentor, quản lý và các bộ lọc của dashboard lấy từ phiên đăng nhập và dữ liệu máy chủ hiện tại. Dashboard quản trị có xu hướng theo kỳ, phân bổ trạng thái KPI và bảng thực tập sinh trong cùng phạm vi lọc. Dashboard học viên tiếp tục dùng điểm đã công bố và giữ trạng thái thiếu dữ liệu.

## Phòng kiểm tra

Từ tab **Kỳ kiểm tra**, học viên mở phòng riêng trong cùng trang. Có đồng hồ theo máy chủ, điều hướng và đánh dấu câu, xem trạng thái lưu, rà soát trước khi nộp và mở lại biên nhận bằng đường dẫn lượt thi. Đánh dấu để xem lại chỉ dùng trong phiên giao diện hiện tại.

Máy chủ đếm các sự kiện thoát mà trình duyệt gửi sau khi đã vào toàn màn hình. Sau mỗi lần thoát từ 1 đến 3, học viên cần bật lại toàn màn hình để làm tiếp. Lần thứ tư chốt lượt theo các đáp án đã lưu và ghi cờ để người phụ trách xem xét. Việc trình duyệt từ chối yêu cầu toàn màn hình ban đầu vẫn cho phép làm bài. Chuyển tab và thay đổi hiển thị trang không trực tiếp tạo sự kiện thoát. Người phụ trách xem cờ tại dòng lượt thi khi chấm bài.

## Phát hành và quay lại

1. Nghiệm thu trên môi trường tách khỏi dữ liệu thật. Chạy migration `0068_exam_fullscreen_events.sql` tại môi trường đó trước khi chạy web và thử gói giao diện Android.
2. Khi bản thử được duyệt, sao lưu và kiểm tra phiên bản migration của môi trường đích. Áp dụng migration trước khi phát hành web/PWA và đóng gói một phiên bản Android mới.
3. Khi cần quay lại, chọn deployment hoặc mã nguồn trước V4. Giữ migration và bản ghi sự kiện đã phát sinh. Nếu cần đảo thay đổi database, dùng migration tiếp theo đã kiểm tra.

Hai nhóm kiểm thử riêng nằm ở `tests/e2e/dashboard-v4-layout.spec.ts`, `tests/e2e/exam-room-v4.spec.ts` và `tests/exam-fullscreen.integration.test.ts`.

## Kết quả từng lượt và quyền xem lại

Migration 0069 tách điểm tổng của mỗi lượt khỏi chi tiết câu trả lời. Sau khi nộp, học viên thấy thẻ cho từng lượt với thời điểm bắt đầu, thời điểm nộp, thời gian làm và điểm đã được công bố. Nút **Xem lại** chỉ xuất hiện với các lượt máy chủ cho phép. Các lượt còn lại ghi **Không được xem lại**.

Admin hoặc mentor phụ trách chọn quyền này khi tạo đề và có thể cập nhật tại **Kỳ kiểm tra → Quyền xem lại**. Quyền áp dụng riêng cho từng lượt. Bài tự luận chờ chấm, điểm ẩn và lượt đang làm đều chưa mở xem lại. Khi mở chi tiết, ứng dụng kiểm tra lại quyền hiện hành. API và RPC chỉ trả câu trả lời của lượt đã được phép, gồm trường hợp đề chỉ có tự luận.

Migration 0070 áp dụng quy tắc chấm công theo từng ngày. Giữ bản ghi thiếu giờ ra của ngày trước và cho mở ca ngày tiếp theo khi đủ điều kiện. Giao diện phân biệt màu nút đang hoạt động và nút bị khóa, dùng giờ máy chủ để cập nhật ngày khi qua nửa đêm hoặc mở lại ứng dụng.


## Chấm công độc lập và đăng ký buổi

Từ migration 0071, chấm công và lịch tuần áp dụng theo tài khoản học viên đang hoạt động. Việc ghi danh, thời gian đợt và lưu trữ đợt không chặn chấm công. Buổi training/talkshow theo đợt có đăng ký và điểm danh riêng tại Lịch học. Xem [hướng dẫn đăng ký buổi](TRAINING_REGISTRATION.md).
