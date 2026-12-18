# Nhiều module và lưu trữ danh sách

## Ghi danh

Một học viên được ghi danh nhiều khóa trong cùng đợt hoặc khác đợt. Ghi danh thêm không chuyển đợt, không đình chỉ các khóa cũ. Hồ sơ thực tập chính tiếp tục điều khiển chấm công, lịch đi làm và bốn mốc thực tập. Hồ sơ bổ sung phục vụ khóa học song song. Tạm dừng hoặc rút khỏi đợt vẫn đình chỉ quyền học theo hồ sơ đó.

Checklist độc lập theo hồ sơ, khóa và thứ tự. Khi ghi danh, chỉ thêm mục còn thiếu, không ghi đè kết quả. Bản ghi checklist cũ và điểm cũ được giữ nguyên. Mentor chỉ thấy các khóa, học viên và hồ sơ thuộc đợt được phân công. Bộ lọc nhân sự xét tất cả đợt đang học.

## Lưu trữ và thùng rác

Danh sách duyệt Nhật ký/KPI, checklist, việc mentor giao và học bù có ba bộ lọc Đang hiển thị, Lưu trữ, Thùng rác. Thông báo có các bộ lọc tương tự. Mọi lựa chọn lưu ở database theo tài khoản, loại và ID. Xóa khỏi danh sách chuyển vào thùng rác, có xác nhận và khôi phục. Không xóa dữ liệu nghiệp vụ, snapshot, tệp hoặc điểm. Dashboard dùng nguồn dữ liệu gốc và tiếp tục tính cả các mục được lưu trữ.

Lưu trữ của một người không làm ẩn mục khỏi tài khoản khác. Người duyệt phải còn quyền trên đúng khóa hoặc đợt ở mỗi request. Thông báo chỉ người nhận được quản lý. Hồ sơ duyệt thay đổi sẽ trở lại danh sách đang hiển thị, kể cả khi trước đó đã nằm trong thùng rác.

## Triển khai và quay lại

Áp dụng migration 0066 rồi 0067 sau backup đã kiểm tra. Dùng chung giao diện web và Android. Không cần dịch vụ trả phí. Kiểm thử ghi chỉ chạy local, theo ID fixture QA.

Checkpoint trước thay đổi là 653c6be237d2ae664d738cdea6685af153182a40, tag android-v0.3.6. Khi quay lại giao diện, triển khai commit đó hoặc một commit revert mới. Giữ migration và dữ liệu. Các trường workspace bổ sung tương thích client cũ, client cũ không có nút quản lý lưu trữ này.
