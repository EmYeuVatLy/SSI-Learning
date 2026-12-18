Bạn là kỹ sư fullstack phụ trách xây dựng SSI Training — hệ thống đào tạo, quản lý thực tập và học việc cho một chi nhánh SSI, quy mô ban đầu khoảng 100 người.

Hãy xây dựng một WEBSITE DESKTOP CÓ THỂ SỬ DỤNG THẬT, có frontend, backend, database, xác thực, phân quyền, lưu tệp và kiểm thử. Không chỉ làm giao diện minh họa hoặc ứng dụng lưu dữ liệu trong trình duyệt.

==================================================
1. BỐI CẢNH VÀ MỤC TIÊU
==================================================

Đối tượng sử dụng:
- Thực tập sinh và học việc.
- Người đào tạo/mentor.
- Quản trị đào tạo.
- Quản lý được phân quyền xem báo cáo tổng hợp.

Không xây dựng hệ thống chấm công và tiền lương cho toàn bộ nhân viên chính thức SSI.

Hệ thống phải đáp ứng:
- Đào tạo hội nhập và chuyên môn.
- Giao khóa học và quản lý thành viên.
- Học tài liệu, làm bài tập, nộp bài, làm bài kiểm tra.
- Điểm danh buổi đào tạo và học bù.
- Chấm công vào/ra ca, có xác nhận của admin.
- Nhật ký thực tập, lộ trình, checklist, KPI và kèm cặp.
- Dashboard, thông báo, lịch, báo cáo và lịch sử thay đổi.

Mã nguồn tham chiếu nghiệp vụ:
https://github.com/EmYeuVatLy/SSI-Learning

Đọc đặc biệt:
- local_ssi/classes/local/policy.php
- local_ssi/classes/local/service.php
- local_ssi/classes/local/learning.php
- local_ssi/clocklib.php
- local_ssi/clockadminlib.php
- docs/REFERENCE-MAP.md
- docs/INTERNSHIP-USER-GUIDE.md
- docs/FEEDBACK2-2026-12-11.md

Bản AI Studio hiện tại đã có giao diện SSI Training. Có thể kế thừa thiết kế và component phù hợp, nhưng phải thay DemoAdapter bằng backend và database thật.

Backend Moodle hiện có là PHP/PostgreSQL. Các đường dẫn PHP của Moodle không phải JSON API và không thể mặc định chạy trực tiếp trên Vercel hoặc Cloudflare Workers.

Đối với bản website fullstack này:
- Xây dựng backend TypeScript và schema database đầy đủ theo nghiệp vụ tham chiếu.
- Giữ nguyên bản Moodle local để đối chiếu và dự phòng.
- Không ghi đè database Moodle, không tự chuyển dữ liệu thật.
- Làm trong thư mục/nhánh riêng, ví dụ ssi-training-web.
- Mọi thay đổi mô hình nghiệp vụ so với bản tham chiếu phải được ghi rõ.

==================================================
2. KIẾN TRÚC KỸ THUẬT
==================================================

Kiến trúc ưu tiên:
- Frontend: React + TypeScript + Vite.
- Routing thật cho các trang, hỗ trợ mở trực tiếp URL và refresh.
- Backend: TypeScript, có thể dùng Hono để chia sẻ phần xử lý giữa môi trường Node.js khi phát triển và Cloudflare Workers khi triển khai.
- Database: PostgreSQL trên Supabase.
- Xác thực: Supabase Auth kết hợp lớp backend cho đăng nhập bằng tên tài khoản.
- Lưu tệp: private buckets trên Supabase Storage.
- Migration, ràng buộc database và Row Level Security phải được viết đầy đủ.
- Frontend/API ưu tiên Cloudflare Workers với static assets.
- Có thể hỗ trợ Vercel như phương án triển khai khác khi gói sử dụng phù hợp và được chủ dự án chấp thuận.

Không bắt buộc sử dụng Gemini API để vận hành LMS.
Không thêm AI chatbot, sinh ảnh, sinh video hoặc dịch vụ AI tính phí nếu không được yêu cầu.

