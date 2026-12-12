# Hướng dẫn SSI Training

## 1. Bắt đầu

Mở `https://ssi-training.vercel.app` hoặc bản chạy trên máy tại `http://localhost:3000`, đăng nhập bằng username được cấp. Hai tài khoản ban đầu là `nhanvh.admin@ssi` và `kiennt.intern@ssi`. Hệ thống yêu cầu đổi mật khẩu khởi tạo một lần trước khi dùng nghiệp vụ. Sau đó, đổi mật khẩu khi cần tại **Hồ sơ & Mật khẩu** trong menu ảnh đại diện. Mật khẩu không được ghi trong tài liệu/Git.

Admin có trang `/quan-tri`; học viên có `/hoc-vien`. Vai trò lấy từ tài khoản thật. Nếu điền URL quản trị bằng tài khoản học viên, quyền vẫn bị kiểm tra ở API và database.

## 2. Admin chuẩn bị chương trình và học viên

Trong **Chương trình**, xem khung tham chiếu gồm 7 buổi đào tạo, 9 giai đoạn và 20 checklist. Phiên bản đã gắn vào đợt bị khóa; thay đổi chính sách bằng phiên bản tương lai. Lịch 90 phút/buổi và thời điểm tổ chức là mặc định thử, người phụ trách cần chốt trước khi áp dụng thực tế.

Trong **Khóa học & đợt**, tạo đợt có mã riêng, phiên bản chương trình, ngày và mentor nếu cần. Chọn thẻ đợt rồi dùng **Sửa thông tin đợt đang chọn** để đổi tên/ngày/trạng thái. Đợt đã phát sinh hồ sơ/khóa học giữ phiên bản chương trình cũ. Thêm mentor tại đây bổ sung phân công; thu hồi/phân công đầy đủ ở màn hình nhân sự.

Tạo khóa gắn với đợt, nhập ngưỡng điểm và tiêu chí học liệu/điểm danh/checklist. Thêm học liệu, liên kết, bài tập, quiz. Khóa tự nhận lịch mẫu từ phiên bản chương trình đã chọn. Đổi đợt của học viên bằng thao tác chuyển hồ sơ; không chuyển ngầm khóa học lịch sử sang đợt khác.

Để chốt lịch thực tế, vào **Chấm bài & Điểm danh → Điểm danh buổi học**, chọn **Thêm buổi đào tạo** hoặc **Sửa lịch buổi…**. Nhập thời gian Việt Nam, địa điểm/liên kết và lý do. Học viên xem lịch đã lưu trong mục Lịch học. Nếu buổi đã điểm danh, giữ lịch gốc và tạo buổi bổ sung khi cần.

Trong **Nhân sự & ghi danh**, tạo tài khoản trước; tên đăng nhập có thể là định danh nội bộ hoặc Gmail cá nhân. Ghi danh nhiều tài khoản hoặc nhập danh sách/CSV. Một dòng không hợp lệ khiến cả lô bị từ chối; sửa danh sách rồi gửi lại. Ghi danh lại không nhân đôi hồ sơ/checklist.

Quản lý vòng đời lưu riêng ngày nhận việc, bắt đầu đào tạo, bắt đầu lộ trình và ngày kết thúc. Tạm dừng/rút khỏi đợt đình chỉ quyền học tương ứng. Chuyển đợt tạo hồ sơ mới và giữ hồ sơ cũ; sau đó ghi danh vào khóa của đợt mới. Mốc đã dùng trong nhật ký/chấm công không được đổi để tính lại lịch sử.

## 3. Học viên học và nộp nội dung

Vào **Khóa học & thực tập → Vào học**. Tab **Đào tạo** có tài liệu, bài tập, quiz và lịch đào tạo. Tệp được tải vào kho riêng; chờ tải xong rồi nộp. Mỗi tệp tối đa 15 MB, định dạng PDF, Word, Excel, TXT, CSV, PNG hoặc JPG. Không tải video dài vào kho thử; dùng liên kết học liệu phù hợp.

Bài tập có lưu nháp, nộp bài, phản hồi và yêu cầu nộp lại. Đã nộp cần người phụ trách mở lại để sửa. Điểm trống khác 0; điểm ẩn không được đưa vào tổng để suy ngược. Quiz lưu câu trả lời trên máy chủ, giữ lượt đang làm khi tải lại; thời hạn và số lượt do máy chủ quyết định. Đóng trình duyệt không kéo dài giờ làm bài.

