# Báo cáo rà soát SSI Training

## 1. Đánh giá hiện trạng

SSI Training hiện có một bản website fullstack chạy thử trên máy phát triển, phục vụ quản lý thực tập sinh và học việc tại chi nhánh. Giao diện học viên và quản trị dùng chung hệ thống tài khoản, API, database và kho tệp thật. Vai trò không được đổi bằng nút giả lập; dữ liệu công, điểm, bài nộp, nhật ký và minh chứng được lưu phía server.

Bản này được phát triển từ mã khởi tạo trong một dự án AI Studio riêng, sau đó rà soát và chỉnh sửa tại local. Bản Moodle và demo AI Studio đã xuất bản trước đó vẫn được giữ riêng. Chưa có cơ sở để xem URL demo cũ là bản fullstack đã kết nối cloud.

## 2. Những phần đã có

| Phân hệ | Hiện trạng và ý nghĩa sử dụng |
|---|---|
| Tài khoản/phân quyền | Admin tạo tài khoản trước, học viên đổi mật khẩu lần đầu; admin/mentor/manager/learner có phạm vi khác nhau, API và RLS cùng kiểm tra |
| Đợt và hồ sơ | Tạo/sửa đợt, ghi danh lô, mốc thực tập/đào tạo/lộ trình, trạng thái vòng đời, chuyển đợt giữ hồ sơ cũ |
| Khóa học | Nhóm nội dung, học liệu/tệp/liên kết, bài tập, quiz, lịch đào tạo và tiêu chí hoàn thành |
| Bài tập/điểm | Nộp tệp, nháp/nộp/nộp lại, chấm điểm và phản hồi, lưu revision; phân biệt chưa chấm với 0 điểm; che điểm ẩn |
| Đào tạo/thực hành | Điểm danh, học bù có liên kết gốc, checklist, nhật ký tuần, KPI theo phiên bản chương trình, kèm cặp và hiện trạng |
| Chấm công | Giờ tự khai tách khỏi giờ xác nhận, thông báo admin, đối chiếu vào/ra riêng, căn cứ/lý do, chống trùng và ghi đè dữ liệu cũ |
| Báo cáo/vận hành | Tổng hợp theo phạm vi, CSV theo bộ lọc, snapshot KPI, lịch sử, nhắc hạn theo máy chủ và backup/restore |

Giao diện đã chuyển sang Be Vietnam Pro, tách phần việc theo vai trò và nhóm chức năng. Các trang quản trị lớn được chia tải khi cần; gói JavaScript ban đầu giảm từ khoảng 706 KB xuống khoảng 375 KB trước gzip. Đây là thay đổi để giảm tải đầu trang, không phải cam kết hiệu năng trên mọi máy hoặc đường truyền.

## 3. Các lỗi đã xử lý trong đợt rà soát

Luồng tạo/lưu đợt và mở khóa học đã được kiểm tra bằng trình duyệt. Phân công mentor trước đây dùng upsert không khớp unique index; đã chuyển sang thủ tục có giao dịch. Các chỗ dùng sai tên cột giữa mã sinh và database ở học liệu, công việc mentor và lịch sử điểm đã được sửa; server và bộ ánh xạ frontend hiện được kiểm tra kiểu theo schema database.

Luồng nộp lại bài tập được sửa để xóa trạng thái điểm cũ ở bản mới trong khi giữ revision trước. Tệp tải lên cần có quyền đúng đối tượng, tải hoàn tất và khớp dung lượng/định dạng thực tế trước khi nộp. Điểm ẩn được chặn ở cả dữ liệu chính lẫn lịch sử bài nộp. Thu hồi session và phân công được kiểm tra lại khi truy cập.

Chấm công đã được bổ sung cập nhật giữa hai tài khoản, xác nhận giờ vào/ra độc lập, không duyệt checkout chưa tồn tại và chặn thao tác trên revision cũ. Trường hợp vào/ra trong cùng một phút cũng được xử lý nhất quán với độ chính xác HH:mm. Lịch sử dùng giờ ca đã ghi trong bản ghi, giữ nguyên dữ liệu tự khai để đối soát.

Trong bài đo với 100 tài khoản, bản đầu xuất hiện timeout khi nhiều học viên tải đồng thời. Nguyên nhân là truy vấn phải quét checklist của toàn đợt rồi mới kiểm tra quyền từng dòng. Đã thêm lọc theo chủ sở hữu và chỉ mục, giữ RLS, sau đó đo lại đạt kết quả ở mục tiếp theo.