Yêu cầu bắt buộc:
- Dữ liệu nghiệp vụ phải lưu trong database chung.
- Tệp phải lưu vào storage thật.
- Không dùng localStorage hoặc biến trong bộ nhớ làm nguồn dữ liệu chính.
- Có thể lưu lựa chọn giao diện không nhạy cảm trong trình duyệt.
- Backend chưa cấu hình phải báo rõ lỗi cấu hình; không tự chuyển sang dữ liệu giả rồi thông báo thành công.
- Không đưa service-role key, database password hoặc secret vào frontend, biến VITE_*, GitHub hay log.
- API thông thường phải chạy với quyền người dùng đã xác thực; không dùng service-role để bỏ qua toàn bộ RLS.

Cung cấp:
- .env.example chỉ có tên biến và placeholder.
- Lockfile dependency.
- Script kiểm tra cấu hình môi trường.
- Hướng dẫn chạy local, migration, seed và triển khai.
- Cấu hình triển khai tương ứng với nền tảng đã chọn.

==================================================
3. TÀI KHOẢN VÀ ĐĂNG NHẬP THẬT
==================================================

Tạo hai tài khoản bootstrap:

Admin:
- Tên đăng nhập: [SEED_ADMIN_USERNAME]
- Mật khẩu khởi tạo: [SEED_PASSWORD_FROM_ENV]
- Vai trò: admin

Người học:
- Tên đăng nhập: [SEED_LEARNER_USERNAME]
- Mật khẩu khởi tạo: [SEED_PASSWORD_FROM_ENV]
- Vai trò: learner

Hai chuỗi @ssi là TÊN ĐĂNG NHẬP, không phải địa chỉ Gmail.

Yêu cầu:
- Ô đăng nhập phải chấp nhận username, không ép người dùng nhập email có tên miền đầy đủ.
- Nếu nhà cung cấp Auth yêu cầu email, xây dựng ánh xạ username sang identity kỹ thuật ở backend.
- Bảng ánh xạ identity không được công khai cho frontend hoặc người học.
- Không gửi email tới các tên đăng nhập @ssi.
- Không tự bịa địa chỉ Gmail thật.
- Mật khẩu phải do nhà cung cấp Auth băm và xác minh an toàn.
- Script bootstrap đọc mật khẩu từ biến môi trường; không hardcode vào mã nguồn.
- Chạy lại seed không tạo trùng hoặc đặt lại mật khẩu người dùng đã đổi.
- Không có dropdown đổi vai trò trong bản sử dụng thật.
- Không cho tự đăng ký công khai.
- Admin tạo tài khoản trước, sau đó mới giao khóa/đợt.
- Có khóa/mở tài khoản, đổi mật khẩu và đặt lại mật khẩu bởi admin.
- Khi tài khoản bị khóa hoặc thu hồi quyền, API phải từ chối truy cập tương ứng.
- Trước khi sử dụng dữ liệu nhân sự thật, hỗ trợ thay mật khẩu khởi tạo.

Google OAuth:
- Chuẩn bị khả năng đăng nhập bằng Gmail cá nhân.
- Chỉ tài khoản Gmail đã được admin phê duyệt mới được truy cập.
- Không tự cấp quyền admin hoặc ghi danh chỉ vì đăng nhập Google thành công.
- Không tự liên kết identity chỉ dựa vào một email do frontend gửi lên.
- Cần xác minh identity từ Google và quy trình liên kết an toàn.
- Khi chưa cấu hình OAuth thật, ẩn hoặc giải thích nút Google; không giả lập thành công.

Phiên đăng nhập:
- Backend xác minh phiên và quyền cho từng request.
- Ưu tiên session/token được quản lý bằng cookie HttpOnly, Secure trên HTTPS.
- Có refresh, hết hạn, đăng xuất và bảo vệ CSRF/Origin cho thao tác ghi.
- Rate limit đăng nhập và trả lỗi chung, tránh tiết lộ tài khoản có tồn tại hay không.

==================================================
4. PHÂN QUYỀN
==================================================

Admin:
- Quản lý tài khoản, khóa học, đợt, chương trình và ghi danh.
- Phân công hoặc thu hồi mentor/quản lý.
- Xem báo cáo trong hệ thống.
- Xử lý công và các điều chỉnh theo quy tắc bên dưới.

Mentor:
- Chỉ xem người học và đợt được phân công.
- Duyệt nhật ký, checklist, điểm danh, học bù và kết quả công việc trong phạm vi đó.
- Không tự trở thành site admin.

