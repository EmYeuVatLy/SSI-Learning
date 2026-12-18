# Sao lưu và phục hồi Supabase cloud

## Phạm vi và lệnh vận hành

Chỉ nhắm dự án Free `faednefckmaiitumokki`. Cần Node 24+, Docker Desktop và Supabase CLI đã đăng nhập với quyền operator. Không in khóa CLI hoặc khóa service vào log. `.env` tiếp tục dùng database local; script cloud chọn dự án cố định và giữ khóa trong bộ nhớ.

```powershell
npm run backup:cloud
npm run restore:cloud:verify
npm run check:operations
```

`backup:cloud` không tạo dữ liệu thử. `restore:cloud:verify` tạo đúng một tài khoản QA và tệp private có UUID riêng trên nguồn, sao lưu rồi phục hồi vào **lab local cố định**, kiểm tra và xóa đúng QA nguồn trong `finally`. Không ghi đè hoặc reset cloud. Không tạo dự án hosted hoặc tài nguyên tính phí. Không chạy trong lúc migration hay thay đổi nghiệp vụ lớn.

## Nội dung và bảo vệ

- Schema public/ssi_operations, dữ liệu nghiệp vụ và Auth users/identities/MFA; không giữ session, refresh token hoặc mã đăng nhập dùng một lần.
- Danh sách bucket, Storage RLS và **byte của mọi object thực tế**, kể cả object chưa có metadata nghiệp vụ. Mỗi tệp có SHA-256, kích thước, thời điểm; kiểm tra metadata trước/sau tải để phát hiện thay đổi.
- Manifest bên trong archive ghi thời điểm, số dòng, checksum SQL và tệp. Archive ZIP được mã hóa AES-256-GCM và giải mã kiểm tra trước khi công bố thành công. Staging rõ được gỡ trong `finally`.
- Thư mục `backups/cloud-<UTC timestamp>` có ACL chỉ Windows user hiện tại và bị loại khỏi Git/Vercel. Khóa được DPAPI CurrentUser bảo vệ tại `%USERPROFILE%\.codex\secrets\ssi-training-backup\master-key.dpapi`.

**Khóa DPAPI phụ thuộc Windows profile này.** Trước khi coi đây là phương án khôi phục khi mất máy, operator cần bố trí bản archive và khóa khôi phục được mã hóa ở một nơi độc lập, kiểm tra giải mã trên môi trường thay thế. Không gửi khóa qua chat/Git. Script hiện chưa tự xuất khóa dùng trên máy khác và chưa đặt lịch backup tự động.

Backup database riêng không chứa byte Storage; đây là lý do script tải từng object. Tham khảo [Supabase database backups](https://supabase.com/docs/guides/platform/backups).

## Drill phục hồi

Lab `.cache/cloud-restore-lab`, container `supabase_db_ssi-cloud-restore-lab`, API local port 57321 và DB 57322. Chỉ trong lab này mới dọn public/ssi_operations và Auth để nhập snapshot. Sau khi tạo bucket, policy và upload byte, script đối chiếu tất cả số dòng/checksum, restart DB/Auth/REST/Storage, đăng nhập QA bằng mật khẩu đã sao lưu, gọi principal, đọc tệp qua RLS và xác nhận anonymous bị từ chối. Lab được stop với `--no-backup` sau drill để không giữ volume chứa dữ liệu nguồn. Không công khai dữ liệu lab.

Để thử lại một archive **có verification probe** do drill trước tạo:

```powershell
npm run restore:cloud:verify -- --backup "D:\path\to\ssi-training-web\backups\cloud-<timestamp>"
```

Một backup thường không chứa QA probe; muốn kiểm chứng đăng nhập đầy đủ, chạy drill không đối số. Dữ liệu Auth thật không bị đổi mật khẩu.

## Bằng chứng 13/12/2026

Đã phục hồi snapshot lấy từ cloud vào lab cô lập: **60 bảng, 4 tệp** (gồm 1 tệp QA riêng). Checksum, Auth đăng nhập sau restart, principal, đọc private qua RLS và chặn anonymous đều qua. Lượt phục hồi archive đã có sẵn mất **42 giây**, không gồm thời gian tải Docker/cài lab lần đầu; tạo backup nguồn mất 47 giây. Kết quả chi tiết riêng tư ở `.review/cloud-restore-result.json`.

Đây là kiểm chứng **cloud → local cô lập**, chưa kiểm chứng cloud → một dự án hosted mới. Không khẳng định một bước tự động phục hồi mọi thiết lập nền tảng.

Đã diễn tập lại sau migration 0058 và deploy: snapshot `cloud-2026-12-12T21-02-17-614Z` có **62 bảng, 4 tệp** (3 tệp nguồn và 1 tệp QA riêng); tất cả kiểm tra trên tiếp tục qua. Backup mất **48 giây**, tổng lượt backup + phục hồi + kiểm tra mất **91 giây**. Tài khoản/tệp QA nguồn đã dọn, lab đã stop và gỡ volume; không thay đổi hồ sơ, bài học hay công thật.

## Khi khôi phục thực tế

1. Giữ bản cloud đang chạy; kiểm tra archive, khóa giải mã và timestamp trước khi chọn điểm khôi phục. Bố trí khoảng ít ghi dữ liệu: snapshot SQL và Storage được lấy riêng nên không có transaction chung giữa hai dịch vụ.
2. Thử restore cô lập trước; xác nhận Auth/schema version tương thích và checksum. Không dùng script lab để nhập trực tiếp production.
3. Cấu hình lại provider OAuth/SMTP, JWT signing keys, MFA encryption key, database login roles, platform settings, Vercel environment variables và callback URL theo secret store riêng. Các secret này không được coi là nằm trong bản backup.
4. Thiết lập lại cron theo `supabase/operations/enable-scheduled-jobs.sql`, kiểm tra `check:operations`, `/api/live`, `/api/ready`, login/RLS/private file; người dùng đăng nhập lại do session cũ không được phục hồi.
5. Chỉ chuyển ứng dụng sang database đích sau nghiệm thu. Việc phục hồi dữ liệu production sẽ cần thao tác operator riêng có phạm vi rõ ràng; không nằm trong deploy thông thường.

Đề xuất vận hành: backup trước migration và sau mỗi ngày có nhập dữ liệu; giữ ít nhất vài mốc độc lập theo khả năng ổ đĩa, kiểm tra checksum mỗi lần và diễn tập định kỳ. Đây là runbook thủ công, chưa phải dịch vụ backup được giám sát tự động.
