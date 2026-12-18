# Lịch đi làm và đăng ký lịch

## Chấm công theo tài khoản từ migration 0071

Chấm công hằng ngày dành cho tài khoản học viên đang hoạt động, kể cả khi chưa ghi danh khóa học hoặc đợt thực tập. Thời gian, trạng thái và việc lưu trữ của đợt học không chặn chấm công. Ca mới dùng cấu hình ca chung và không gắn đợt. Bản ghi cũ tiếp tục giữ tham chiếu và lịch sử ban đầu.

Lịch tuần đã được duyệt áp dụng theo tài khoản. Đề xuất lịch và ngoại lệ mới có thể gửi khi chưa có hồ sơ thực tập. Admin duyệt mọi tài khoản. Mentor chỉ xem và duyệt các học viên đang thuộc đợt được phân công. Học viên chưa có đợt gửi admin duyệt. Lịch mặc định thứ 2–6, ngày nghỉ công bố và ngoại lệ theo ngày được duyệt vẫn được kiểm tra tại database. Không tự xác nhận công.

Training/talkshow dùng đăng ký và điểm danh riêng. Kết quả điểm danh buổi không tự tạo giờ công hằng ngày.

- Mặc định: thứ 2 đến thứ 6, dùng ngày Việt Nam UTC+7.
- Từ migration 0070, ngày mới tự mở lại thao tác bắt đầu ca theo 00:00 Việt Nam. Ca cũ thiếu giờ ra được giữ trong lịch sử và không chặn chấm công ngày tiếp theo. Lịch làm việc và ngày nghỉ vẫn được kiểm tra cho ngày mới. Một ngày vẫn chỉ có một bản ghi đang hoạt động.
- Học viên vào **Chấm công → Đăng ký lịch đi làm**, chọn các thứ cố định, ngày bắt đầu và ghi chú. Một học viên chỉ có một đề xuất lịch chờ duyệt; có thể rút để gửi lại.
- **Bảng công & xác nhận → Duyệt lịch đi làm** hiển thị lượt chọn theo thứ và các đề xuất. Admin hoặc mentor được phân công cho đợt có thể duyệt/từ chối. Từ chối cần lý do; học viên nhận thông báo và thấy phản hồi. Mentor bị thu hồi phân công mất quyền ngay. Không được tự duyệt.
- Khi chưa duyệt, tiếp tục dùng lịch hiện có hoặc mặc định. Thứ 7/Chủ nhật chỉ trở thành ngày đi làm khi lịch có các ngày này được duyệt.
- Lịch mới áp dụng từ ngày đề xuất hoặc ngày duyệt, lấy ngày đến sau. Lịch tương lai không đổi lịch hiện tại. Trong nhiều lịch được duyệt, dùng ngày hiệu lực gần nhất không vượt ngày cần xem; nếu cùng ngày, dùng lần duyệt mới nhất. Không thay đổi các ngày đã qua.
- Ngày ngoài lịch không được tạo bản ghi chấm công, kể cả gọi trực tiếp database. Ca đã mở vẫn được kết thúc nếu lịch đổi trong ngày. Duyệt lịch không thay cho xác nhận giờ vào/ra.
- Lịch cá nhân được hiển thị trên lịch tháng bằng nhãn **Đi làm / Nghỉ theo lịch**. Điểm danh buổi đào tạo là nghiệp vụ riêng.

## Lịch sử quy tắc trước migration 0071

Các quy tắc về thời gian hồ sơ trong phần này áp dụng cho phiên bản trước. Migration 0071 thay bằng chấm công theo tài khoản.

### Nghiệm thu 13/12/2026 (migration 0056–0058)

Ngày đi làm hợp lệ phải trong giao của ngày thực tập hồ sơ và ngày đợt; hồ sơ current/đang tham gia và tài khoản active. `end_date` hồ sơ rỗng dùng ngày kết thúc đợt. Kiểm tra ở database khi tạo cả ca thường và bổ sung. Ca đã mở được kết thúc, không xóa hay viết lại lịch sử.

Thứ tự ưu tiên: **ngoại lệ theo ngày đã duyệt → ngày nghỉ admin công bố → lịch tuần cá nhân đã duyệt/mặc định thứ 2–6**. Duyệt tuần có thứ 7/Chủ nhật không tự cho phép chấm công vào ngày nghỉ công bố. Học viên gửi ngày và lý do tại Chấm công; admin hoặc mentor đang phụ trách đợt duyệt/từ chối, không tự duyệt, không duyệt ngược ngày. Revision và khóa giao dịch chặn hai người ghi đè quyết định. Lịch tháng và trang chấm công cùng áp dụng quy tắc này.

Mentor hiện hành xác nhận giờ công thuộc đợt phụ trách qua RPC có kiểm tra scope, self-approval, revision và audit. Bổ sung, sửa, lưu trữ/khôi phục công vẫn chỉ admin. Xem kết quả kiểm thử mới trong [READINESS_RELEASE.md](READINESS_RELEASE.md).

## Lịch sử bảo trì dữ liệu chấm công

Người dùng đã xác nhận ngày 13/12/2026: xóa toàn bộ dữ liệu chấm công hiện có của tất cả học viên. Thao tác này không nằm trong migration hay quy trình build và không tự chạy khi triển khai lại.

`scripts/reset-attendance.ts --execute` nhắm đúng dự án `ssi-training-pilot` (`faednefckmaiitumokki`). Script lưu bản sao cục bộ trong `.cache/attendance-resets/<timestamp>/attendance-backup.json` trước khi xóa. Thư mục này bị Git bỏ qua. Sau đó script khóa bảng, kiểm tra tập ID vẫn khớp bản sao, rồi xóa trong một giao dịch: bản ghi công, yêu cầu điều chỉnh và audit chấm công phụ thuộc; thông báo và audit hệ thống liên quan. Nếu có bản ghi mới xuất hiện sau khi sao lưu, giao dịch dừng mà không xóa.

Giữ một sự kiện hệ thống tổng hợp số bản ghi đã xóa. Không xóa tài khoản, khóa học, nhật ký/KPI, bài nộp hoặc điểm danh buổi đào tạo.

Kết quả thực hiện ngày 13/12/2026: đã sao lưu và xóa 2 bản ghi công, 1 yêu cầu điều chỉnh, 7 dòng audit chấm công cùng thông báo/audit hệ thống liên quan. Kiểm tra sau thao tác: cả 3 bảng nghiệp vụ còn 0 dòng. Bản sao riêng tư: `.cache/attendance-resets/2026-12-12T19-05-39-028Z/attendance-backup.json` (tên thư mục dùng UTC).

## Kiểm tra

Migration `0055_work_schedule_approval.sql` có RLS cho học viên/admin/mentor, không cho client ghi trực tiếp bảng đề xuất. Các RPC xác thực người gửi, đợt đang hoạt động, ngày hiệu lực, quyền duyệt và revision. Kiểm thử integration bao gồm mặc định thứ 2–thứ 6, đề xuất chưa duyệt, sửa trái phép, phạm vi mentor, thu hồi phân công, lịch tương lai, tự duyệt và duyệt đồng thời. Fixture kiểm thử có lịch riêng đã duyệt để bài chấm công chạy được cuối tuần; người dùng production vẫn nhận mặc định thứ 2–thứ 6.

Typecheck/build, 18 unit test, 41 integration test, 3 kiểm thử Vercel và 19 kịch bản giao diện đã qua. Cài mới áp dụng đủ 55 migration và kiểm tra Auth/RLS/storage thành công.