Quản lý tổng hợp:
- Chỉ xem báo cáo tổng hợp trong phạm vi được giao.
- Không được tự truy cập danh sách hồ sơ, ghi chú riêng hoặc API dữ liệu cá nhân.

Người học:
- Chỉ xem và cập nhật dữ liệu của mình trong phạm vi được phép.
- Không đọc bài nộp, công, nhật ký, điểm hoặc tệp của người khác bằng cách đổi ID trong URL.

Quyền phải được kiểm tra ở API/database/storage.
Ẩn nút trên frontend không được coi là phân quyền.
Không dùng user_metadata có thể tự sửa làm nguồn quyết định quyền.

==================================================
5. THIẾT KẾ WEBSITE DESKTOP
==================================================

Tên: SSI Training.
Toàn bộ giao diện bằng tiếng Việt, font Be Vietnam Pro.
Ưu tiên desktop 1366–1920px; không mở rộng sang ứng dụng điện thoại.

Phong cách:
- LMS doanh nghiệp thanh lịch, gọn và rõ.
- Đỏ SSI làm điểm nhấn, nền sáng, panel trắng, chữ navy.
- Sidebar khoảng 240px, một header gọn.
- Breadcrumb, tìm kiếm, thông báo và hồ sơ cá nhân.
- Icon nét đồng nhất; biểu tượng cuốn sách cho học tập/thực tập.
- H1 khoảng 26–30px, nội dung và bảng khoảng 14–16px.
- Border mảnh, bóng nhẹ, khoảng cách nhất quán.
- Trạng thái được phân biệt bằng nhãn và nội dung, không chỉ màu.
- Có loading, empty, error, success và thông báo validation tại trường.
- Form có label đúng, keyboard focus và nút lưu/hủy rõ.
- Không nhồi quá nhiều card lớn hoặc nút trên một màn.
- Cấu hình dài chia nhóm thu gọn.
- Biểu đồ bấm được để mở/lọc dữ liệu chi tiết.

Người học và admin có menu riêng, không hiển thị lẫn toàn bộ công cụ quản trị.

Menu người học:
Tổng quan; Khóa học & thực tập; Chấm công; Lịch học;
Kết quả học tập; Hỗ trợ; Hồ sơ cá nhân.

Menu admin:
Tổng quan quản trị; Khóa học & đợt; Nhân sự & ghi danh;
Bảng công & xác nhận; Nhật ký/KPI chờ duyệt;
Chương trình; Báo cáo; Cấu hình.

==================================================
6. ĐỢT THỰC TẬP VÀ QUẢN LÝ THÀNH VIÊN
==================================================

Phân biệt rõ:
- Tài khoản người dùng.
- Đợt thực tập/học việc.
- Khóa học/chuyên đề.
- Hồ sơ tham gia của một người trong một đợt.
- Phiên bản chương trình áp dụng.

Một đợt có thể tổ chức nhiều khóa/chuyên đề. Từ khóa học phải mở được lộ trình, nhật ký, checklist và kèm cặp của đúng hồ sơ/đợt liên quan.

Admin có thể:
- Tạo/sửa đợt với mã duy nhất, tên, chương trình, mentor, ngày bắt đầu/kết thúc và trạng thái.
- Tạo khóa, gắn khóa vào đợt và giao cho từng người.
- Tìm/chọn nhiều tài khoản đã có.
- Ghi danh bằng danh sách username/email hoặc CSV kéo thả.
- Xem trước dữ liệu, lỗi từng dòng và xác nhận trước khi ghi.
- Danh sách có lỗi không được ghi một phần.
- Ghi danh lại không tạo trùng.

Hồ sơ cá nhân có các mốc riêng:
- Ngày bắt đầu thực tập.
- Ngày bắt đầu đào tạo.
- Ngày bắt đầu lộ trình.
- Ngày kết thúc.

Trạng thái:
Đang tham gia; Tạm dừng; Hoàn thành; Rút khỏi đợt.

Chuyển đợt giữ hồ sơ và lịch sử cũ.
Không đổi ngầm mốc lộ trình đã dùng để tính nhật ký/điểm cũ.
Tạm dừng phải đình chỉ quyền tương ứng; mở lại khôi phục đúng quyền.

==================================================
7. KHÓA HỌC, HỌC LIỆU, BÀI TẬP VÀ QUIZ
==================================================