Nhật ký dùng tuần ISO dạng `YYYY-Www`. Hệ thống tính giai đoạn/hạn nộp theo hồ sơ và phiên bản, không dùng giai đoạn do học viên tự chọn làm kết quả chính thức. Nhập 0 khi thực tế bằng 0; để trống khi chưa có số liệu. Học viên có thể sửa bản nháp hoặc nhật ký được yêu cầu sửa/mở lại; bản đã gửi cần người duyệt trả về trước khi học viên sửa. KPI chỉ được công bố sau duyệt và đủ dữ liệu; trạng thái thiếu dữ liệu vẫn được giữ nguyên.

Checklist và việc mentor giao cần nội dung/minh chứng rồi gửi duyệt. Nếu được yêu cầu sửa, bổ sung và gửi lại. Tab **Lịch sử** đọc các sự kiện đã lưu từ database.

## 4. Mentor và quản lý

Mentor chỉ thấy đợt được phân công. Dùng **Chấm bài & Điểm danh** để chấm bài/quiz và xác nhận buổi học; dùng hàng đợi duyệt cho nhật ký/KPI, checklist, công việc và học bù. Ghi chú riêng của biên bản kèm cặp chỉ dành cho người có quyền; phần tóm tắt chia sẻ được học viên đọc.

Admin vào **Khóa học & đợt → Mở khóa học → Nhật ký & KPI** để tạo nhật ký cho học viên đã ghi danh, nhập hoặc chỉnh nội dung/KPI thay học viên, và nhận xét/duyệt. Khi nhập thay phải ghi lý do; hành động và nội dung được lưu theo phiên bản. Bước nhập thay không tự duyệt nhật ký. Admin và mentor cũng có thể nhận xét/duyệt trong tab này hoặc tại **Nhật ký/KPI chờ duyệt**.

Học bù liên kết bản ghi vắng gốc với buổi/minh chứng thay thế. Khi duyệt, trạng thái gốc và lịch sử vắng được giữ, không tạo thêm một lượt chuyên cần cho cùng buổi gốc. Có thể yêu cầu bổ sung rồi học viên gửi lại.

Admin cấp/thu hồi phạm vi báo cáo cho tài khoản quản lý tại **Cấu hình & Audit**. Quản lý chỉ xem tổng hợp của đợt được giao. Bộ lọc ngày áp dụng cả màn hình và CSV. Báo cáo quá khứ dùng snapshot KPI; dữ liệu không đủ khả năng tái dựng được hiển thị trống kèm giải thích.

## 5. Chấm công và chống tự duyệt

Học viên bấm **Bắt đầu ca** khi có mặt, **Kết thúc ca** khi rời chi nhánh. Đây là giờ tự khai theo máy chủ Việt Nam; admin nhận thông báo và bản ghi ở trạng thái chờ duyệt. Dữ liệu được cập nhật khi chuyển mục và mỗi 15 giây khi trang đang mở; biểu mẫu đang nhập được giữ.

Admin mở **Bảng công & xác nhận**, lọc ngày/người/trạng thái, chọn **Xác nhận / Sửa**. Xác nhận giờ vào và ra riêng, nhập giờ thực tế, căn cứ đối chiếu và lý do rồi xác nhận lưu. Chưa checkout thì chưa được duyệt giờ ra. Chỉ bản có đủ xác nhận mới vào chỉ tiêu công đã duyệt.

Admin phải đối chiếu sự có mặt bằng căn cứ thực tế. Nút chấm công không tự chứng minh người đó đang ở chi nhánh. Hệ thống chặn tự duyệt, giờ tương lai/đảo thứ tự, tạo trùng và ghi đè phiên bản cũ; không có định vị GPS hoặc nhận diện khuôn mặt.

Nếu quên bấm, học viên gửi giải trình hoặc admin bổ sung có căn cứ. Lưu trữ bản thử cần lý do; khôi phục bị chặn nếu đã có bản mới cùng ngày. Không tự xóa lịch sử thật để thử lại.

## 6. Khi gặp lỗi

Thông báo phiên bản cũ: tải lại bản ghi rồi đối chiếu trước khi lưu. Không thấy khóa: kiểm tra ghi danh, trạng thái hồ sơ và quyền mentor. Không mở được tệp: kiểm tra đã tải hoàn tất và còn quyền với bài/khóa. Google chưa bật: dùng username/mật khẩu được cấp; chỉ bật Gmail sau khi admin liên kết và cấu hình OAuth thật.
