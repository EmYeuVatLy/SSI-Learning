# SSI Training mobile pilot — 13/12/2026

Checkpoint gốc không thay đổi: `ee2e4777942a6d3260be6fae129b82cf0ca2851b`, tag `checkpoint/pre-mobile-next-phase-20261213`. Các mốc reliability `0aab0d1`, PWA `2afea2b`, Android/operations `92896d4`, test QA `1502e02`, nghiệm thu local `ab16df8` đều đã push GitHub trên nhánh feature.

## Mức nghiệm thu

Web/PWA giữ giao diện desktop, logo SSI và Be Vietnam Pro. Quiz có CAS/idempotency, trạng thái lưu, flush có giới hạn trước nộp và thời gian server. Refresh lỗi mạng không tự logout; access cookie hết hạn không xóa nhầm refresh cookie. Hidden/background dừng polling và resume đối chiếu server. Service worker chỉ cache allowlist tĩnh; API/Auth/private files network-only, update có đồng thuận mọi tab và rollback tự gỡ worker/cache SSI.

22 unit, 51 integration, 3 Vercel adapter, 39 E2E local qua; fresh install 60 migration qua. CI run `49096694667` tại `1502e02` qua đầy đủ. Sau sửa thao tác mở link tệp lộ trình, typecheck/build và 6 workflow E2E liên quan qua. Không thay assertions/timeouts để che lỗi. Số đo local và giới hạn trong [MOBILE_TEST_PLAN.md](MOBILE_TEST_PLAN.md); không suy sức tải cloud từ local.

Android Capacitor 9.2: **APK debug 0.2.0**, min SDK26, target37, 6514850 byte; SHA-256 `577350d0f41876c9c099e78c1b06b09a37caa4319667c034904c7485b6dccc7d`. Artifact `artifacts/ssi-training-debug.apk` không thuộc Git hoặc bundle Vercel. Đã cài và smoke bốn vai trò trên emulator API37, refresh/logout, khóa/reset/bắt đổi mật khẩu, background/cold reopen, không token trong WebView/SW/log. IME, rotation và DocumentsUI chọn tệp đối chiếu byte qua. Signed PUT/GET private Storage, chặn anonymous và mở browser ngoài qua với object QA riêng đã dọn. Đây chưa phải nghiệm thu end-to-end mọi nghiệp vụ trong APK hoặc thiết bị thật. Xem [ANDROID.md](ANDROID.md).

Auth native giữ cookie/CSRF server, cookie jar mã hóa bằng AndroidKeyStore, không thêm bearer bypass hoặc CORS wildcard. Origin không được coi là danh tính. Cookie access/refresh không trả JavaScript, APK không có service-role key hoặc signing material riêng. Mọi request vẫn kiểm tra live principal, active, must-change-password, role/scope và RLS.

## Database và vận hành

Trước migration đã chạy công cụ backup cũ, SQL/Auth và đầy đủ nội dung 5 object Storage được mã hóa và giải mã/checksum kiểm tra; archive riêng tư `cloud-2026-12-13T10-15-08-919Z`, 62 bảng, 46 giây. Không gửi archive/khóa lên GitHub. Sau đó áp dụng đúng 0059 và 0060 lên cloud, hiện 60 migration. Không reset hoặc sửa dữ liệu thật để test.

Kiểm tra cloud: anon không EXECUTE SECURITY DEFINER public; 54 hàm authenticated có chủ đích (thêm RPC quiz đã kiểm tra live owner/scope/deadline/CAS); operator health chỉ service_role. Cron mỗi 5 phút active, lần 17:20 UTC+7 succeeded. Snapshot database 17954483 byte, Storage 8496436 byte/5 objects. SQL không đo egress tháng. Admin có màn hình đọc readiness/cron/usage và 5xx theo instance; không phải giám sát 24/7 hoặc số tổng toàn Vercel.

Theo điều chỉnh của operator, chỉ dùng commit/hash để quay mã nguồn; không mở rộng portable key, off-machine backup hay đặt lịch backup. Backup cũ còn phụ thuộc DPAPI Windows profile; chưa có portable key recovery ngoài profile, chưa phục hồi sang hosted mới. Không gọi Git là backup dữ liệu. Không có job backup tự động hoặc nơi nhận cảnh báo được thiết lập.

## Rollback ứng dụng và PWA

Ưu tiên promote deployment cũ đã kiểm chứng hoặc tạo commit phục hồi file ứng dụng từ tag gốc. Không di chuyển/xóa tag, force-push, reset cloud hay restore dữ liệu để quay giao diện. Migration 0059/0060 và dữ liệu mới phải giữ lại.

Ví dụ trên checkout sạch đã kiểm tra và nhánh rollback mới:

```powershell
git switch -c rollback/mobile-pilot fullstack/ssi-training
git restore --source=checkpoint/pre-mobile-next-phase-20261213 --staged --worktree -- . ':(exclude)supabase/migrations'
git diff --cached --stat
```

Kiểm tra diff, giữ migration 0059/0060, typecheck/build/test rồi commit và đưa về Production theo quy trình bình thường. Không `git add .` sau khi phục hồi .gitignore cũ: APK/SDK/key/archive cục bộ tuyệt đối không được đưa vào Git. Phương án deployment không thay file working tree sẽ thuận tiện hơn.