Khóa học có:
- Tên, mã, mô tả, ảnh bìa, người phụ trách.
- Ngày học, trạng thái, thành viên.
- Ngưỡng đạt, hạng mục điểm, trọng số và tiêu chí hoàn thành.
- Các phần học có thể sắp xếp/thêm/sửa.

Bố cục tích hợp:
1. Học liệu & đào tạo.
2. Thực hành & KPI.
3. Bài tập & kiểm tra.
4. Kèm cặp & đánh giá.

Học liệu:
- Nội dung văn bản, PDF, tài liệu và liên kết/video được phép sử dụng.
- Upload/download thật theo quyền.
- Theo dõi hoàn thành theo tiêu chí đã đặt, không tự coi mở liên kết là hoàn thành khóa.
- Giới hạn dung lượng và loại tệp; không dùng storage miễn phí để chứa video lớn không kiểm soát.

Bài tập:
- Mô tả, hướng dẫn, hạn nộp, thời điểm khóa nộp.
- Nộp văn bản và tệp.
- Lưu nháp, xác nhận nộp, nộp muộn theo cấu hình.
- Mentor/admin chấm, phản hồi, trả bài và cho nộp lại.
- Giữ lịch sử các lần nộp và điểm.
- Tệp đã nộp phải mở lại được từ phiên đăng nhập khác có quyền.

Quiz:
- Ngân hàng câu hỏi, trắc nghiệm một/nhiều lựa chọn, đúng/sai và tự luận.
- Số lượt làm, thời gian, điểm đạt, xáo trộn khi được cấu hình.
- Lưu đáp án trong database khi làm.
- Reload không làm mất bài.
- Thời gian và hạn dựa vào máy chủ.
- Hết giờ tự chốt bài bằng backend/job, kể cả khi người học đóng trình duyệt.
- Chấm trắc nghiệm ở server.
- Không gửi đáp án đúng hoặc thang chấm bí mật trong payload khi đang thi.
- Tự luận có chấm và phản hồi của người phụ trách.
- Quyền xem đáp án/điểm sau thi phải cấu hình được.

==================================================
8. ĐIỂM, ĐIỂM DANH VÀ HOÀN THÀNH
==================================================

Tách biệt bốn nhóm:
- Điểm học tập.
- Tham gia các buổi đào tạo.
- KPI thực hành.
- Chấm công thực tập.

Điểm học tập:
- Hiển thị thành phần, thang điểm, trọng số, điểm đạt, trạng thái và phản hồi.
- Chưa chấm khác với 0 điểm.
- Tính tổng từng khóa độc lập; không cộng trọng số nhiều khóa thành 200%.
- Chuẩn hóa các thang điểm khác nhau trước khi gộp.
- Tổng khi còn thiếu thành phần phải ghi rõ tạm tính.
- Điểm ẩn không được lộ trực tiếp hoặc suy ra từ tổng.
- Thay điểm có lịch sử, người thao tác và lý do khi cần.

Điểm danh:
- Tạo buổi học, lịch và người tham gia.
- Có mặt, đi muộn, vắng, có phép và học bù.
- Mentor xác nhận.
- Học bù liên kết buổi gốc, không đếm hai lần.
- Giữ lịch sử vắng và việc hoàn tất học bù.

Hoàn thành khóa:
- Dựa trên bộ tiêu chí do admin cấu hình.
- Không tự suy ra hoàn thành khóa chỉ từ việc xem đủ trang.
- Có báo cáo điều kiện đã đạt/còn thiếu.

==================================================
9. CHẤM CÔNG VÀ XÁC NHẬN ADMIN
==================================================

Dùng giờ máy chủ, múi giờ Asia/Ho_Chi_Minh.
Giờ ca và ngưỡng trễ do admin cấu hình.
Cấu hình khởi tạo tham chiếu: 08:00–17:00, tính trễ sau 08:05.

Người học:
- Bắt đầu ca và kết thúc ca.
- Một bản ghi đang hoạt động cho mỗi người/ngày.
- Không bấm tạo nhiều bản bằng nhiều tab hoặc gửi lại request.
- Không mở ca mới khi ca trước chưa kết thúc.
- Xem giờ tự khai, tình trạng xác nhận, lý do và lịch sử.
- Gửi đề nghị điều chỉnh khi quên bấm hoặc sai thông tin.

