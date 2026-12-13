# Kết quả và checklist mobile

Các cổng trước triển khai: typecheck/build, unit, integration SQL/RLS/API, Vercel adapter, E2E trên local Docker; fresh install và smoke nhẹ online. Harness ghi/load không nhận hosted target. Fixture có UUID/prefix QA và registry cleanup khi bị ngắt; test ngày nghỉ toàn cục chạy tuần tự.

## Đã thực thi trong giai đoạn này

- 22 unit gồm queue đáp án, mất phản hồi, bounded flush và clock monotonic.
- 51 integration gồm CAS/replay/expiry/legacy client, trực tiếp RPC trái quyền và operations admin-only.
- 3 Vercel adapter; hồi quy 8 auth/session/principal sau sửa refresh.
- E2E thêm quiz unreliable network/đổi giờ, PWA privacy/offline/đổi tài khoản, update nhiều tab có quiz thật, rollback worker và hidden-tab polling.
- Fresh install đủ 60 migration, Auth/RLS/private Storage/nộp và chấm bài.
- Android APK build+unit policy và emulator smoke bốn vai trò; xem ANDROID.md.

Lượt E2E cuối **39/39 qua**. Lượt đầu 37/38 qua, phát hiện install banner che nút trong bảng. Đã sửa banner thành thành phần trong flow trang; 19 E2E mobile/PWA/workflow liên quan sau đó qua. Helper đăng nhập chờ đúng khung `.ssi-shell`; không nới assertion. Kiểm thử refresh chờ đủ response thành công trước khi gây sự cố tiếp theo.

## Nghiệm thu thiết bị thật còn chờ

| Tình huống | Android thật | iPhone Safari/standalone |
|---|---|---|
| Cài/mở lại và cập nhật PWA | Chưa chạy | Chưa chạy |
| Bàn phím, zoom, focus và safe area | Chưa chạy | Chưa chạy |
| Chọn ảnh/tệp/camera, cấp/từ chối quyền | Chưa chạy | Chưa chạy |
| Upload mạng chậm/mất mạng | Chưa chạy | Chưa chạy |
| Quiz, khóa màn hình, đổi app, resume | Chưa chạy | Chưa chạy |
| Fullscreen best-effort và xoay màn hình | Chưa chạy | Chưa chạy |
| Screen reader và thao tác chạm | Chưa chạy | Chưa chạy |

Không chấm công/thi offline, không dùng fullscreen/đổi app làm kết luận gian lận. Khi hết giờ chỉ đáp án server đã nhận hợp lệ được tính. Không hứa OS giữ form/tiến trình hoặc gửi thông báo nền đúng giờ.

## CI

Workflow Isolated SSI Training checks dùng standard Ubuntu runner cho repo public, không dùng larger runner/cache/artifact tính phí. Tạo Supabase local trên runner; không có production secret hoặc backup dữ liệu thật. Nếu repo private thì job bị skip để tránh tự phát sinh compute phí. Không tính CI là đã qua trước khi kiểm tra run thực tế.

Run [49096694667](https://github.com/EmYeuVatLy/SSI-Learning/actions/runs/49096694667) tại commit `1502e02` đã qua toàn bộ unit/build/integration/Vercel/39 E2E và cleanup. Auth test tự tạo QA theo ID, không phụ thuộc hoặc khóa seed operator. Audit dependency không báo lỗ hổng đã biết tại lúc chạy.

## Đo lại local và Android emulator

Load 100 Auth user, 10 đồng thời, 100 request: p50/p95 **180/229 ms**, 0 lỗi; admin 2000 checklist **933 ms**, isolation đúng. Baseline lịch sử 261/321 ms và admin 1233 ms không kiểm soát mọi khác biệt tải máy để quy nguyên nhân cải thiện.

20 lần/route trên cùng backend: full workspace body chưa nén **34597 byte**, p50/p95 **74/92 ms**; idle **219 byte**, **18/37 ms**, 0 lỗi. Đây là đối chiếu full/probe local, không phải cloud.

`scripts/benchmark-navigation.ts`: Chrome local, 5 mẫu mỗi luồng, QA có khóa fixture; server ấm, không throttling, worker bị chặn để đo HTTP cache. Cold browser p50/p95 **276/446 ms**; tab mới **273/305 ms**; chuyển khóa **68/117 ms**. Mỗi cold load 17 resource/navigation entries, transfer **729101 byte**; tab mới 17 entries, transfer **39728 byte** nhờ HTTP cache. Encoded/decoded body đều **724001 byte** vì local không nén; không gọi đó là byte nén cloud. Không có baseline browser tương ứng hoặc số đo cold start serverless.

Emulator đã kiểm tra IME không che ô mật khẩu, portrait/landscape không tràn, mở DocumentsUI chọn tệp QA rồi đối chiếu tên và byte trong input.files; dọn đúng tệp sau test. Chưa nghiệm thu camera hoặc upload end-to-end native trên máy thật.
