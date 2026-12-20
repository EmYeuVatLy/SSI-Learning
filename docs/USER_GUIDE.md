# Hướng dẫn SSI Training

## 1. Bắt đầu

Mở `https://ssi-training.vercel.app` hoặc bản chạy trên máy tại `http://localhost:3000`, đăng nhập bằng username được cấp. Hai tài khoản ban đầu là `nhanvh.admin@ssi` và `kiennt.intern@ssi`. Hệ thống yêu cầu đổi mật khẩu khởi tạo một lần trước khi dùng nghiệp vụ. Sau đó, đổi mật khẩu khi cần tại **Hồ sơ & Mật khẩu** trong menu ảnh đại diện. Mật khẩu không được ghi trong tài liệu/Git.

Admin có trang `/quan-tri`; học viên có `/hoc-vien`. Vai trò lấy từ tài khoản thật. Nếu điền URL quản trị bằng tài khoản học viên, quyền vẫn bị kiểm tra ở API và database.

## 2. Admin chuẩn bị chương trình và học viên

Trong **Chương trình**, xem khung tham chiếu gồm 7 buổi đào tạo, 9 giai đoạn và 20 checklist. Phiên bản đã gắn vào đợt bị khóa; thay đổi chính sách bằng phiên bản tương lai. Lịch 90 phút/buổi và thời điểm tổ chức là mặc định thử, người phụ trách cần chốt trước khi áp dụng thực tế.

Khi tạo phiên bản chương trình mới, admin có thể chỉnh từng giai đoạn lộ trình (tuần bắt đầu/kết thúc, tên và kết quả cần đạt), thêm hoặc xóa giai đoạn. Phiên bản đang dùng và cấu hình SSI 01 gốc vẫn là mốc đối chiếu.

Trong **Khóa học & đợt**, tạo đợt có mã riêng, phiên bản chương trình, ngày và mentor nếu cần. Chọn thẻ đợt rồi dùng **Sửa thông tin đợt đang chọn** để đổi tên/ngày/trạng thái. Đợt đã phát sinh hồ sơ/khóa học giữ phiên bản chương trình cũ. Thêm mentor tại đây bổ sung phân công; thu hồi/phân công đầy đủ ở màn hình nhân sự.

Tạo khóa gắn với đợt, nhập ngưỡng điểm và tiêu chí học liệu/điểm danh/checklist. Thêm học liệu, liên kết, bài tập, quiz. Khóa tự nhận lịch mẫu từ phiên bản chương trình đã chọn. Đổi đợt của học viên bằng thao tác chuyển hồ sơ; không chuyển ngầm khóa học lịch sử sang đợt khác.

Trong cấu hình khóa, chọn checklist **20 bước minh chứng** hoặc **số bài tập đã nộp và được chấm**, rồi nhập số bài cần hoàn thành. Tab Checklist hiển thị tiến độ từng bài; admin/mentor chấm bài trong tab Đào tạo. Tab **Kỳ kiểm tra** tách riêng quiz. Khi tạo quiz, có thể nhập thủ công nhiều câu, chọn đáp án đúng, hoặc tải Word/Excel để xem trước và chỉnh từng câu trước khi lưu. Word dùng dòng `Câu 1.`, các lựa chọn `A.`, `B.` và dòng `Đáp án: A`; Excel dùng cột câu hỏi, A, B và đáp án. Tệp nhập không tự lưu thành đề nếu chưa bấm tạo.

**Sao chép đợt** tạo đợt và các khóa ở trạng thái nháp, gồm cấu trúc học liệu, bài tập, đề kiểm tra và lịch được dời theo ngày. Thành viên, bài nộp, điểm và lịch sử không sao chép; tệp học liệu riêng cần tải lại trước khi mở khóa.

Để chốt lịch thực tế, vào **Chấm bài & Điểm danh → Điểm danh buổi học**, chọn **Thêm buổi đào tạo** hoặc **Sửa lịch buổi…**. Nhập thời gian Việt Nam, địa điểm/liên kết và lý do. Học viên xem lịch đã lưu trong mục Lịch học. Nếu buổi đã điểm danh, giữ lịch gốc và tạo buổi bổ sung khi cần.

