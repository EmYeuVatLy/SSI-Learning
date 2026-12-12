# Mốc giao diện SSI Training

## Trước đợt tham khảo LMS UEL

- Nhánh: `fullstack/ssi-training`
- Commit: `31efe400a274e40cdedb661ce424f61b2ac0cccc`
- Tag GitHub: `checkpoint/pre-uel-redesign-20261213`
- Mốc đã được đẩy lên GitHub trước khi thay đổi giao diện và tối ưu tải trang.

Tag giữ nguyên mã nguồn, cấu hình triển khai và tính năng của bản trước. Có thể mở một nhánh riêng từ tag để xem lại mà không tác động nhánh đang dùng:

```powershell
git switch -c review/original-ui checkpoint/pre-uel-redesign-20261213
```

Nếu cần khôi phục bản online, tạo commit khôi phục từ mốc này trên nhánh production sau khi cất các thay đổi đang làm. Không cần xóa dữ liệu học tập. Migration 0054 chỉ thêm hàm đọc thông tin phiên; bản cũ vẫn chạy được khi hàm này còn tồn tại.

## Đợt giao diện LMS và tối ưu tải trang

Giao diện tham khảo các ảnh LMS UEL người dùng đã cung cấp: thanh điều hướng ngang, thanh bên, tab gạch dưới, nội dung học chia nhóm thu gọn. Dùng nhận diện SSI, font Arial và các nghiệp vụ SSI hiện có. Không sao chép nội dung học hoặc thông tin liên hệ của UEL.

Tối ưu chuyển API Vercel về Singapore cùng vùng database; gộp đọc hồ sơ/quyền/phiên trong một lần gọi database; xác minh JWT bằng getClaims; tránh tải lại workspace ngay sau khi khởi tạo. Trạng thái khóa tài khoản, vai trò và phiên vẫn được kiểm tra ở máy chủ trên mỗi yêu cầu. Không lưu workspace vào localStorage hay cache dùng chung giữa người dùng.

Kiểm chứng ngày 13/12/2026: typecheck và build thành công; 18 kiểm thử unit, 38 kịch bản integration (gồm chạy lại các tình huống khóa/ẩn tài khoản sau khi sửa), 3 kiểm thử Vercel và 18 kiểm thử trình duyệt đã qua. Cài mới database áp dụng đủ 54 migration. Trong phép đo local, tab khóa học đã đăng nhập hiển thị sau 993 ms và chỉ gọi `/api/workspace` một lần; đây chưa phải số đo tốc độ đăng nhập thực tế trên production.