Khi bắt đầu/kết thúc ca:
- Tạo thông báo trong tài khoản admin.
- Có người, ngày giờ, trạng thái và liên kết mở đúng bản ghi.
- Chống gửi trùng bằng event key/idempotency.
- Admin nhìn thấy badge chưa đọc; đọc thông báo được lưu ở server.

Admin:
- Xác nhận giờ vào và giờ ra riêng.
- Ghi thời gian thực tế, căn cứ, quyết định và người xác nhận.
- Kết luận giờ vào:
  + Tính theo lịch.
  + Đúng giờ theo đối chiếu admin.
  + Đi trễ theo đối chiếu admin, kèm số phút > 0.
- Không tự duyệt hoặc trực tiếp sửa công của mình.
- Không tự xác nhận giờ ra khi chỉ duyệt vào.
- Không tự gợi/ghi giờ ra nếu người học chưa checkout.
- Chặn thời gian thực tế thuộc tương lai hoặc giờ ra trước giờ vào.

Sửa, xóa và khôi phục:
- Admin bổ sung giờ khi quên bấm hoặc sửa giờ sai, bắt buộc có lý do.
- Giữ bản gốc và lịch sử.
- Có xóa vào archive để người học chấm lại.
- Khôi phục chỉ khi chưa có bản mới xung đột.
- Không ghi đè bản mới và không phục hồi ngầm phê duyệt cũ.
- Sửa bản khai hoặc khôi phục làm các xác nhận liên quan cần duyệt lại.
- Form cũ không được ghi đè bản mới: dùng revision/optimistic locking.
- Bản ghi giữ snapshot lịch ca/ngưỡng trễ tại lúc ghi nhận.

Bảng công:
- Lọc người, ngày, khoảng ngày, đợt và trạng thái.
- Tách thời lượng tự khai với thời lượng đã xác nhận đủ.
- Có CSV cùng bộ lọc.
- Không gọi thời lượng tự khai là công đã được duyệt.
- Không tự tính lương.

Xác nhận admin là quy trình đối chiếu hiện diện, không được mô tả như bằng chứng GPS hay thiết bị nếu chưa triển khai các công nghệ đó.

==================================================
10. LỘ TRÌNH, ĐÀO TẠO VÀ CHECKLIST
==================================================

Các cấu hình dưới đây là mẫu kế thừa, admin chỉnh được và cần chủ nhiệm duyệt trước khi áp dụng chính thức.

Bảy buổi đào tạo:
- Hội nhập SSI.
- Kinh tế vĩ mô.
- Đầu tư và đầu cơ.
- Phân tích kỹ thuật 1.
- Phân tích kỹ thuật 2.
- Sản phẩm SSI.
- Khởi động livestream.

Lộ trình mẫu:
- Tuần 1–2: Xây kênh.
- Tuần 3–4: Sản xuất video.
- Tuần 5–6: Livestream 1.
- Tuần 7–10: Livestream 2.
- Tuần 11–14: Cộng đồng.
- Tuần 15–18: Nhóm VIP.
- Tuần 19–22: Chuyển đổi.
- Tuần 23–26: Fans & tư vấn.
- Sau tuần 26: Duy trì.

Giữ riêng giai đoạn theo lịch, kết quả thực hành và trạng thái đạt; đến tuần mới không đồng nghĩa đã đạt giai đoạn trước.

Checklist mẫu gồm 20 mục:
Đặt tên/mục tiêu kênh; ảnh đại diện/giới thiệu; nhóm nội dung;
lịch nội dung; thông tin liên hệ công khai; mentor kiểm tra kênh;
kịch bản video; quay thử; rà soát chuyên môn; đăng nội dung đã duyệt;
chuẩn bị live; kiểm tra âm thanh/hình ảnh; thực hành trình bày;
tổng kết phản hồi; nội quy cộng đồng; chăm sóc cộng đồng;
bảo mật thông tin; kế hoạch nhóm VIP; theo dõi chuyển đổi tổng hợp;
tự đánh giá và kế hoạch duy trì.

Mỗi mục có:
- Hạn theo tuần/giai đoạn.
- Người phụ trách.
- Minh chứng.
- Trạng thái gửi/duyệt/yêu cầu sửa.
- Lịch sử xử lý.

Không tự động hóa tương tác giả trên mạng xã hội.

==================================================
11. NHẬT KÝ TUẦN, KPI VÀ HIỆN TRẠNG
==================================================