Trong **Nhân sự & ghi danh**, tạo tài khoản trước; tên đăng nhập có thể là định danh nội bộ hoặc Gmail cá nhân. Ghi danh nhiều tài khoản hoặc nhập danh sách/CSV. Một dòng không hợp lệ khiến cả lô bị từ chối; sửa danh sách rồi gửi lại. Ghi danh lại không nhân đôi hồ sơ/checklist.

Học viên quên mật khẩu: admin chọn **Đặt lại mật khẩu** ở dòng học viên, nhập mật khẩu mới và lý do. Ô **Yêu cầu học viên đổi mật khẩu sau khi đăng nhập** mặc định bật; bỏ tick để học viên dùng luôn mật khẩu được cấp. Các phiên cũ bị thu hồi sau khi đặt lại. Học viên có thể tự đổi mật khẩu tại **Hồ sơ & Mật khẩu**.

**Ẩn tài khoản** khóa đăng nhập và bỏ khỏi danh sách làm việc thường ngày nhưng giữ lịch sử. Bật **Xem tài khoản đã ẩn** để đối chiếu hoặc khôi phục; tài khoản khôi phục vẫn bị khóa cho tới khi admin chủ động mở lại. **Gỡ khỏi khóa học** chỉ đình chỉ ghi danh ở khóa đã chọn, không xóa tài khoản hay hồ sơ lịch sử.

Để loại học viên ngay từ khóa, admin vào **Khóa học & đợt → Học viên** ở dòng khóa trên máy tính, hoặc **Quản lý học viên** trong thẻ khóa trên điện thoại. Tìm theo tên, mã hoặc tài khoản, chọn **Loại khỏi khóa**, nhập lý do rồi bấm **Xác nhận loại khỏi khóa**. Danh sách và sĩ số cập nhật sau khi lưu; điểm, bài làm, hồ sơ thực tập và quyền học các khóa khác được giữ nguyên. Mentor và học viên không có quyền thực hiện thao tác này.

Quản lý vòng đời lưu riêng ngày nhận việc, bắt đầu đào tạo, bắt đầu lộ trình và ngày kết thúc. Tạm dừng/rút khỏi đợt đình chỉ quyền học tương ứng. Chuyển đợt tạo hồ sơ mới và giữ hồ sơ cũ; sau đó ghi danh vào khóa của đợt mới. Mốc đã dùng trong nhật ký/chấm công không được đổi để tính lại lịch sử.

## 3. Học viên học và nộp nội dung

Vào **Khóa học & thực tập → Vào học**. Tab **Đào tạo** có tài liệu, bài tập và lịch đào tạo; tab **Kỳ kiểm tra** có quiz. Có thể giữ các phân mục ở nhiều tab trình duyệt bằng Ctrl+nhấp chuột vào mục điều hướng. Tệp được tải vào kho riêng; chờ tải xong rồi nộp. Mỗi tệp tối đa 15 MB, định dạng PDF, Word, Excel, TXT, CSV, PNG hoặc JPG. Không tải video dài vào kho thử; dùng liên kết học liệu phù hợp.

Bài tập có lưu nháp, nộp bài, phản hồi và yêu cầu nộp lại. Đã nộp cần người phụ trách mở lại để sửa. Điểm trống khác 0; điểm ẩn không được đưa vào tổng để suy ngược. Quiz lưu câu trả lời trên máy chủ, giữ lượt đang làm khi tải lại; thời hạn và số lượt do máy chủ quyết định. Đóng trình duyệt không kéo dài giờ làm bài.

Nhật ký dùng tuần ISO dạng `YYYY-Www`. Hệ thống tính giai đoạn/hạn nộp theo hồ sơ và phiên bản, không dùng giai đoạn do học viên tự chọn làm kết quả chính thức. Nhập 0 khi thực tế bằng 0; để trống khi chưa có số liệu. Học viên có thể sửa bản nháp hoặc nhật ký được yêu cầu sửa/mở lại; bản đã gửi cần người duyệt trả về trước khi học viên sửa. KPI chỉ được công bố sau duyệt và đủ dữ liệu; trạng thái thiếu dữ liệu vẫn được giữ nguyên.

Checklist và việc mentor giao cần nội dung/minh chứng rồi gửi duyệt. Nếu được yêu cầu sửa, bổ sung và gửi lại. Tab **Lịch sử** đọc các sự kiện đã lưu từ database.

## 4. Mentor và quản lý

