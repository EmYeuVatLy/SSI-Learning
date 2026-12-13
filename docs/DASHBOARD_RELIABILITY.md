# Dashboard: sửa kỳ và nghiệm thu dữ liệu hiển thị

Checkpoint trước sửa: `d8dc1ff163d71d1f3bcf7672a64e3d5cbf62b299`, tag `checkpoint/pre-dashboard-correction-20261213` đã push GitHub. Giữ nguyên release Android 0.3.0 và các checkpoint cũ. Nhánh thực hiện: `feature/dashboard-reliability`.

## Lỗi đã tái hiện

KPI tuần hiện tại có hạn nộp tương lai bị loại bởi bộ lọc `journal.due_at`, khiến admin mở hồ sơ thấy thiếu dữ liệu dù đã công bố. Test hồi quy local trước sửa trả null thay vì 78,89. Bài tự luận đã nộp nhưng chưa chấm cũng bị bỏ khỏi danh sách, tạo cảm giác chưa làm. Chi tiết khóa chỉ ghi UUID, không giải thích kỳ và thiếu trạng thái rõ ràng.

## Thay đổi

Migration 0062 thay report SECURITY INVOKER, giữ nguyên signature/quyền/RLS và thêm trường JSON tương thích APK cũ. KPI/journal theo tuần báo cáo giao kỳ, chọn kỳ mới nhất theo ngày đầu tuần; không sửa deadline/source data. Quiz chờ chấm được hiện và tính backlog; điểm ẩn vẫn được che qua RPC hiện hành. Chi tiết bài tập hiện các trạng thái, điểm được phép xem và phản hồi. Metadata kỳ ngoài bộ lọc chỉ trong scope membership/khóa được phép, không tự gộp KPI ngoài kỳ vào tổng.

Web và Android dùng cùng UI: chọn nhanh kỳ, đặt lại filter, giải thích tuần/khoảng ngày, tên khóa, thanh thực tế/mục tiêu có nhãn trợ năng, gộp chỉ số không áp dụng trong disclosure, nhãn mô phỏng, lý do thiếu KPI và nút xem kỳ gần nhất. Không cần chọn đến ngày tương lai để thấy KPI của tuần hiện tại đã công bố. API vẫn no-store; không thêm cache dữ liệu cá nhân.

Android tăng 0.3.1/versionCode 3, asset đóng gói, chữ ký debug cũ. Không thêm dependency, quyền, dịch vụ hoặc chi phí. Build manifest đọc version từ Gradle và ghi source commit để tránh nhãn APK lỗi thời.

## Cổng kiểm thử

- Unit: preset qua năm, tháng nhuận; thiếu dữ liệu khác 0; lý do chờ duyệt/nháp/công bố thiếu dữ liệu/kỳ khác; CSV và bảo mật cũ.
- Integration local: admin/mentor/learner, current-week có due_at tương lai, giao năm/tháng/ngày đầu-cuối tuần, ngoài kỳ, điểm 0/ẩn, quiz pending, scope và thu hồi mentor, khóa/bắt đổi mật khẩu, phân trang/filter/count; giữ toàn bộ test lịch/công/quiz/phiên.
- E2E local: admin modal, mentor và cá nhân có KPI mặc định, quiz pending, nhãn mô phỏng, tên khóa, progress meter, preset/reset/ngoài kỳ, response cũ về muộn, retry lỗi mạng, CSV, keyboard và axe AA; viewport 360/390/414/768/1440 có dữ liệu.
- Cloud: backup trước migration, chỉ áp dụng migration mới sau dry-run; smoke nhẹ đọc tài khoản mô phỏng đã được chủ hệ thống yêu cầu. Không chạy load/bộ fixture ghi trên hosted, không sửa học viên thật để làm test đẹp.
- Native: build/unit Gradle, signature/checksum, cài cập nhật và smoke read-only ssi-bot trên emulator khi có. Không gọi emulator là máy thật; không tuyên bố iPhone/Android thật đã nghiệm thu.

## Kết quả thực chạy 13/12/2026

