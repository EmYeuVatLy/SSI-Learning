# Dashboard hiệu suất — định nghĩa và quyền

## Phạm vi

Giữ nguyên mô hình phân công **theo đợt** đã có: một dòng `intake_mentors` active cho mentor quyền đọc các membership của đợt đó qua `app_can_read_member`. Không thêm phân công cá nhân, không tự thêm dòng mentor/membership và không thay policy workspace cũ. Admin xem toàn bộ; mentor chỉ các đợt được phân công hiện hành; TTS chỉ mình. Role manager giữ báo cáo tổng hợp cũ và nhận 403 ở API dashboard mới.

Nếu sau này cần chia từng nhóm TTS trong cùng đợt, phải bổ sung mô hình phân công có hiệu lực và đồng bộ tất cả quyền workspace/RLS/API/export; không dùng riêng một bộ lọc frontend để hứa giới hạn này. Hiện dashboard không tuyên bố có phân công cá nhân.

API `GET /api/performance` dùng user client và RPC **SECURITY INVOKER**. RLS vẫn chạy cho từng bảng. Snapshot điểm/nhận xét dùng các RPC đã che điểm ẩn; không cấp lại SELECT raw grade. RPC kiểm tra phiên sống, tài khoản, bắt đổi mật khẩu, role, ngày và ID được phép. Không có service-role ở client. Response no-store; PWA vẫn network-only, native vẫn bridge cookie/CSRF hiện hành.

## Bộ lọc và thời gian

Khoảng `from`–`to` gồm hai ngày theo Asia/Ho_Chi_Minh, nội bộ `[from 00:00+07, to+1 00:00+07)`, tối đa 366 ngày. Membership giao thời gian thực tập với kỳ được chọn. Phân công là quyền **hiện tại**; không dựng quyền hay trạng thái quá khứ từ trạng thái hiện tại. Đợt, khóa, ID mentor (admin) và ID TTS được áp dụng tại cơ sở dữ liệu. Dashboard quản trị tải các trang thuộc phạm vi được phép, tối đa 100 dòng mỗi yêu cầu, rồi tìm kiếm, lọc trạng thái và chia trang hiển thị 20 dòng trong bộ nhớ. Các vai trò khác giữ cách lọc và phân trang tại cơ sở dữ liệu.

Từ migration **0062**, KPI và nhật ký thuộc **tuần ISO báo cáo**, chọn khi tuần đó giao khoảng ngày; không dùng `due_at` làm ngày báo cáo. Ví dụ tuần 2026-W50 (07–13/12) có hạn nộp 18/12 vẫn xuất hiện khi xem đến 13/12 nếu KPI đã công bố. Hạn nộp và dữ liệu gốc được giữ nguyên. Tuần giao hai tháng có thể xuất hiện trong cả hai báo cáo tháng; không cộng các báo cáo tháng với nhau để suy tổng năm. Kỳ mới nhất được chọn bằng ngày bắt đầu tuần, không theo hạn nộp thay đổi.

Quiz theo ngày nộp, hiển thị cả lượt chờ chấm tự luận; điểm tổng kết còn null không biến thành 0. Điểm ẩn và phản hồi đi kèm vẫn được che. Chi tiết bài tập hiển thị tối đa 30 bài theo hạn, bao gồm chưa nộp/chờ chấm/đã chấm và nộp muộn. Quiz tối đa 20 lượt gần nhất. Khoảng không có KPI có giải thích theo trạng thái nhật ký hoặc nút xem kỳ KPI gần nhất trong đúng quyền; không tự đưa KPI kỳ khác vào mẫu số hiện tại.

Danh sách TTS đếm người duy nhất. Bộ lọc trạng thái áp dụng cho tổng và danh sách; biểu đồ trạng thái cố ý giữ phân bố của phạm vi đợt/khóa trước bộ lọc trạng thái để có thể đổi lựa chọn. Dashboard quản trị hiển thị “Chưa công bố” cho trạng thái “Thiếu dữ liệu” và tách “Chờ duyệt” khi có nhật ký đang chờ. Biểu đồ theo đợt dùng ngưỡng đạt của chương trình giống giao diện học viên. Khi một người thuộc nhiều đợt, tổng vẫn tính một lần. Cần chọn từng đợt để đưa kết quả của họ vào cột tương ứng.