Mentor chỉ thấy đợt được phân công. Dùng **Chấm bài & Điểm danh** để chấm bài/quiz và xác nhận buổi học; dùng hàng đợi duyệt cho nhật ký/KPI, checklist, công việc và học bù. Ghi chú riêng của biên bản kèm cặp chỉ dành cho người có quyền; phần tóm tắt chia sẻ được học viên đọc.

Trong tab **Kèm cặp**, admin giao nhiệm vụ riêng cho mentor; mentor gửi báo cáo, admin duyệt hoặc yêu cầu sửa. KPI mentor hiển thị số việc được giao, số việc được duyệt mà báo cáo gửi đúng hạn, và số lần phản hồi/duyệt nhật ký hoặc checklist của khóa. Admin/mentor cũng có thể giao bài riêng cho từng học viên; học viên nộp báo cáo trong cùng tab. Tab **Hiện trạng** cho phép admin/mentor ghi nhận năng lực, giá trị gốc hoặc khoảng và nguồn quan sát cho từng học viên.

Admin vào **Khóa học & đợt → Mở khóa học → Nhật ký & KPI** để tạo nhật ký cho học viên đã ghi danh, nhập hoặc chỉnh nội dung/KPI thay học viên, và nhận xét/duyệt. Khi nhập thay phải ghi lý do; hành động và nội dung được lưu theo phiên bản. Bước nhập thay không tự duyệt nhật ký. Admin và mentor cũng có thể nhận xét/duyệt trong tab này hoặc tại **Nhật ký/KPI chờ duyệt**.

Học bù liên kết bản ghi vắng gốc với buổi/minh chứng thay thế. Khi duyệt, trạng thái gốc và lịch sử vắng được giữ, không tạo thêm một lượt chuyên cần cho cùng buổi gốc. Có thể yêu cầu bổ sung rồi học viên gửi lại.

Admin cấp/thu hồi phạm vi báo cáo cho tài khoản quản lý tại **Cấu hình & Audit**. Quản lý chỉ xem tổng hợp của đợt được giao. Bộ lọc ngày áp dụng cả màn hình và CSV. Báo cáo quá khứ dùng snapshot KPI; dữ liệu không đủ khả năng tái dựng được hiển thị trống kèm giải thích.

## 5. Chấm công và chống tự duyệt

Học viên bấm **Bắt đầu ca** khi có mặt, **Kết thúc ca** khi rời chi nhánh. Đây là giờ tự khai theo máy chủ Việt Nam; admin nhận thông báo và bản ghi ở trạng thái chờ duyệt. Dữ liệu được cập nhật khi chuyển mục và mỗi 15 giây khi trang đang mở; biểu mẫu đang nhập được giữ.

Admin mở **Bảng công & xác nhận**, lọc ngày/người/trạng thái, chọn **Xác nhận / Sửa**. Xác nhận giờ vào và ra riêng, nhập giờ thực tế, căn cứ đối chiếu và lý do rồi xác nhận lưu. Chưa checkout thì chưa được duyệt giờ ra. Chỉ bản có đủ xác nhận mới vào chỉ tiêu công đã duyệt.

Admin phải đối chiếu sự có mặt bằng căn cứ thực tế. Nút chấm công không tự chứng minh người đó đang ở chi nhánh. Hệ thống chặn tự duyệt, giờ tương lai/đảo thứ tự, tạo trùng và ghi đè phiên bản cũ; không có định vị GPS hoặc nhận diện khuôn mặt.

Nếu quên bấm, học viên gửi giải trình hoặc admin bổ sung có căn cứ. Lưu trữ bản thử cần lý do; khôi phục bị chặn nếu đã có bản mới cùng ngày. Không tự xóa lịch sử thật để thử lại.

## 6. Lộ trình, lịch và phân công

Trong **Khóa học & đợt**, dùng ba nút riêng **Thêm học liệu**, **Tạo bài nộp tệp** và **Tạo kỳ kiểm tra / tự luận**. Hạn đóng kỳ kiểm tra khác với thời lượng làm bài: đồng hồ thời lượng chỉ chạy sau khi học viên bắt đầu. Admin/mentor mở tab **Kỳ kiểm tra** để xem thử và chọn đáp án mà không tính lượt thi; có thể đổi hạn đóng tại danh sách đề. Khi kỳ kiểm tra đã đóng, học viên thấy ngày giờ đóng và cần người phụ trách gia hạn.