Nhật ký:
- Một hồ sơ/kỳ có một bản ghi chính, giữ revisions.
- Lưu nháp → gửi → yêu cầu sửa → gửi lại → duyệt → mở lại có lý do.
- Không cho người học tự sửa bản đã gửi/duyệt khi chưa được mở lại.
- Chống ghi đè khi hai tab cùng sửa.
- Có nội dung công việc, kết quả, vướng mắc, kế hoạch và minh chứng.
- Hạn nhật ký cấu hình được; mẫu Chủ nhật 20:00 giờ Việt Nam.
- Tuần lịch và tuần lộ trình phải được định nghĩa rõ, xử lý tuần đầu không trọn vẹn.

11 loại chỉ tiêu:
Video; buổi livestream; thời lượng trung bình; lượt xem;
follower cuối kỳ; người xem đồng thời trung bình;
thành viên cộng đồng cuối kỳ; VIP mới; tài khoản mới;
tỷ lệ hoạt động; checklist xây kênh.

Quy tắc:
- Phát sinh trong kỳ có thể cộng theo kỳ được quy định.
- Số dư cuối kỳ như follower/cộng đồng lấy giá trị cuối, không cộng các tuần.
- Trung bình phải dùng tổng và trọng số tương ứng.
- Tỷ lệ có tử số/mẫu số, xử lý mẫu số 0 và dữ liệu thiếu.
- Checklist tính từ mục đã được mentor xác nhận.
- Chỉ tiêu theo giai đoạn tích lũy đúng khoảng giai đoạn.
- Giữ giá trị gốc kể cả vượt mục tiêu; tỷ lệ dùng tính điểm có thể giới hạn 100%.
- Phân biệt 0, chưa nhập và không áp dụng.
- Thiếu dữ liệu cần thiết phải thể hiện thiếu dữ liệu, không tự quy thành 0 hoặc đạt.
- Không tự thay khoảng 30–40 bằng giá trị 35.

Ngưỡng mẫu:
- Đạt: từ 90%.
- Cần cải thiện: từ 70% đến dưới 90%.
- Cần hỗ trợ: dưới 70%, khi có đủ dữ liệu hợp lệ.
- Thiếu dữ liệu và chờ duyệt là trạng thái riêng.

Chỉ KPI đã duyệt và đủ dữ liệu mới được công bố chính thức.
Đổi cấu hình tương lai không làm thay đổi điểm đã chốt trong quá khứ.

Hiện trạng:
- Lưu ngày chụp, nguồn, nguyên văn, đơn vị và cách chuẩn hóa.
- Hỗ trợ số chính xác, khoảng và mô tả.
- Không cộng hiện trạng nền vào thành tích mới phát sinh.

==================================================
12. KÈM CẶP VÀ CÔNG VIỆC
==================================================

- Mentor tạo buổi kèm cặp, lịch, nội dung chung và việc tiếp theo.
- Có ghi chú riêng chỉ người đủ quyền xem.
- Giao việc có owner, deadline, trạng thái, minh chứng và phản hồi.
- Người học gửi kết quả; mentor xác nhận hoặc yêu cầu sửa.
- Có học bù và liên kết buổi đào tạo còn thiếu.
- Ghi nhận hỗ trợ/vi phạm phải có người xác minh và căn cứ.
- Không tự đưa ra quyết định nhân sự từ một điểm KPI hoặc dữ liệu thiếu.

==================================================
13. DASHBOARD, LỊCH, THÔNG BÁO VÀ HỖ TRỢ
==================================================

Dashboard người học:
- Khóa đang học, tiến độ, việc ưu tiên, hạn nộp, nhật ký/checklist cần xử lý.
- Tách việc quá hạn với sắp đến hạn.
- Nút tiếp tục học mở đúng nội dung.

Dashboard admin:
- Khóa, người học, ghi danh, tiến độ, tỷ lệ hoàn thành.
- Công chờ xác nhận, nhật ký chờ duyệt, học bù, công việc quá hạn.
- KPI theo tuần và phân bố theo giai đoạn.
- Biểu đồ bấm được, mở đúng danh sách/bộ lọc.
- Không có dữ liệu thì hiển thị trạng thái trống, không bịa số.

Lịch:
- Lịch tháng và danh sách.
- Hạn bài tập, quiz, nhật ký, buổi học, kèm cặp.
- Bấm sự kiện mở đúng trang thực hiện.
- Chỉ hiển thị sự kiện thuộc quyền tài khoản.

