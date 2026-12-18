# Giao diện V4: web và Android 0.3.14

Nguồn đối chiếu: `SSI-Training-Linked-Prototype-V4.html` và source kit V4 do operator cung cấp. Bộ chuyển vai trò, store và dữ liệu mẫu trong HTML chỉ phục vụ demo. Ứng dụng dùng dữ liệu qua API và quyền hiện hành.

## Thành phần đã đồng bộ

Theme dùng chung áp dụng cho 7 trang học viên và 10 trang quản trị: sidebar, header, font Be Vietnam Pro theo yêu cầu, nền/navy/đỏ SSI, thẻ, bảng, biểu mẫu, trạng thái, focus và responsive. Kiểm tra menu thực tế và overflow ở 1440/768/390 bằng `dashboard-v4-layout.spec.ts`; mobile core kiểm tra thêm 360/414.

Dashboard có bộ lọc kỳ/đợt/khóa, thẻ số liệu kèm chú thích và phân bổ trạng thái. Biểu đồ SVG có trục %, nhãn, focus/hover, bảng số liệu thay thế; biểu đồ cá nhân lấy snapshot KPI đã công bố. Giá trị null không vẽ thành điểm 0, trên 100% mở rộng thang đo. Bảng số liệu và CSV giữ nguyên dữ liệu gốc. Không cần dịch vụ BI hay thư viện biểu đồ mới.

Khóa học học viên dùng ba thẻ tổng hợp, toolbar và thẻ module gọn theo mẫu. Tổng quan quản trị dùng bốn thẻ thống kê và hàng đợi. Hỗ trợ có tìm FAQ và mở/đóng bằng bàn phím. Danh sách khóa học quản trị giữ bảng desktop và chi tiết thao tác; mobile dùng thẻ. Các luồng học liệu, nộp bài, thi, chấm công, duyệt, lưu trữ/khôi phục tiếp tục dùng API thực.

## Đối chiếu hình ảnh

`tests/e2e/dashboard-v4-layout.spec.ts` chụp từng trang học viên/quản trị ở 1440 và 390 vào `.review/v4-<role>-<route>-<width>.png` khi chạy trong môi trường QA local. So sánh với ảnh prototype cùng viewport để rà bố cục, mật độ và trạng thái rỗng. Đây không phải khẳng định khớp pixel: dữ liệu, font đã yêu cầu, chức năng server và quyền khác demo. Không lấy ảnh demo làm dữ liệu ứng dụng.

## Bản mobile và rollback

Android đóng gói cùng mã UI, build 16 / 0.3.14. Native không đăng ký worker PWA. Chưa có nghiệm thu Android/iPhone thật cho thay đổi giao diện này. APK có checksum trong GitHub Release.

Mốc trước lượt sửa này là `f66d5d58624f8fc7cfd0306440076f1a0191dc98` / `android-v0.3.13`. Rollback ứng dụng bằng deployment trước hoặc commit revert mới; không reset database. Đợt sửa chỉ thay UI, không thêm migration. Quy trình worker/cache theo `PWA.md` và runbook mobile hiện hành.