Ở tab mentor, “Kết quả” là tỷ lệ báo cáo đúng hạn trong các nhiệm vụ đã đến hạn. Mốc 100% tương ứng với tất cả báo cáo đúng hạn. Biểu đồ nhóm theo thứ Hai của tuần chứa hạn nộp, giờ Việt Nam. Nếu tổng theo tuần lệch với số liệu báo cáo, dashboard ẩn các cột và thông báo thiếu dữ liệu. Trạng thái ưu tiên việc quá hạn, báo cáo chờ duyệt, sau đó đến phân công hiện hành. Học viên được hướng dẫn được đếm một lần dù có nhiều mentor cùng đợt.

## Từ điển chỉ số

| Chỉ số | Nguồn và cách tính | Giới hạn |
|---|---|---|
| Số TTS | DISTINCT profiles.id từ membership được đọc, giao ngày và bộ lọc | Không đếm enrollment hoặc nhân đôi theo mentor/khóa. Bao gồm hồ sơ thuộc kỳ, không tự gọi tất cả là đang hoạt động. |
| KPI công bố | `kpi_snapshots.published`, overall_percent không null; tuần ISO của journal giao kỳ đã chọn | Một snapshot/người/period_code, chọn công bố mới nhất khi nhiều khóa; số tổng hiện tại dùng kỳ gần nhất mỗi người. Không cộng trùng KPI kênh dùng chung. |
| KPI bình quân | AVG một điểm công bố gần nhất/người đủ điều kiện | Hiện n/N; null không thành 0. Không cộng raw lượt xem/follower giữa các người có thể dùng chung kênh. |
| Trạng thái KPI | Classification của snapshot; nếu chưa có: Đã gửi → Chờ duyệt, còn lại → Thiếu dữ liệu | Không tự đổi ngưỡng chương trình; không xếp hạng công khai. |
| KPI 11 chỉ số | `snapshot.breakdown.metrics` đã được DB tính và công bố | Giữ đúng target, đơn vị, flow/stock/weighted_avg/ratio/checklist và >100% thực. Không tính lại từ draft hay cộng đơn vị khác nhau. |
| Checklist | Số mục Đã duyệt / số mục áp dụng hiện có của membership/khóa | Trạng thái hiện tại, không ảnh chụp lịch sử. Không thay cho điểm KPI. |
| Bài đến hạn | Assignment của enrollment được đọc có hạn trong kỳ và trước now | Bài chưa đến hạn không vào mẫu số. |
| Bài nộp hiện tại đúng hạn | Bài đến hạn có submitted_at không null và <= due_at | Mốc nộp hiện hành, không khẳng định lần đầu sau nộp lại/đổi hạn. |
| Bài/nhiệm vụ quá hạn | Assignment đã đến hạn chưa có submitted_at; mentoring task đến hạn Chưa nộp/Nháp/Yêu cầu sửa | Tách khỏi Đã gửi/Đã nộp chờ staff. Đổi hạn sẽ đổi số hiện tại, không viết lại lịch sử. |
| Công xác nhận | Bản ghi không archived, ngày trong kỳ, cả vào/ra Đã xác nhận | Không tính số ngày lẽ ra có công, không quy ca thiếu/chờ duyệt thành vắng. Lịch/ngày nghỉ/ngoại lệ vẫn do guard hiện hành quyết định. |
| Công chờ xử lý | Bản ghi có ít nhất một đầu ca Chờ duyệt | Một bản ghi tính một lần, khác điểm danh buổi đào tạo. |
| Hồ sơ chờ xử lý | Nhật ký Đã gửi + bài tập Đã nộp + quiz đã nộp còn chờ điểm tổng + công chờ + lịch pending + ngoại lệ pending trong phạm vi | Quiz theo ngày nộp, bài tập theo hạn; lịch/ngoại lệ là trạng thái pending hiện tại. Không suy SLA hay kết luận chậm từ tổng này. |
| Việc cần làm cá nhân | Bài chưa ở trạng thái đã nộp/chấm và task chưa nộp/cần sửa, hạn trong kỳ | Tối đa 20 mục, có link mở khóa được phép; không hứa là toàn bộ backlog. |
| Mentor đã giao/đến hạn | `mentor_work_tasks`, due_at trong kỳ; đến hạn dùng `< min(now,end)` | Lọc đúng đợt/khóa/mentor; nhiệm vụ tương lai tách khỏi mẫu số đúng hạn. |
| Báo cáo mentor hiện tại đúng hạn | Trong nhiệm vụ đến hạn, submitted_at hiện hành <= due_at | Tách khỏi admin duyệt. Không gọi là chất lượng hoặc lần gửi đầu; bản sửa/đổi hạn có giới hạn lịch sử rõ ràng. |
| Admin đã duyệt/chờ duyệt | Status mentor task Đã duyệt / Đã báo cáo | Không phạt mentor vì thời gian admin chưa duyệt. |
| Mentor quá hạn | Task đã đến hạn còn Đã giao/Yêu cầu sửa | Chờ admin không nằm trong nhóm này. |
| Phản hồi/duyệt mới | Sự kiện hợp lệ bởi actor admin/mentor, theo bảng/id/action/revision hoặc mốc gửi; unique key loại retry | Chỉ có từ `performance_tracking_state.enabled_at`. Không backfill hay dùng updated_at để giả lập quá khứ. Một lần xác nhận hai đầu công là một sự kiện cập nhật, không hai lượt. |
| Buổi kèm cặp | `mentoring_meetings` theo meeting_at và scope | Chỉ là buổi có ghi nhận; không đo chất lượng hoặc số giờ hiệu quả. |

