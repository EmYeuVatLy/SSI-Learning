# Ánh xạ tài liệu tham chiếu sang ứng dụng

Nguồn đã đọc: workbook Social Selling v5, 443.037 byte, 14 sheet; feedback `SSI Projects (1).docx`, toàn bộ đoạn/bảng, không có ảnh hay phần comments. Không sao chép dữ liệu cá nhân hoặc file gốc vào Git. Nội dung tài liệu được dùng làm tham chiếu nghiệp vụ, trong giới hạn yêu cầu của người dùng.

| Sheet | Nội dung kế thừa / điều chỉnh | Nơi triển khai |
|---|---|---|
| NhapLieu | Thay nhập theo thứ tự dòng bằng ID hồ sơ, kỳ và phiên bản | member/journal, import preview |
| HuongDan | Tuần/hạn, ngưỡng 90/70, cảnh báo; giả định phải ghi rõ | policy defaults, phiên bản chương trình, hướng dẫn |
| Dashboard | Tình hình đợt, cần hỗ trợ, thiếu buổi, việc quá hạn, sắp kết thúc | aggregate + dashboard scoped |
| Timeline | Kỳ đã gửi/thiếu/hiện tại/tương lai; lọc thời điểm biết dữ liệu | journal audit snapshots, timeline 30 kỳ |
| NhanSu | Mã người, trạng thái, ba ngày bắt đầu tách riêng | Moodle user + member |
| KhoaDaoTao | Đợt độc lập với khóa Moodle, lịch chung và lịch cá nhân | batch + member + program sessions |
| DaoTao | Bảy buổi trong sáu tuần, lịch và liên kết học liệu | chương trình, trang Đào tạo |
| DiemDanh | Xác nhận buổi, buổi vắng và học bù; không trộn với công | attend + audit, giữ Attendance core riêng |
| NhatKyTuan | Lưu từng kỳ, nháp/gửi/duyệt/mở lại, không suy từ ô video | journal state machine + revisions |
| Checklist | 20 việc theo hạn và nhóm, minh chứng/xác nhận | check + policy checklist |
| ViecTiepTheo | Việc được giao, chủ nhiệm, hạn, trạng thái, kết quả | meeting/task |
| ChiTietKPI | 11 loại; dòng tiền/số dư/trung bình/tỷ lệ tính khác nhau | pure policy scorer + saved score snapshots |
| LoTrinh | 9 giai đoạn, 26 tuần và duy trì; chỉ tiêu theo giai đoạn | versioned policy stages |
| HienTrang | Snapshot 03/12/2026, nguồn/đơn vị/khoảng; không tự coi là hiện tại | baseline raw + normalized; chưa nhập người thật |

Các thay đổi so với công thức nguồn: nhật ký nộp bằng trạng thái, không bằng số video; số dư cuối kỳ không cộng; không tự thay khoảng bằng trung điểm; tách sắp hết hạn 0–14 ngày và đã hết hạn; snapshot dữ liệu đã biết tại ngày báo cáo; không tự động hóa tương tác mạng xã hội hoặc thu thập định danh khách hàng. Checklist dùng nội dung thực hành có thể xác minh, loại bỏ yêu cầu tương tác giả.

Các giả định chưa được chốt không được ghi là nghiệp vụ đã nghiệm thu. Không dùng điểm KPI làm bằng chứng hoàn thành khóa học hay đủ ngày công.