## 4. Bằng chứng kiểm tra

| Kiểm tra | Kết quả đã xác minh |
|---|---|
| TypeScript/build | Typecheck và Vite build qua |
| Unit | 16 kiểm thử qua: điểm/KPI, tuần ISO, thời gian công, xáo trộn ổn định theo lượt và không hoàn thành khóa khi chưa có điểm chốt |
| Integration | 24 kiểm thử qua trên Supabase Auth, PostgreSQL và Storage thật |
| Trình duyệt | 4 kịch bản qua với hai context độc lập: tạo đợt/khóa và mở khóa; chấm công/xác nhận; tải tệp/nộp bài/chấm 0/xem lại; admin thêm/sửa lịch và học viên xem lịch |
| Tương thích Vercel | 3 kiểm thử entry point qua: Auth thật, routing API/query, cookie Secure và CSRF/no-store; chưa phải kiểm thử một URL đã deploy lên Vercel |
| Cron database | pg_cron thật đã chốt quiz hết giờ mà không có trình duyệt, lịch thường 5 phút; hàm bảo trì riêng bị chặn với role học viên |
| Quy mô dữ liệu | Lần đo cuối: 100 học viên, 2.000 checklist; 100 lượt tải workspace, đồng thời tối đa 10; 0 lỗi, p50 1.005 ms, p95 1.646 ms; admin đọc đủ 2.000 dòng trong khoảng 1.466 ms |
| Cài mới | Áp dụng đủ 42 migration trong Supabase lab riêng, rồi thử Auth, RLS, Storage, bài nộp và chấm điểm thành công |
| Phục hồi | Đối chiếu 79 bảng public/Auth và checksum tệp, khởi động lại rồi đăng nhập/đọc tệp riêng thành công; bản nguồn giữ nguyên |
| Dependency runtime | Lần `npm audit --omit=dev` này không phát hiện cảnh báo lỗ hổng dependency runtime |

Các con số tải là đo trên Docker local; chưa phải kết quả 100 người đồng thời trên Supabase/hosting Free. Bộ kiểm thử tạo dữ liệu QA riêng và dọn đúng phạm vi; không dùng điểm hoặc công giả cho tài khoản người dùng thật.

## 5. Những việc còn cần trước vận hành

| Ưu tiên | Việc cần hoàn tất | Điều kiện nghiệm thu |
|---|---|---|
| P0 | Kết nối dự án Supabase thử và hosting, đưa lên URL HTTPS | Chạy lại các luồng với hai tài khoản ở môi trường online, xác minh cookies và cấu hình secrets |
| P0 | Bật Google OAuth thật cho Gmail cá nhân | Gmail được duyệt đăng nhập được, email chưa duyệt/khóa bị từ chối; không phát sinh tài khoản tự do |
| P0 | Chủ chương trình chốt chính sách tham chiếu | Xác nhận lịch đào tạo, giai đoạn/mục tiêu KPI và tiêu chí hoàn thành trước khi giao người học |
| P0 | Nghiệm thu nghiệp vụ tại chi nhánh | Admin đối chiếu sự có mặt, giờ vào/ra và căn cứ thực tế; học viên hoàn thành một vòng học/nộp/duyệt |
| P1 | Kiểm tra giới hạn gói Free và backup cloud | Đo CPU/độ trễ, số request và storage/egress; sao lưu cả Auth/database lẫn nội dung tệp và thử phục hồi |
| P1 | Bổ sung nội dung đào tạo chính thức và hướng dẫn nội bộ | Học liệu, bài tập, rubric, lịch và người phụ trách được duyệt; không dùng dữ liệu khách hàng thật để thử |
| P2 | Mở rộng theo feedback sau dùng thử | Ngân hàng câu hỏi nâng cao, xuất lịch sang ứng dụng ngoài, bộ lọc/lịch sử chi tiết hơn theo nhu cầu thực tế |

Mức sẵn sàng hiện tại là bản local có thể dùng để nghiệm thu luồng chính. Kế hoạch tiếp theo là tạo bản thử online miễn phí và kiểm tra lại các giới hạn thực tế; chưa bàn giao cho nhân sự thật hoặc tuyên bố vận hành chính thức.