Admin mở tab **Lộ trình → Chỉnh lộ trình khóa** để đổi tuần, tên, yêu cầu bài nộp và thêm giai đoạn trực tiếp trong khóa. Giai đoạn đã có bài nộp được giữ để đối chiếu. Học viên mở từng giai đoạn, viết nội dung hoặc nộp tệp bất kỳ định dạng (tối đa 15 MB/tệp, 10 tệp/bài). Admin/mentor nhận xét, duyệt hoặc yêu cầu sửa tại cùng giai đoạn. Đây là bài thực hành lộ trình, không tự tạo trọng số trong bảng điểm. Checklist 20 bước được gom theo nhóm có thể mở/đóng; từng bước và cơ chế duyệt được giữ riêng.

Trong **Nhân sự & ghi danh**, phân công người phụ trách từ tài khoản **Admin hoặc Mentor**. Admin có thể chọn **Đổi vai trò** trên tài khoản học viên khi người đó kết thúc thực tập và trở thành mentor; hồ sơ cũ được giữ, phiên đăng nhập cũ được thu hồi. Sau đó phân công mentor vào đợt cần phụ trách.

Admin/mentor dùng **Lịch học & hoạt động → Thêm lịch / hoạt động** để công bố sự kiện cho học viên trong khóa. Học viên dùng **Lịch học → Thêm ghi chú cá nhân** để lưu kế hoạch riêng. Ghi chú cá nhân chỉ hiển thị cho chủ tài khoản. Bấm vào sự kiện để xem nội dung, địa điểm và xóa khi có quyền.

## 7. Thông báo và thao tác giao diện

Thông báo nộp bài ở góc trên bên phải; thông báo mật khẩu và kết thúc phiên ở góc trên bên trái. Mỗi thông báo tồn tại 5 giây, có biểu tượng xanh khi thành công và đỏ khi lỗi. Khi đổi mật khẩu thành công, hệ thống báo thành công trong 5 giây, tiếp đó báo phiên kết thúc trong 5 giây rồi mới chuyển về đăng nhập. Phiên hết hạn hoặc bị thu hồi cũng hiển thị thông báo trước khi chuyển trang. Nút thu gọn/mở rộng nằm cuối thanh bên; thông tin tài khoản và đăng xuất nằm trong menu ảnh đại diện ở góc trên.

Nộp bài tập cần cả **Nội dung bài làm / Ghi chú nộp bài** và **Tệp đính kèm**. Lưu nháp vẫn cho phép bổ sung từng phần; trạng thái hiển thị **Đang lưu nháp**. Nộp xong hiển thị **Chờ chấm bài** màu vàng nhạt. Bài đã nộp cần người phụ trách yêu cầu nộp lại trước khi sửa.

Trong tab Đào tạo, chọn **+ Tạo diễn đàn** để mở hộp soạn tiêu đề và nội dung. Thanh định dạng hỗ trợ đậm, nghiêng, gạch chân, danh sách và liên kết; phần xem trước cho biết nội dung sẽ hiển thị sau khi đăng.

Mỗi kỳ kiểm tra có thời điểm mở và đóng. Học viên thấy khoảng thời gian tham gia trước khi bắt đầu; chưa đến giờ mở thì không mất lượt. Bấm bắt đầu sẽ yêu cầu trình duyệt chuyển sang toàn màn hình. Nếu trình duyệt từ chối, bài vẫn chạy bình thường; thời gian luôn do máy chủ kiểm soát.

Lịch có ngày 1/1 hằng năm. Admin chọn **Thêm ngày nghỉ** để công bố lịch nghỉ của đơn vị theo khoảng ngày; các ô ngày nghỉ có nền đỏ nhạt. Khoảng Tết âm lịch cần nhập theo lịch nghỉ đã chốt, không tự suy ra từ ngày âm lịch. Thông tin nghỉ chỉ đánh dấu lịch, không tự thay đổi kết quả chấm công.

## 8. Khi gặp lỗi

Thông báo phiên bản cũ: tải lại bản ghi rồi đối chiếu trước khi lưu. Không thấy khóa: kiểm tra ghi danh, trạng thái hồ sơ và quyền mentor. Không mở được tệp: kiểm tra đã tải hoàn tất và còn quyền với bài/khóa. Google chưa bật: dùng username/mật khẩu được cấp; chỉ bật Gmail sau khi admin liên kết và cấu hình OAuth thật.
