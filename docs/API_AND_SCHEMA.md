# API và schema

## 1. Kiến trúc và nguồn dữ liệu

React gọi `/api/*` cùng origin, API Hono xác minh Supabase Auth và nạp vai trò/trạng thái từ server. Access/refresh cookie HttpOnly; ghi dữ liệu yêu cầu đúng Origin và CSRF. Môi trường HTTPS dùng cookie Secure. Yêu cầu API không được cache và giới hạn JSON 2 MB; tệp đi qua signed upload riêng.

`server/database.types.ts` được sinh từ database bằng `npm run db:types`. Cả các query server và bộ ánh xạ frontend dùng kiểu này để bắt sai tên cột. Tham số scalar của SQL RPC được giữ khả năng nhận NULL theo PostgreSQL; API và thủ tục vẫn kiểm tra tính hợp lệ của từng nghiệp vụ.

Database khai báo trong `supabase/migrations/0001…0042`. `rpc_workspace_bundle` chạy SECURITY INVOKER, giữ RLS và trả một snapshot nhất quán qua một lần gọi. Dữ liệu học viên được lọc theo chủ sở hữu trước khi đánh giá chính sách; admin vẫn đọc đủ số dòng thay vì bị cắt ở 1.000. Workspace quản lý bỏ qua các bảng nghiệp vụ chi tiết và chỉ dùng báo cáo tổng hợp đã giới hạn phạm vi.

## 2. Các nhóm dữ liệu

| Nhóm | Bảng/chức năng chính |
|---|---|
| Identity | profiles; auth_login_aliases, auth_rate_limits chỉ phía server; Auth sessions của Supabase |
| Chương trình | programs, program_versions bất biến khi đã dùng; intakes, intake_mentors, manager_scopes |
| Hồ sơ | intake_memberships có revision; lifecycle_history; membership_private_notes tách khỏi hồ sơ học viên |
| Học | courses, course_sections, learning_materials, course_enrollments, material_progress |
| Bài tập/quiz | assignments, assignment_submissions/revisions; quizzes, quiz_questions, quiz_answer_keys, quiz_attempts/answers |
| Điểm/đào tạo | grade_items, grades/history; training_sessions, session_attendance/history, makeup_links |
| Thực hành | weekly_journals/revisions, kpi_snapshots, checklist_items/history, mentoring_meetings/tasks/private_notes, baseline_snapshots, practice_event_history |
| Vận hành | attendance_records/correction_requests/audit_logs, notifications, notification_delivery_ledger, support_tickets, discussions, system_settings, audit_logs, file_objects |

## 3. Các endpoint chính

| Nhóm | Endpoint và mục đích |
|---|---|
| Auth | `POST /api/auth/login`, `GET /me`, `POST /refresh`, `/logout`, `/change-password`; `/google/start`, `/google/callback` |
| Workspace | `GET /api/workspace` dữ liệu theo quyền và bảng điểm đã che thông tin ẩn |
| Admin | `/api/admin/users`, `/users/:id/status`, `/users/:id/reset-password`, `/users/:id/google-link`; `/intakes/:id/mentors`, `/intakes/:id/managers`; `/memberships/:id`, `/memberships/:id/transfer`; chương trình và thiết lập |
| Đợt/khóa | `POST /api/intakes`, `PATCH /api/intakes/:id`; `POST /api/courses`, `PATCH /api/courses/:id`, `POST /courses/:id/enroll-bulk` |
| Nội dung | `/api/courses/:id/materials`, `/materials/:id/toggle`, `/assignments`, `/assignments/:id/submit`, `/submissions/:id/grade` |
| Quiz/điểm | `/api/courses/:id/quizzes`, `/quizzes/:id/start`, `/quiz-attempts/:id/answer`, `/submit`, `/grade-essay`, `/grade-items/:id/grade` |
| Thực hành | `/api/practice/journals`, `/journals/:id/transition`, `/checklist/:id/update`, `/mentoring/meetings`, `/mentoring/tasks`, `/mentoring/tasks/:id/update`, `/baselines`; `POST /sessions`, `PATCH /sessions/:id`, `/sessions/:id/attendance`, `/makeup`, `/makeup/:id/review` |
| Công | `/api/attendance/clock-in`, `/clock-out`, `/manual`, `/:id/correct`, `/:id/verify`, `/:id/archive`, yêu cầu điều chỉnh và CSV theo bộ lọc |
| Tệp | `POST /api/files/upload-url`, `POST /:id/complete`, `GET /:id/download-url` |
| Báo cáo | `/api/reports/summary`, `/export.csv`, thông báo/đánh dấu đã đọc, hỗ trợ, thảo luận, `/run-reminders` |

Xem chính xác method/payload trong `server/routes` và `src/services/apiClient.ts`; các tham số ID là UUID. Lỗi quyền trả 403; phiên hết hạn/thu hồi trả 401; xung đột revision trả 409; dữ liệu không hợp lệ trả 400; tải tệp chưa xong trả 409.

## 4. Các ràng buộc quan trọng

Các thao tác khóa học kèm lịch, ghi danh lô, trạng thái/chuyển đợt, chấm công, bài nộp và chấm điểm lưu trong giao dịch database. Thu hồi mentor/quản lý có hiệu lực từ lần đọc kế tiếp. Đổi/khôi phục công kiểm tra revision và không ghi đè bản mới. Giờ ca trong lịch sử đọc từ bản ghi, không lấy cấu hình hiện tại để tính lại.

Người học chưa đổi mật khẩu khởi tạo chỉ truy cập luồng đổi mật khẩu và phần khởi động giao diện. Cả RLS và API cùng chặn nghiệp vụ. Logout/khóa/đổi mật khẩu kiểm tra và thu hồi session thật; JWT cũ không tiếp tục đọc dữ liệu sau thu hồi.

Điểm ẩn được che qua các RPC đọc bài nộp, lượt quiz, câu trả lời và lịch sử bài nộp. Các cột nhạy cảm cũng bị chặn khi truy vấn PostgREST trực tiếp. Manager không nhận danh sách nhân sự hoặc ghi chú riêng. Chỉ username hiển thị được xuất qua directory có kiểm tra phạm vi; email kỹ thuật/Google sub không xuất ra frontend.

Tệp gắn với đối tượng và chủ sở hữu. API hoàn tất tải đối chiếu kích thước/MIME thực trong Storage; không cho đính kèm metadata khi tệp chưa hoàn tất. URL tải 5 phút; bucket không public. Trình nhắc hạn tạo notification và delivery ledger trong cùng giao dịch, tránh mất thông báo hoặc gửi trùng khi cron chạy lại.

Buổi đào tạo có revision. Sửa lịch cần lý do, giờ kết thúc sau giờ bắt đầu; buổi đã điểm danh giữ lịch cũ để bảo toàn hồ sơ. Trạng thái học bù cần yêu cầu đã duyệt liên kết buổi gốc. Câu trả lời quiz bị từ chối nếu chọn trùng, chọn ngoài danh sách hoặc chọn nhiều phương án ở câu đơn lựa chọn. Khóa chưa có điểm chốt không được tính hoàn thành chỉ từ việc xem học liệu.