| Môi trường / phép thử | Kết quả |
|---|---|
| Local typecheck/build | Qua |
| Unit / integration / Vercel adapter | 26 / 58 / 3 qua |
| E2E toàn bộ local | 44 qua trong khoảng 5 phút, gồm Chrome và WebKit giả lập |
| Dashboard có dữ liệu | Admin modal, mentor và learner qua; 360/390/414/768/1440px, axe AA, CSV, ngoài kỳ/reset, response về muộn qua |
| CI trên checkout sạch | [49125710689](https://github.com/EmYeuVatLy/SSI-Learning/actions/runs/49125710689) success tại source commit `6669a4c2991d799aaeab8145de8ca8a627a1733f` |
| Production trước sửa | Bộ lọc 01–13/12: KPI null, danh sách quiz rỗng, backlog 1 |
| Production sau sửa | Cùng ssi-bot và bộ lọc: KPI 78,89%, quiz Đã nộp/chờ chấm tự luận, backlog 2 (1 bài tập + 1 quiz); desktop và 390px, CSV đúng snapshot, API no-store và cache không chứa dữ liệu riêng tư |
| Android 0.3.1/API37 emulator | Cài cập nhật cùng chữ ký; KPI mặc định, bài tự luận chờ chấm, meter, không tràn ngang, refresh/logout, CSV chooser, native print giữ DOM, background/resume và force-stop/reopen qua |
| Android/iPhone thật | Chưa có thiết bị để nghiệm thu; không suy pass từ browser/emulator |

Production deploy code: `ssi-training-dwx4lx30i-ssi-learning1.vercel.app`, Ready và alias `ssi-training.vercel.app`. Cloud có 62 migration; report vẫn SECURITY INVOKER, anon không gọi dashboard, anon không có SECURITY DEFINER EXECUTE, authenticated không ghi performance event trực tiếp. Không còn identity/profile QA trên cloud; 0 công, 7 Storage object được giữ nguyên. Các test fixture ghi và ngày nghỉ chạy local tuần tự; production chỉ smoke đọc ssi-bot, đăng nhập/refresh/logout, không ghi nghiệp vụ.

Backup trước migration: archive local riêng tư `cloud-2026-12-13T15-02-11-444Z`, 64 bảng và byte 7 Storage object, mã hóa, hoàn thành 52 giây. Không upload archive hoặc khóa lên GitHub. Bản sao ngoài máy vẫn chờ operator chỉ định như bàn giao trước.

APK: [GitHub Release android-v0.3.1](https://github.com/EmYeuVatLy/SSI-Learning/releases/tag/android-v0.3.1), asset `SSI-Training-0.3.1-android.apk`, 6.415.434 byte; SHA-256 `5bc1941571356614e5a55efc134726e3201407e8c4b348ba9a16ff755792b894`. Đã tải công khai không xác thực và đối chiếu byte/checksum. VersionCode 3, min26/target37, debug nội bộ; không phải bản store. Giữ nguyên asset/tag 0.3.0, không thay file dưới link cũ. APK/keystore vẫn ngoài Git và bundle Vercel.

Emulator cold boot cần mount lại CA lab do Avast HTTPS inspection, theo ANDROID.md. Sau cấu hình CA riêng cho lab, native live200 và các smoke trên qua. Không thêm CA vào APK, không sửa SSL/CSP/CSRF/Auth hay yêu cầu người dùng bỏ kiểm tra chứng chỉ.

Bằng chứng riêng tư của lượt chạy nằm trong `.review/dashboard-*`: test logs, before/after JSON, screenshot web/native, build/signature và public-download verification. Đây là test chức năng, không phải load/cold-start benchmark hoặc chứng nhận sức tải cloud. Không phát sinh phí.

## Rollback

Khôi phục file ứng dụng bằng commit tiến từ checkpoint hoặc promote deployment cũ. Giữ migration 0062 và dữ liệu, không reset database hoặc force-push. APK 0.3.0 vẫn gọi signature RPC cũ và nhận KPI đúng kỳ; JSON mới chỉ thêm trường. UI cũ không hiện trạng thái mới đầy đủ nên ưu tiên APK 0.3.1. Khi cần quay UI Android, build checkpoint thành versionCode cao hơn để không yêu cầu downgrade/xóa dữ liệu người dùng.

Theo runbook PWA hiện hành, chỉ cache static allowlist; API/report network-only. Worker update không tự reload giữa form/thi/upload. Phần sửa này không thay worker; rollback không cần cache dữ liệu nghiệp vụ. APK native không đăng ký worker.
