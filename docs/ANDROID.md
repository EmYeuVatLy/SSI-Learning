# Android thử nghiệm SSI Training

Nếu bản 0.3.18 mở thông báo cập nhật nhưng Chrome dừng ở 100%, hãy mở [trang tải Android](https://ssi-training.vercel.app/android?download=1) trong Chrome, chọn **Tải APK**, rồi mở tệp từ **Tải xuống** và chọn **Cập nhật**. Giữ nguyên ứng dụng cũ. Các APK đã phát hành đến 0.3.19 mở trực tiếp tệp GitHub trong Chrome Custom Tabs. Các bản biên dịch từ mã mới mở trang tải trước để Chrome hiển thị bước xác nhận khi người dùng nhấn nút.

### 0.3.24 · Thông báo trực tiếp bằng Firebase Cloud Messaging

Sau khi nâng cấp, đăng nhập, mở biểu tượng chuông và chọn **Bật thông báo trực tiếp**. Nếu đã kết nối trình duyệt ở bản trước, chọn **Chuyển sang nhận trực tiếp**. Cho phép thông báo của SSI Training và bấm **Gửi thử**. Nhấn thông báo để mở hộp thư trong app. Mỗi phiên dùng một cách nhận tin tức thời. Khi chuyển thành công, máy chủ thay thế đăng ký trình duyệt của phiên đó và ứng dụng tắt kiểm tra định kỳ. Khi đăng xuất hoặc đổi tài khoản cần bật lại.

Thiết bị cần Dịch vụ Google Play. Nếu chức năng trực tiếp chưa được cấu hình hoặc máy không hỗ trợ, có thể nhận qua trình duyệt hoặc bật kiểm tra định kỳ. Tin có thể bị chậm khi mất mạng hoặc bị hệ điều hành giới hạn. Mở lại ứng dụng sau khi buộc dừng.

Máy chủ dùng FCM HTTP v1 và dự án Firebase Spark. Tạo ứng dụng Android có mã vn.ssitraining.pilot và cấp quyền cloudmessaging.messages.create cho tài khoản dịch vụ chuyên gửi thông báo. Lưu biến SSI_FCM_ANDROID dưới dạng JSON bí mật trên máy chủ gồm projectId, senderId, appId, apiKey, email và privateKey ở dạng PEM. Không đưa khóa riêng vào Git hay APK. API của ứng dụng chỉ trả về bốn trường cấu hình SDK công khai sau khi xác thực. Chức năng trực tiếp chỉ hiện khi API có cấu hình. Không cần triển khai Cloud Functions hay liên kết thanh toán.

### 0.3.23 · Thông báo tức thời qua trình duyệt

Cài đè lên 0.3.22. Mở chuông, chọn **Bật thông báo tức thời**. Xác nhận trên Chrome trong 3 phút, cho phép thông báo của trang và của trình duyệt rồi quay lại ứng dụng. Nút **Gửi thử** gửi tin qua máy chủ. Khi đã kết nối, ứng dụng ngừng nhắc định kỳ để tránh báo trùng. Chạm thông báo rồi chọn **Mở app SSI Training**. Nếu trình duyệt không hỗ trợ, vẫn có thể chọn kiểm tra định kỳ của phiên bản trước.

Thông báo tức thời đi qua Web Push của trình duyệt. Thời gian đến phụ thuộc vào kết nối và cài đặt hệ điều hành. Mỗi phiên kết nối một trình duyệt. Khi đăng xuất hoặc đổi tài khoản, hãy bật lại từ tài khoản cần nhận. Xem thêm docs/PWA.md.

### 0.3.22 · Thông báo trên điện thoại

Đăng nhập, chọn **Bật thông báo** rồi cho phép Android hiển thị thông báo. Có thể chọn **Để sau** và mở biểu tượng chuông để bật lại, gửi thử hoặc tắt. Chạm vào thông báo để mở hộp thông báo trong ứng dụng. Nội dung được đánh dấu riêng tư trên màn hình khóa.

Phiên bản 24 dùng hộp thông báo SSI Training của từng tài khoản. Chỉ thông báo tin mới chưa đọc ở danh sách đang hoạt động, không gửi lại lịch sử khi bật. Trong lúc dùng app, dữ liệu cập nhật theo phiên đồng bộ. Khi chạy nền, Android JobScheduler kiểm tra qua mạng theo chu kỳ 15 phút. Máy tiết kiệm pin, mất mạng, buộc dừng ứng dụng hoặc hết phiên có thể làm chậm hoặc dừng nhận tin. Mở lại và đăng nhập nếu cần. Đây là đồng bộ định kỳ, chưa tích hợp Firebase Cloud Messaging.

Máy chủ cần GET /api/auth/phone-notifications. Kiểm tra nền dùng chung hàng đợi phiên đăng nhập đã mã hóa với ứng dụng. Hủy lịch và xóa thông báo khi đăng xuất hoặc đổi tài khoản. Kiểm tra nền tự dừng sau 14 ngày không mở ứng dụng. Không lưu nội dung thông báo vào tùy chọn ứng dụng.

### 0.3.21 · Xác nhận giờ công hàng loạt

VersionCode 23. Trong **Bảng công & xác nhận**, quản trị viên và mentor có thể chọn từng dòng hoặc chọn tất cả bản ghi đủ điều kiện theo bộ lọc, rồi nhấn **Xác nhận hàng loạt**. Kiểm tra mã nhân sự, ngày, giờ vào và giờ ra, nhập căn cứ cùng lý do chung và xác nhận số bản ghi.

Chỉ duyệt các mốc tự khai đang chờ. Giữ nguyên giờ vào đã duyệt và để trống giờ ra nếu người học chưa kết thúc ca. Các đề nghị điều chỉnh phải xử lý riêng. Nếu một dòng thay đổi hoặc người duyệt mất quyền, cả nhóm sẽ dừng. Máy chủ cần migration 0079.

### 0.3.20 · Ghi danh theo đợt và quyền học liệu

VersionCode 22 hỗ trợ ghi danh một hoặc nhiều học viên vào nhiều khóa cùng lúc. Mở tên đợt để chọn từng khóa hoặc đánh dấu cả nhóm. Có thể dán danh sách mã hoặc nhập CSV/TXT. Các lượt đã có được giữ nguyên.

Người đăng và quản trị viên có thể sửa quyền từng tệp hoặc chọn nhiều tệp trong **Đào tạo → Chỉnh quyền tài liệu**. Học viên xem từng trang PDF, ảnh hoặc bản văn bản của DOCX, XLSX, CSV và TXT. Tệp DOC cũ chỉ hỗ trợ tải xuống hoặc tạm ẩn. Chế độ chỉ xem không ngăn chụp màn hình. Các bản cập nhật tiếp theo mở trang tải trước khi tải APK. Máy chủ cần các migration 0076 đến 0078.

### 0.3.19 · Xuất bảng điểm và báo cáo

VersionCode 21 dùng hộp chia sẻ Android cho bảng điểm và báo cáo tổng hợp theo đợt. Báo cáo sử dụng phiên đăng nhập của ứng dụng và bộ lọc đang chọn. Nút **In / PDF** mở dịch vụ in Android. Web vẫn tải tệp CSV trực tiếp. Không cần migration mới.

### 0.3.18 · Đồng bộ giao diện V4 với web

VersionCode 20 dùng chung giao diện V4 với web cho khóa học, lịch, chấm công, kết quả và hiệu suất. Học viên có thể nộp minh chứng cho checklist bổ sung và theo dõi phản hồi hỗ trợ. Quản trị viên xử lý yêu cầu hỗ trợ, quản lý khóa học và mở menu **Thao tác** để quản lý học viên. Checklist bổ sung và lịch sử hỗ trợ cần migration 0074.

### 0.3.17 · Xóa vĩnh viễn tài khoản đã ẩn

VersionCode 19 yêu cầu migration 0073. Quản trị viên vào **Nhân sự**, chọn **Xem tài khoản đã ẩn** rồi **Xóa vĩnh viễn**. Nhập đúng mã nhân sự và lý do để xác nhận. Sau khi xóa, có thể dùng lại tên đăng nhập và mã nhân sự. Tài khoản mới có ID mới và không kế thừa lịch sử học tập hay chấm công. Nhật ký quản trị vẫn được giữ. Nếu tài khoản còn tệp hoặc liên kết dùng chung chặn việc xóa, hệ thống sẽ báo lỗi và giữ nguyên dữ liệu.

### 0.3.16 · Quản lý học viên trong từng khóa

VersionCode 18 bổ sung nút **Quản lý học viên** ở thẻ khóa dành cho admin. Có tìm kiếm theo tên/mã/tài khoản, xác nhận kèm lý do và khóa thao tác trong lúc đang lưu. Loại học viên chỉ đình chỉ ghi danh của khóa đã chọn; giữ tài khoản, điểm, lịch sử và các khóa khác. Web desktop có nút **Học viên** trong bảng khóa. Dùng API gỡ ghi danh hiện có, không cần migration mới.

### 0.3.14 · Dashboard SVG và các giao diện V4

VersionCode 16. Biểu đồ KPI SVG responsive có bảng số liệu, hỗ trợ focus; chú thích thẻ dashboard được hiển thị. Đồng bộ kiểu bảng/biểu mẫu, bốn thẻ tổng quan quản trị, danh sách module học viên và FAQ tìm kiếm. Xem [đối chiếu V4](V4_VISUAL_REVIEW.md).

### 0.3.13 · Giao diện theo bản HTML V4 liên kết

Trang Khóa học & đợt hiển thị bảng tóm tắt theo mẫu trên desktop; nút Chi tiết mở các thao tác đầy đủ. Dashboard học viên hiển thị KPI theo tuần đã công bố và tiến độ thực tập theo dữ liệu thật. Android debug APK dùng versionCode 15.

### 0.3.12 · Giao diện V4 cho web và Android

Bố cục, màu, font Be Vietnam Pro và dashboard đối chiếu với HTML V4. Trang Chấm công hiển thị bốn số liệu tổng hợp từ dữ liệu thật. Giữ phiên đăng nhập và phân quyền hiện hành. Android debug APK dùng versionCode 14.

### 0.3.11 · Chấm công theo tài khoản và đăng ký buổi training

VersionCode 13 cho học viên chấm công, đăng ký lịch tuần và đề xuất ngoại lệ khi chưa tham gia khóa học hoặc đợt thực tập. Lịch sử chấm công được giữ theo tài khoản. Trong Lịch học, admin/mentor tạo đăng ký training/talkshow theo đợt, học viên chọn tham gia và người phụ trách điểm danh từng buổi. Cần migration 0071 và 0072. Xem [hướng dẫn đăng ký buổi](TRAINING_REGISTRATION.md).

### 0.3.10 · Điểm từng lượt và chấm công theo ngày

VersionCode 12 hiển thị điểm từng lượt kiểm tra, mở chi tiết khi admin hoặc mentor phụ trách cấp quyền và bổ sung tùy chọn khi tạo đề. Nút chấm công dùng màu tương phản rõ, mở ca theo ngày Việt Nam kể cả khi hôm trước thiếu giờ ra. Bản ghi cũ được giữ trong lịch sử. Cần migration 0069 và 0070 trước khi phát hành.

### 0.3.9 · Dashboard V4

VersionCode 11 dùng chung giao diện V4 và phòng kiểm tra với web. Phòng thi có đồng hồ máy chủ, đánh dấu câu, bước rà soát, biên nhận và ghi nhận thoát toàn màn hình trên trình duyệt có hỗ trợ. Cần migration 0068. Xem [quy trình nghiệm thu và quay lại](DASHBOARD_V4.md).

### 0.3.8 · 16/12/2026

VersionCode 10 sửa báo lỗi tải tệp, xử lý MIME bị thiếu trên Android, khóa thao tác khi lưu/nộp và bổ sung kiểm tra trạng thái sau lỗi mạng. Nhập đề Word/Excel dùng multipart nhị phân có giới hạn qua native bridge. Phản hồi tải lại workspace được áp dụng theo thứ tự, giữ kiểm tra tài khoản hiện hành. Xem ANDROID_WORKFLOW_QA.md cho quy trình kiểm thử và rollback.

### 0.3.7 · 16/12/2026

Bản thử nghiệm versionCode 9 hỗ trợ học nhiều module, nhiều đợt song song và lưu trữ, thùng rác cho danh sách duyệt cùng thông báo theo từng tài khoản. Giữ dữ liệu gốc cho dashboard. Cần migration 0066 và 0067. Hồ sơ thực tập chính tiếp tục điều khiển chấm công. Chi tiết tại MULTI_COURSE_INBOX.md.

### 0.3.6 · 16/12/2026

Bản thử nghiệm versionCode 8 cân đối bảng Nhân sự & ghi danh, dành đủ độ rộng cho họ tên và cho nút thao tác xuống hàng. Màn hình dưới 768 px dùng thẻ nhân sự, nút chạm cao tối thiểu 44 px. Không thay đổi API hoặc database.

### 0.3.5 · 16/12/2026

Bản thử nghiệm versionCode 7 dùng chung giao diện diễn đàn phân cấp, ghi chú riêng, dashboard và thùng rác của quản trị viên với web. Nâng cấp bằng APK cùng chữ ký để dùng các tính năng mới. Nhắc lịch chỉ hiện khi đang mở ứng dụng ở phía trước. Cần migration 0065 trước khi triển khai.

### 0.3.4 · 16/12/2026

Bản vá versionCode 6 thay ảnh lớn ở màn hình đăng nhập dưới 1024 px bằng logo SSI gọn bên cạnh tên ứng dụng. Giao diện desktop giữ ảnh và tiêu đề cũ. Bản 0.3.3 có thể hiện gợi ý tải bản vá sau khi máy chủ được cập nhật.

### 0.3.3 · 16/12/2026

Android thử nghiệm dùng versionCode 5. Mỗi lần phát hành cần tăng versionCode và versionName trong Gradle, đồng thời cập nhật shared/mobile-release.ts và chạy npm test. Giữ chứng thư ký hiện tại. Trước khi đưa web lên Production, kiểm tra tệp APK đã ký trên máy ảo, phát hành đúng tag android-vX.Y.Z với tên SSI-Training-X.Y.Z-android.apk và đối chiếu SHA-256 sau khi tải.

Ứng dụng đọc phiên bản từ phản hồi health hoặc workspace khi mở, kiểm tra lại khi quay về sau ít nhất 5 phút. Chỉ gợi ý bản có mã cao hơn. Người dùng chọn tải từ GitHub hoặc để sau. Tệp mới vẫn cần người dùng xác nhận cài đặt bằng Android. Không có cài đặt ngầm. Người đang dùng 0.3.2 trở về trước cần tải thủ công lần đầu từ trang đăng nhập web. PWA tiếp tục dùng cơ chế cập nhật service worker với kiểm tra tab đang thi, tải tệp và dữ liệu chưa lưu.

Mốc dashboard **0.3.0 / versionCode2**: xem [PERFORMANCE_RELEASE.md](PERFORMANCE_RELEASE.md) cho APK checksum và test thực tế. Các mốc 0.2.0 dưới đây được giữ làm lịch sử; artifact rollback lưu riêng, không ghi đè APK cũ đã giữ.

Ứng dụng Capacitor 9.2 đóng gói asset React/Vite tại chỗ. App ID `vn.ssitraining.pilot`, phiên bản 0.3.4, min SDK 26, target SDK 37. Chưa phát hành store. APK debug dành cho phát triển nội bộ, WebView inspection chỉ bật khi BuildConfig.DEBUG; release tắt.

## Build và artifact

```powershell
npm ci
npm run android:debug
```

Cần JDK 21 và Android SDK/platform 37.0/build-tools 37 trên máy. Đặt JAVA_HOME và ANDROID_HOME theo máy; script có fallback bộ công cụ operator ở `D:\SSI-Mobile-Toolchain`. Build Windows dùng junction ASCII `D:\SSI-Mobile-Toolchain\project` trỏ đúng checkout, kiểm chứng trước khi dùng để tránh lỗi launcher Java với tên thư mục Unicode. Không ghi SDK path hoặc keystore vào Git. Java dùng trust store Windows để xác minh tải Gradle; không tắt TLS.

Kết quả: `artifacts/ssi-training-debug.apk`, `artifacts/android-build.json` có SHA-256, kích thước, phiên bản. Hai file bị loại khỏi Git/Vercel. Build chạy unit test chính sách fixed-origin API, không tính test mẫu 2+2 là bằng chứng.

```powershell
adb install -r artifacts/ssi-training-debug.apk
```

Lệnh trên cần adb/thiết bị đã cấu hình và được phép; không hứa mọi thiết bị cài APK vô điều kiện. Không có cloud build, OTA hoặc store account trả phí.

## Phiên đăng nhập và bảo vệ

- Bridge native chỉ gọi `/api/` trên đúng HTTPS origin Production; chặn URL ngoài, traversal, encoded slash và redirect tự động.
- Giữ backend cookie HttpOnly, CSRF, live principal và RLS. Cookie access/refresh không chuyển vào document.cookie, Preferences hoặc localStorage. Không thêm bearer bypass/CORS wildcard.
- Cookie jar được AES-GCM bảo vệ bởi khóa AndroidKeyStore không xuất được, lưu trong private SharedPreferences. Android backup bị tắt; ciphertext không mở được thì bỏ phiên, không fallback plaintext.
- Origin/CSRF được native gửi theo cookie jar; Origin tự nó không phải danh tính. Server vẫn xác minh cookie hợp lệ và trạng thái hiện hành của người dùng.
- Capacitor method-data logging tắt cả debug/release trước khi điền mật khẩu. Không log request body hoặc cookie. Debug WebView inspector vẫn là quyền phát triển; không phân phối debug APK như bản production.
- Link ngoài dùng browser; native bundle không có service worker. HTTP/mixed content và SSL bypass bị tắt. FileProvider chỉ cho app-specific Pictures/cached preview, không mở toàn external storage. Ảnh capture JPEG tạm quá 24h hoặc lúc logout được dọn trong vùng riêng của app.
- File do người dùng chủ động tải/mở bằng trình duyệt ngoài tuân theo ứng dụng đích; SSI Training không thể xóa bản người dùng đã lưu ngoài app.

## Bằng chứng và giới hạn

Đã build APK, cài và chạy trên emulator Android 17 API37 x86_64 headless, serial `emulator-5556`. Native smoke qua learner/mentor/manager/admin login/workspace/refresh/logout; background/resume, cold reopen giữ phiên mã hóa, account lock, reset/bắt đổi mật khẩu, chặn URL ngoài, không có auth cookie trong WebView hoặc SW, logcat không chứa mật khẩu QA. QA nguồn được dọn và số lượng hồ sơ/công/tệp thật giữ nguyên. Script `npx tsx scripts/smoke-android.ts` chỉ dùng emulator QA cố định và identity QA mới có registry; không phải bộ test ghi nghiệp vụ production.

Máy operator có Avast HTTPS inspection: emulator ban đầu báo TLS_TRUST vì chưa tin public CA của Avast đã được Windows tin cậy. CA chỉ được thêm vào trust store tạm của emulator lab qua mount namespace, không nằm trong APK, không tắt antivirus hay kiểm tra chứng chỉ. Lần boot lab mới có thể cần cấu hình CA lại; đây không phải cấu hình để yêu cầu người dùng cuối bỏ kiểm tra SSL.

IME không che mật khẩu, xoay portrait/landscape và DocumentsUI picker đã kiểm tra trên emulator, gồm đối chiếu byte tệp QA và cleanup. Chưa nghiệm thu camera hay điện thoại Android/iPhone thật; iOS native cần macOS/Xcode và signing riêng. Các luồng nghiệp vụ có E2E web không tự động được tính là E2E native phần cứng.

### Kiểm tra TLS trên emulator QA Windows

Chỉ dùng khi đã xác nhận lỗi `TLS_TRUST` của emulator do Avast kiểm tra HTTPS trên Windows. Dùng AVD riêng `SSI_QA_API37` có hỗ trợ adb root, không có tài khoản cá nhân, khởi động với `-port 5556 -no-snapshot`. Chờ máy khởi động xong và cài APK thử nghiệm trước khi chạy `node scripts/android-qa-trust.mjs` từ thư mục dự án với Node 24 và OpenSSL của Git for Windows.

Script xác minh hostname và chuỗi TLS qua kho tin cậy Windows. Nó chỉ lấy chứng chỉ công khai của Avast đã ký chứng chỉ đang phục vụ tên miền SSI. Script kiểm tra đúng AVD, tạo bản sao kho CA trong RAM, đối chiếu vân tay, trả adb về quyền thường và mở lại ứng dụng. Các ứng dụng khởi động qua zygote trong AVD này cũng chịu ảnh hưởng. Không dùng máy ảo này cho công việc khác. Kết thúc bằng `adb -s emulator-5556 emu kill` và khởi động nguội không dùng snapshot để bỏ cấu hình tạm.

Kiểm tra sau khi mở app bằng yêu cầu native đến `/api/health`, đăng nhập bot, đổi kỳ dashboard rồi đăng xuất. Đợt lưu trữ hoặc trong thùng rác bị loại khỏi dashboard. Giữ nguyên đợt bị ẩn khi kiểm thử. Với máy thật báo TLS, kiểm tra thời gian máy, mạng và chuỗi chứng chỉ tại máy đó. Không cài CA thử nghiệm vào điện thoại hoặc APK.

## Rollback

Web: deployment/commit quay lại tag baseline, giữ migrations và dữ liệu mới, làm đúng runbook PWA. Android: cài lại APK debug trước được giữ riêng; version tương thích backend phải được kiểm tra. Không downgrade database để làm ứng dụng cũ chạy. Đổi signing key có thể buộc uninstall, mất dữ liệu/phiên cục bộ; lưu key ngoài Git và không tự thay khi build tiếp.

Nguồn: https://capacitorjs.com/docs/config ; https://developer.android.com/privacy-and-security/keystore .
