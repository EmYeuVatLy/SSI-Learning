# Hướng dẫn kiểm thử SSI Training V4

## 1. Chạy bản xem thử

Cài Node.js 24 LTS và chạy các lệnh sau trong thư mục dự án.

```sh
npm ci
npm run preview:qa
```

- Học viên: http://127.0.0.1:4181/hoc-vien/hieu-suat
- Quản trị: http://127.0.0.1:4182/quan-tri

Windows: có thể dùng `PREVIEW-V4.cmd`. Hai giao diện sử dụng dữ liệu hư cấu trong bộ nhớ và được đặt lại khi khởi động lại. Những tác vụ chưa có mô phỏng trả về thông báo PREVIEW_ONLY. Đây không phải môi trường production.

## 2. Luồng kiểm thử

- Người học: dashboard hiệu suất, tổng quan, khóa học, chấm công, lịch tháng/tuần/danh sách, kết quả học tập, hỗ trợ.
- Quản trị: dashboard, tổng quan, khóa học và đợt, nhân sự và ghi danh, lịch hoạt động, bảng công, KPI, chương trình, báo cáo, cấu hình.
- Lịch học: chọn sự kiện để mở đúng mục bài tập, bài kiểm tra, buổi đào tạo, nhật ký hoặc ghi chú.
- Bài kiểm tra: trang riêng, cảnh báo thoát fullscreen và trang hoàn tất; trình duyệt có thể yêu cầu thao tác để bật lại fullscreen.
- Quản lý học viên: mở danh sách khóa, menu thao tác, Học viên; chọn học viên để xác nhận gỡ khỏi khóa.
- Checklist bổ sung: quản trị giao từng học viên hoặc cả lớp, bật quy tắc tự động giao khi ghi danh sau. Không giao trùng và không xóa các mục đã giao khi dừng quy tắc. Học viên nộp minh chứng văn bản, liên kết hoặc một tệp tối đa 15 MB; quản trị xem, trả lại hoặc duyệt. Checklist này độc lập với KPI gốc.
- Hỗ trợ: học viên tạo yêu cầu; quản trị tiếp nhận, phản hồi, đóng hoặc mở lại; học viên xem lịch sử.

## 3. Lệnh kiểm thử

```sh
npm run typecheck
npm test
npm run build
node tests/v4-admin-course-management.mjs
npm run test:preview:workflows
```

Thử luồng lịch và giao diện tổng thể với các bài kiểm thử trong `tests/v4-calendar-navigation.mjs` và `tests/v4-local-ui.mjs` trên localhost. Các kiểm thử trình duyệt cần Chrome.

Phiên bản local đã đạt typecheck, build, 39 unit test, 72 kiểm tra giao diện và các bài kiểm thử quản trị khóa học/checklist/hỗ trợ. So sánh hình ảnh không khẳng định trùng tuyệt đối từng pixel.

## 4. Kiểm thử backend

Bản xem thử dùng dữ liệu mô phỏng. Bản tích hợp giữ migration `0073_delete_archived_user.sql` của Android 0.3.17 và dùng `0074_supplemental_checklist_support.sql` cho checklist bổ sung và hỗ trợ. Nếu môi trường đã dùng số 0073 cho checklist từ nhánh gốc, cần đối chiếu lịch sử migration trước khi cập nhật.

Chạy `npm run test:db:release` trên Supabase local dành riêng cho QA. Giữ xuống dòng LF cho các tệp SQL như quy định trong `.gitattributes` để migration 0071 so khớp được định nghĩa hàm trên Windows.