Thông báo:
- Lưu trong database, có đã đọc/chưa đọc và liên kết đúng đối tượng.
- Cập nhật gần thời gian thực hoặc polling hợp lý khi tab đang hoạt động.
- Tránh polling quá dày làm vượt hạn mức dịch vụ.
- Job nhắc hạn phải có ledger chống gửi lặp.

Hỗ trợ:
- Hướng dẫn sử dụng.
- Thảo luận/hỏi đáp theo khóa có phân quyền.
- Liên kết hỗ trợ phải hoạt động.

==================================================
14. DATABASE, API VÀ TỆP
==================================================

Thiết kế migration cho tối thiểu các nhóm:
- Profiles, login aliases riêng tư, roles/scopes.
- Programs và immutable program versions.
- Intakes, memberships, mentor assignments.
- Courses, sections, lessons, enrollments, progress.
- Assignments, submission revisions, attachments.
- Quizzes, questions, private answer keys, attempts, answers.
- Grade items, grades, grade history.
- Training sessions, attendance, makeup links.
- Clock records, separate approvals, correction requests, archives.
- Weekly journals, revisions, KPI snapshots.
- Checklist items/evidence/decisions.
- Mentoring meetings, private notes, tasks.
- Baseline snapshots.
- Calendar events, notifications, delivery ledger.
- Audit log, discussion threads/posts.

Có:
- Foreign keys, unique constraints và indexes theo truy vấn thực tế.
- Unique enrollment, journal theo kỳ, clock theo người/ngày.
- Transaction cho nghiệp vụ nhiều bước.
- Idempotency cho thao tác có thể gửi lặp.
- Revision cho cập nhật có nguy cơ ghi đè.

API phải có:
- Validation server-side.
- Mã lỗi và thông báo dễ hiểu.
- Pagination/filter/sort.
- Kiểm tra vai trò, phạm vi đợt, sở hữu đối tượng và trạng thái.
- Không trả về mật khẩu, token bí mật, đáp án quiz hay ghi chú riêng ngoài quyền.

Tệp:
- Bucket private.
- Metadata liên kết với khóa/bài nộp/hồ sơ.
- URL tải có thời hạn sau kiểm tra quyền.
- Giới hạn loại và dung lượng tệp.
- Kiểm tra quyền trước cả upload và download.
- Không chỉ giấu URL rồi coi như đã bảo mật.

==================================================
15. BÁO CÁO, LỊCH SỬ VÀ SAO LƯU
==================================================

- Báo cáo theo khóa, đợt, người, khoảng ngày và trạng thái.
- CSV dùng cùng bộ lọc với giao diện.
- Chống formula injection.
- Không xuất ghi chú riêng trái quyền.
- Báo cáo quá khứ phải dùng snapshot thực sự có tại ngày đó.
- Không gắn điểm/công hiện tại thành kết quả lịch sử.
- Nếu một loại dữ liệu chưa tái dựng lịch sử được, phải ghi rõ giới hạn.

Audit:
- Actor, thời gian máy chủ, hành động, đối tượng, trước/sau và lý do.
- Người dùng thông thường không tự sửa/xóa audit.
- Không ghi password, token hoặc secret vào log.

Sao lưu:
- Có script sao lưu database, danh mục tệp và hướng dẫn phục hồi.
- Có thử phục hồi vào môi trường riêng.
- Không coi việc tạo được file backup là đã chứng minh phục hồi thành công.
- Không đưa backup chứa dữ liệu cá nhân lên GitHub.
- Dữ liệu/project Docker local tiếp tục đặt trên ổ D của máy phát triển.

==================================================
16. KIỂM THỬ VÀ ĐIỀU KIỆN HOÀN THÀNH
==================================================

