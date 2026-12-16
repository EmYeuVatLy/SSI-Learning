# Kiểm thử nghiệp vụ Android và bản vá 0.3.8

Bản debug 0.3.8, versionCode 10 dùng chung giao diện và backend với web. Checkpoint trước đợt sửa là 5e21bed4acabd8a03c146beda81335d6b17d3d30. Không có migration mới trong bản vá này.

## Các lỗi và cách xử lý

Lỗi tải tệp bài tập và checklist được bắt, hiển thị rõ và giữ phần nội dung đang nhập. Tệp chưa được Storage xác nhận hoàn tất sẽ chưa được gắn vào bài nộp. Tải tệp có deadline 120 giây. Khi nhà cung cấp tệp Android thiếu MIME hoặc trả về kiểu nhị phân chung, hệ thống suy ra MIME cho các đuôi tài liệu đã hỗ trợ. MIME cụ thể không được tự thay đổi. Server tiếp tục kiểm tra quyền, định dạng và dung lượng.

Bài tập khóa thao tác lưu, nộp, bỏ tệp và đóng cửa sổ khi đang gửi. Khi không xác định được kết quả ghi, giao diện giữ nội dung và cung cấp Kiểm tra trạng thái bài nộp. Thao tác này đọc lại workspace, không gửi lại POST. Chỉ sau khi kiểm tra thành công, người dùng mới thao tác tiếp. Phản hồi HTTP thành công nhưng thiếu JSON hợp lệ được xem là chưa xác nhận, tránh báo đã lưu khi máy chủ trả HTML hoặc dữ liệu bị cắt.

Mỗi phản hồi tải lại sau thao tác có số thứ tự. Phản hồi cũ không được ghi đè phản hồi mới đã áp dụng. Kiểm tra thêm tài khoản khởi tạo thao tác và tài khoản hiện hành trước khi áp dụng dữ liệu.

Nhập đề Word/Excel dùng multipart thực qua bridge Android. Chỉ POST vào đường dẫn nhập đề của khóa học được chấp nhận cho payload nhị phân, tối đa 2 MiB cả multipart. Cookie, Origin và CSRF tiếp tục được quản lý tại native bridge. Không nhận header Cookie, Authorization hay URL đích từ multipart. Không thay đổi CORS, RLS, CSP hoặc cơ chế xác thực.

Tải tệp private là thao tác đọc. Không tải lại workspace hoặc xóa dấu nháp chưa lưu khi mở tệp. Lỗi tải xuống được báo rõ, giữ nguyên phần đang nhập.

## Phạm vi bằng chứng

Unit kiểm tra byte multipart, Unicode trong tên tệp, giới hạn, đường dẫn và MIME. Android JUnit kiểm tra origin HTTPS cố định, loại phương thức và từ chối header chứa CR/LF. E2E web kiểm tra tải sai định dạng, mất mạng khi PUT, nội dung chưa lưu, lưu đồng thời, phản hồi thiếu JSON, mất phản hồi sau khi server ghi và đảo thứ tự workspace. Giữ kiểm thử hồi quy bài tập, lộ trình, quiz, phân quyền, PWA và mobile.

Nghiệp vụ Android chạy trên emulator SSI_QA_API37, serial emulator-5556, đã kiểm tra ro.kernel.qemu=1. Thử ghi danh ba module thuộc hai đợt, lưu trữ/thùng rác/khôi phục, bài tập, tệp private, chấm điểm 0, yêu cầu nộp lại, Word/Excel, quiz trắc nghiệm/tự luận, background/resume, cold reopen và lỗi mạng. Chọn tệp hệ thống được kiểm tra bằng Android DocumentsUI. Dữ liệu DOM và hộp thoại Android được thao tác bằng Playwright AndroidDevice theo tài liệu tại https://playwright.dev/docs/api/class-androiddevice.

Bằng chứng và registry riêng tư lưu tại .review/android-deep-*.json và .cache/android-deep. Registry chứa ID và trạng thái cần phục hồi. Mật khẩu kiểm thử chỉ nằm trong bộ nhớ hoặc tệp DPAPI của Windows profile operator. Không đưa registry, mật khẩu, signed URL, logcat thô, dữ liệu cá nhân hay APK vào Git.

Các bot cũ được kiểm tra theo metadata ssi-demo-team-v1 và ID đã ghi nhận. Bot kiểm thử được mở khóa, khôi phục tài khoản tạm thời. Dữ liệu nghiệp vụ có nhãn MÔ PHỎNG, nằm trong chương trình/đợt/khóa QA mới có mã riêng. Kết thúc phải phục hồi trạng thái khóa và ẩn ban đầu, thu hồi phiên thử, xóa đúng tài nguyên QA mới và byte Storage tương ứng. Không xóa lịch sử bot cũ hoặc thay đổi phân công mentor gốc.

## Phát hành và rollback

Chạy typecheck, unit, integration, Vercel adapter và E2E local có hosted guard. APK thực tế cần kiểm tra thêm trên emulator. Giữ checkpoint gốc, tạo tag Android mới trên source commit của APK, tải lại asset công khai để đối chiếu SHA-256 rồi deploy theo nhánh Production hiện có. Không cần nâng gói hoặc trả phí.

Rollback giao diện bằng deployment cũ hoặc commit revert mới. Giữ schema 0067 và dữ liệu. Không force-push, reset production, thay tag cũ hoặc restore database để đổi giao diện.

Emulator và browser giả lập chưa thay thế nghiệm thu trên Android/iPhone thật. Chưa phát hành store hoặc thử camera phần cứng. Người nhận cần biết rõ APK là bản debug nội bộ và môi trường nào đã chạy thực tế.
