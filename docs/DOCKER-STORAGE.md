# Kho dữ liệu Docker trên ổ D

Ngày xác minh: 10/12/2026. Chuyển bằng Docker Desktop → Settings → Resources → Advanced → Disk image location → Apply & restart. Cách đổi vị trí tham khảo [tài liệu Docker WSL](https://docs.docker.com/desktop/features/wsl/).

## Vị trí hiện tại

| Thành phần | Nơi lưu |
|---|---|
| Images, containers và toàn bộ named volumes | `D:\DockerDesktop\wsl\DockerDesktopWSL\disk\docker_data.vhdx` |
| WSL runtime của Docker | `D:\DockerDesktop\wsl\DockerDesktopWSL\main` |
| Mã nguồn và scripts SSI | Thư mục `ssi-moodle-pilot` trên ổ D |
| Bản sao lưu ứng dụng | `ssi-moodle-pilot/backups` trên ổ D |
| Bản sao đĩa Docker trước di chuyển | `D:\DockerDesktop\migration-backup-20261210` |

Đã kiểm tra không còn VHDX trong vị trí Docker WSL cũ ở ổ C. Chương trình Docker Desktop, cấu hình nhỏ và log Windows vẫn có thể nằm trên C; dữ liệu Linux và phần dự án bên trong Docker đã ở D. Bản sao đĩa dự phòng chứa dữ liệu và bí mật của các ứng dụng; chỉ giữ cục bộ, không đưa vào Git.

## Kiểm chứng sau di chuyển

Đối chiếu đúng toàn bộ container IDs, image IDs và bốn volumes trước/sau. Các service SSI đã chạy lại; container khác vốn dừng vẫn dừng. Giao diện quản trị đã đăng nhập lại và mở được đợt/hồ sơ cũ. Ba học viên giả cùng hai đợt thử được giữ nguyên.

Đã chạy lại 190 assertions: 107 nền/công/HTTP, 67 nghiệp vụ thực tập, 16 trường hợp biên bài tập/quiz; tất cả đạt. Bộ 85 HTTP thực tập và số đo tải thuộc vòng trước, không tính là đã chạy lại trong lần di chuyển này.

Full backup `20261210-000352` phục hồi vào project riêng `ssi_restore_20261210094413`, toàn bộ code/data/DB bằng persistent volumes trên Docker ổ D. Không dùng DB RAM hoặc Windows bind-storage. Schema và 38 file hashes đúng trước và sau restart DB/web; sau restart đăng nhập và dashboard qua Apache HTTP thành công trong network internal. Tài nguyên phép thử đã dọn, các volume của bản chính giữ nguyên. Xem `VERIFICATION-2026-12-10-STORAGE.json`.

## Chạy thử tiếp

Khởi động SSI như cũ bằng `Start-SSILearning.ps1`; không đổi tên volume hay Compose project. Phép thử phục hồi kiểm tra dung lượng theo ổ dữ liệu Docker, vì vậy truyền đúng ổ D:

```powershell
.\Restore-SSILearningTest.ps1 -BackupDirectory '.\backups\20261210-000352' -DockerDataDrive 'D:\'
```

Script phục hồi hiện kiểm tra thêm dữ liệu và tệp sau khi restart ở chế độ persistent database. Chế độ RAM cũ vẫn chỉ là lựa chọn chẩn đoán tạm thời. Công việc vẫn ở localhost; chưa push hoặc triển khai máy chủ.