Không có điểm tổng hợp mentor, SLA phản hồi, theo dõi thời gian mở tab hoặc chấm công vắng suy đoán. Mẫu số 0 hiển thị “—”. Dữ liệu thiếu hoặc request lỗi không được biến thành 0. Những kỳ không có dữ liệu không được vẽ như số 0 hoặc nối thành chuỗi tiến bộ chắc chắn.

## Export và lưu trữ

CSV **trang hiện tại** và bản in lấy đúng snapshot response đang hiển thị, giữ kỳ, bộ lọc, thời điểm chốt và độ phủ; không chạy query khác ở thời điểm muộn hơn rồi gọi là cùng snapshot. CSV UTF-8 BOM và chống formula injection. UI nói rõ không phải export toàn danh sách. Chuyển trang để lấy phần tiếp theo. Không có link công khai hoặc tự gửi người khác.

Web dùng download Blob/print. Android dùng FileProvider giới hạn `cache/private-previews`, ACTION_SEND chooser do người dùng chọn và PrintManager để lưu PDF/in. Chờ ActivityResult/onFinish để giữ DOM báo cáo và tránh Back điều hướng lớp phía dưới khi hộp thoại còn mở. Không đưa cookie vào URL hoặc trình duyệt ngoài. Tệp CSV tạm do SSI tạo được dọn sau 24 giờ khi chạy tính năng hoặc logout; máy/app không chạy thì không có job xóa nền. Bản người dùng đã lưu/chia sẻ ở ứng dụng khác nằm ngoài quyền dọn của SSI.

Không lưu dashboard/token trong localStorage/IndexedDB/CacheStorage. Khi đổi bộ lọc/focus/resume lấy mới, response cũ bị bỏ qua. Không polling khi ẩn; UI xoá phần số liệu khi tab ẩn và tải lại khi mở. Logout/đổi tài khoản theo luồng phiên hiện hành. Quyền request sau vẫn được database xác minh.