Worker đã cài kiểm tra `/pwa-config.json` ở navigation: `enabled:false`, mất config hoặc nhận HTML từ deployment cũ sẽ unregister và xóa đúng cache `ssi-training-static-*`, kể cả bản cũ không có registration code. Cần mạng để nhận kill switch; tab đang mở không bị tự reload. Lab hai phiên bản đã kiểm tra update bị chặn khi quiz chạy và rollback không tái tạo cache; cache app khác giữ nguyên. Xem [PWA.md](PWA.md). APK rollback riêng bằng artifact đã giữ, cùng signing key; không rollback schema.

## Phần còn lại

Ưu tiên cao trước bắt buộc dùng mobile: nghiệm thu Android/iPhone thật, Safari standalone, camera/cấp hoặc từ chối quyền, radio đổi mạng, OS kill giữa quiz/upload, screen reader. Hiện chỉ browser giả lập và Android emulator; chưa có thiết bị thật.

Chưa có số đo cold start serverless có kiểm soát, tải authenticated cloud đại diện hoặc egress tháng. Chỉ smoke production nhẹ theo QA ID, không load hosted. Revision workspace vẫn toàn cục; giữ nguyên vì chưa có số đo chứng minh cần đổi kiến trúc.

iOS native cần macOS/Xcode, thiết bị và signing. Apple Account Personal Team có giới hạn reprovision; phân phối App Store/TestFlight cần chương trình phù hợp. Chưa mua membership/dịch vụ Mac, chưa build iOS. Tài liệu [Apple developer account](https://developer.apple.com/help/account/basics/about-your-developer-account).

Push chỉ là lộ trình: opt-in khi người dùng hiểu mục đích, đăng ký token gắn tài khoản/thiết bị và thu hồi khi logout/khóa; dedupe theo event ID; lockscreen không lộ điểm/nhật ký/tệp; coi background delivery là best-effort. Chưa triển khai push, sinh trắc học, GPS, thi/chấm công offline, store hoặc OTA.

Chi phí dịch vụ mới **0**: giữ Supabase Free/Vercel Hobby theo mục đích cá nhân phi thương mại, build Android trên máy operator, CI chỉ standard runner repo public, không cache/artifact trả phí. Hạn mức Free vẫn áp dụng, không thêm thẻ hoặc nâng gói. [Vercel Hobby](https://vercel.com/docs/plans/hobby), [Supabase limits](https://supabase.com/pricing), [GitHub public runners](https://docs.github.com/en/billing/concepts/product-billing/github-actions).

## Xác nhận Production

Ứng dụng commit `0ce5a4329443dfb6d3cda448614179a0be1b61de` được Vercel Git triển khai Ready tại `ssi-training-6zyf9rn98-ssi-learning1.vercel.app`, deployment `dpl_ACtgY1YZcHHSAWXf1vr2exuwQ5Xt`, alias [ssi-training.vercel.app](https://ssi-training.vercel.app). PWA build `d490fc82c5089809`, allowlist 60 asset. Manifest/sw/config/build trả đúng MIME, HTTP200 và no-store. Function tiếp tục cấu hình Singapore sin1.

Smoke online bốn vai trò qua login/workspace/logout; admin đọc operations thành công, ba vai trò khác 403. Live/ready200, anonymous workspace401, headers bảo vệ và Be Vietnam Pro đúng; learner390px không tràn. CacheStorage chỉ asset tĩnh; localStorage chỉ tùy chọn sidebar, sessionStorage/IndexedDB rỗng; CDP kiểm chứng hai workspace request không từ HTTP cache hoặc worker. Sau logout/offline không hiển thị workspace.

CI nhánh Production tại đúng commit ứng dụng `0ce5a43` đã qua toàn bộ: [run 49098048293](https://github.com/EmYeuVatLy/SSI-Learning/actions/runs/49098048293). Commit bàn giao kế tiếp chỉ ghi tài liệu và tăng smoke privacy đã chạy thật online; typecheck qua, không thay mã ứng dụng hoặc bỏ kiểm thử của ứng dụng.

Learner QA chưa ghi danh, 5 request/route: full p50/p95 **437/469 ms**, body chưa nén **10268 byte**; idle **209/222 ms**, **219 byte**, 0 lỗi. Baseline lịch sử cùng dạng smoke 407/1021 ms và 239/356 ms với body10264/217 byte chỉ để tham chiếu; ít mẫu, điều kiện không kiểm soát, không suy cải thiện sức tải cloud. Chưa có số đo byte truyền nén hoặc cold start hosted đáng tin cậy.

Cleanup: 8 hồ sơ thật, 0 bản ghi công, 3 metadata uploaded và 5 Storage object giữ nguyên trước/sau. QA mới của lượt web/native đã dọn đúng ID. Bản APK cuối đã smoke lại sau migration với cùng checksum nêu trên. Những commit bàn giao chỉ thay tài liệu/harness không đổi application bundle này.

PWA có thể cài từ website bằng menu trình duyệt hỗ trợ hoặc nút cài khi hiện. iPhone dùng Safari → Chia sẻ → Thêm vào Màn hình chính; chưa xác nhận trên iPhone thật. APK là file riêng trên máy operator, chưa upload store hoặc public release.