Có unit/integration/E2E phù hợp cho:
- Đăng nhập, đăng xuất, session hết hạn và tài khoản bị khóa.
- Admin/learner/mentor/manager đúng quyền.
- Đổi ID để truy cập dữ liệu/tệp người khác bị từ chối.
- Tạo/sửa khóa và đợt; mã/ngày sai được báo tại form.
- Ghi danh nhiều người; import có lỗi không ghi một phần.
- Admin giao khóa, người học ở trình duyệt khác nhìn thấy.
- Người học nộp bài; mentor ở phiên khác tải được tệp và chấm.
- Quiz lưu/reload/hết giờ/giới hạn lượt; không lộ đáp án.
- Điểm 0 khác chưa chấm; trọng số đúng; điểm ẩn không lộ qua tổng.
- Chấm công hai request đồng thời chỉ có một bản ghi.
- Thông báo admin không bị trùng.
- Duyệt vào không tự duyệt ra.
- Chặn tương lai, ra trước vào và tự duyệt.
- Sửa/xóa/khôi phục giữ lịch sử, vô hiệu xác nhận cũ đúng quy tắc.
- Nhật ký có state machine và chống ghi đè.
- KPI tính đúng flow/stock/weighted/ratio/missing.
- Thu hồi mentor làm mất quyền thực sự.
- CSV, lịch và báo cáo không lộ dữ liệu trái quyền.
- Dữ liệu còn sau refresh, đăng xuất, đăng nhập lại và restart backend.
- Backup được phục hồi thật.

Đặc biệt phải thử bằng ít nhất hai phiên đăng nhập độc lập:
- [SEED_ADMIN_USERNAME] thực hiện thao tác quản trị.
- [SEED_LEARNER_USERNAME] học, nộp bài và chấm công.
- Hai phiên cùng sử dụng database chung, không dùng dữ liệu riêng trong từng trình duyệt.

Không tuyên bố đã thử 100 người đồng thời chỉ vì đã tạo 100 tài khoản.
Nếu đo tải, ghi rõ số phiên đồng thời, workload, latency và lỗi.

==================================================
17. CÁCH TRIỂN KHAI VÀ BÀN GIAO
==================================================

Thực hiện theo giai đoạn nhưng không bỏ dở ở một mockup:
1. Rà soát code hiện có và lập bản đồ tính năng còn thiếu.
2. Hoàn thiện schema, migration, Auth và phân quyền.
3. Tạo hai tài khoản bootstrap bằng script server-side.
4. Kết nối frontend với API/database thật.
5. Hoàn thiện từng luồng nghiệp vụ và kiểm thử chéo hai tài khoản.
6. Kiểm tra build, bảo mật cơ bản, backup/restore.
7. Chuẩn bị deployment preview để chủ dự án nghiệm thu.
8. Chỉ đưa dữ liệu nhân sự thật và triển khai vận hành sau khi được chấp thuận.

Cung cấp các lệnh có thể chạy lại:
- npm run dev
- npm run typecheck
- npm run test
- npm run test:e2e
- npm run build
- npm run db:migrate
- npm run seed:initial
- Lệnh backup và restore verification.
- Lệnh triển khai preview cho nền tảng được chọn.

Bàn giao:
- Mã nguồn frontend/backend.
- Migration, RLS và storage policies.
- Script bootstrap, dữ liệu kiểm thử tách riêng.
- .env.example không chứa secret.
- API/schema documentation.
- Hướng dẫn admin, mentor và người học.
- Kết quả kiểm thử thực tế.
- Danh sách phần cần cấu hình dịch vụ và giới hạn còn lại.
- URL preview thật đã mở kiểm tra.

Không tự mua tên miền, nâng cấp gói, nhập thẻ hoặc bật dịch vụ trả phí.
Kiểm tra hạn mức và điều kiện gói trước khi chọn nơi triển khai.
Ưu tiên giữ pilot trong hạn mức miễn phí, không cam kết miễn phí vô hạn.

Nếu thiếu Supabase project, biến môi trường, OAuth credentials hoặc quyền triển khai:
- Liệt kê chính xác phần cần chủ dự án cung cấp/cấu hình.
- Tiếp tục hoàn thiện mã, migration và kiểm thử local có thể thực hiện.
- Không giả báo backend đã kết nối.
- Không che lỗi bằng DemoAdapter hoặc dữ liệu mẫu.

Chỉ được gọi là “website sử dụng được” khi:
- Hai tài khoản đăng nhập thật.
- Quyền được kiểm tra ở server/database.
- Dữ liệu và tệp lưu bền.
- Các thao tác chính chạy xuyên suốt giữa hai tài khoản.
- Không còn role switcher hoặc mock data trong luồng sử dụng thật.
- URL nghiệm thu đã được mở kiểm tra và các giới hạn còn lại được trình bày trung thực.