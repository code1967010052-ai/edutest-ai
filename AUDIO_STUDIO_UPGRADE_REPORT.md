# Listening Studio — Giai đoạn 1

Ngày 20/12/2026. Đã sửa và kiểm thử cục bộ. **Chưa nghiệm thu với Firebase và Google Drive thật.** Chưa triển khai Giai đoạn 2–4.

## Xác thực cũ và thay đổi

src/firebase.js gọi signInAnonymously nếu chưa có người dùng Firebase. App.jsx so sánh SHA-256 tại trình duyệt với dữ liệu giáo viên hoặc quản trị viên lấy từ Firestore, sau đó lưu phiên EduTest. UID Firebase ẩn danh không xác nhận giáo viên nào đăng nhập. API cũ đòi ID token của email đã xác minh và cặp listeningUid, listeningEmail trong Firestore. Vì vậy mới có hộp kích hoạt riêng.

Luồng mới gửi thông tin đăng nhập EduTest đến POST /api/listening/me trong cùng lần đăng nhập hoặc đăng ký. Máy chủ kiểm tra ID token Firebase, tra đúng hồ sơ giáo viên hoặc quản trị viên gốc và so sánh mật khẩu, không nhận hash thay mật khẩu. Phiên 12 giờ dùng cookie __Host-edutest-staff (HttpOnly, Secure, SameSite=Strict), gắn UID Firebase, phiên phía máy chủ và phiên bản thông tin tài khoản. Dùng cơ chế seal hiện có ở máy chủ. Chỉ dùng đường truyền HTTPS khi triển khai.

Mỗi lần bắt đầu upload và gửi chunk đều kiểm tra lại phiên, tài khoản và quyền. Không dùng role, localStorage hoặc Firebase Anonymous làm bằng chứng giáo viên. Phiên hết hạn, tài khoản bị khóa hoặc đổi mật khẩu cần đăng nhập lại EduTest. Đăng xuất xóa phiên, đăng nhập học sinh cũng yêu cầu xóa phiên cũ. Một trình duyệt dùng chung Firebase UID chỉ có một phiên nhân viên hiện hành. Không còn hộp kích hoạt email. Nếu API không hoạt động, phần soạn đề cũ vẫn mở nhưng API tải và tạo nhân viên không được bỏ qua xác thực.

## Quyền và hạn mức theo xác nhận

- Quản trị viên gốc và tài khoản có quyền không giới hạn được bỏ hạn mức ngày. Khi tạo giáo viên trong trang quản trị, ô cấp quyền bật sẵn. Bỏ chọn để đặt 15 lượt/ngày. Tài khoản quản trị mới được cấp quyền quản lý.
- Giáo viên tự đăng ký và hồ sơ chưa có chứng nhận quyền được 15 lần mở phiên tải/ngày, tính theo 0 giờ Việt Nam. Không đoán nguồn tạo từ staffRole do trình duyệt có thể ghi trường đó trong mã cũ. Quản trị viên dùng danh sách nhân viên để đặt hạn mức cho tài khoản cũ. Quản trị viên gốc có thể cấp quyền quản lý cho quản trị viên cũ. Đặt hạn mức không thu hồi quyền quản lý.
- Lượt được giữ trong giao dịch Firestore, hoàn lại nếu khởi tạo Drive báo lỗi. Phiên đã mở rồi bỏ dở vẫn tính một lượt. Không trừ theo chunk hoặc phát lại. Bỏ LISTENING_DAILY_FILES_PER_TEACHER và LISTENING_DAILY_FILES_GLOBAL, không còn trần 3 hoặc 30. Các hướng dẫn kích hoạt và hạn mức trong HUONG_DAN_V38.txt thuộc phiên bản cũ.
- Chống tải dồn bằng hai bộ đếm phục hồi dần. Mỗi tài khoản có thể bắt đầu nhanh 10 lượt, phục hồi một lượt sau mỗi 5 giây. Toàn hệ thống có thể bắt đầu nhanh 120 lượt, phục hồi một lượt sau mỗi 0,5 giây. Phản hồi 429 có Retry-After khi quá tải dồn. Đăng nhập máy chủ giới hạn 12 lần/phút theo ID tài khoản.

## Drive và tương thích

Giữ OAuth, GOOGLE_DRIVE_FOLDER_ID, tài khoản Drive, đường dẫn /api/listening/audio?id=…, nhãn listening-v34, chunk 1 MiB, tối đa 50 MiB và kiểm tra đuôi cùng MIME MP3/M4A/WAV/OGG. Chưa phân tích nội dung âm thanh tại máy chủ. Không lưu MP3 vào Firestore. Không gọi api/google/folder.js, không tạo thư mục hoặc sửa file cũ. Tên mặc định của API tạo thư mục là EduTest-AI-Listening-App. Chưa xác minh tên, dung lượng hoặc quyền truy cập thư mục thật. Phiên upload dở từ phiên bản cũ phải bắt đầu lại. URL phát đã lưu giữ nguyên.

Endpoint audio.js hiện chỉ kiểm tra ID, nhãn ứng dụng, trạng thái và MIME. Chưa kiểm tra người nghe được giao đề. Không coi quyền phát của học sinh đã an toàn. Chưa thay luồng gắn blob ở Import Review, thuộc Giai đoạn 2. Giai đoạn 1 tác động nút tải MP3 lên Drive ở editor hiện tại.

## Tệp

Đã sửa src/App.jsx, api/_lib/firebaseTeacher.js, api/listening/me.js, api/listening/config.js, api/listening/start.js và api/listening/chunk.js. Đã thêm api/_lib/teacherSession.js, api/_lib/listeningRate.js, src/modules/listening/client.js, tests/listening.test.mjs, tests/listeningAccess.test.mjs và báo cáo này. Đã đọc src/firebase.js, api/_lib/drive.js, api/listening/audio.js và api/google/folder.js, giữ nguyên các tệp này. Không thay Import Engine V2, không sửa hay triển khai Rules, không commit, push hoặc deploy.

## Kiểm thử

- Node 26.13.1 chạy `node --experimental-test-module-mocks --test tests/listening*.mjs src/modules/exam-studio/importer/documentAnalyzer.test.js` đạt 9/9. Gồm 7 kiểm thử Listening và 2 hồi quy phân tích đề. Firebase Admin, giao dịch và Google được mô phỏng. Chưa thử tranh chấp giao dịch trên Firestore thật.
- Kiểm tra thiếu thông tin, UID ẩn danh đơn lẻ, học sinh, mật khẩu sai, từ chối quyền tự khai, tạo tài khoản qua quản trị viên, cấp và thu quyền không giới hạn, tài khoản bị khóa, đổi mật khẩu, phiên khác, đăng xuất và hết hạn. Kiểm tra vượt 30 lượt trong ngày, giới hạn tự đăng ký 15, sang ngày mới, hoàn lượt và chặn tải dồn.
- Chạy bốn lượt qua handler start, chunk và audio với Drive mô phỏng. Kiểm tra giới hạn kích thước, MIME, tên, chủ phiên, ID thư mục mô phỏng, từng byte và HTTP 206. Chạy lại bằng 4.1.mp3 lớp 2 (61.440 byte), dữ liệu trả về khớp nguồn. mpg123-decoder giải mã 169.344 mẫu ở 44.100 Hz, 3,84 giây, không có lỗi. Chưa nghe trên trình duyệt hoặc điện thoại. Không đưa tệp MP3 vào repo.
- `npm.cmd run build -- --outDir "$env:TEMP/edu-listening-check/build-verified"` thành công, 1.988 module. Vite cảnh báo thư mục ngoài dự án và chunk lớn hơn 500 kB. Dùng thư mục tạm để giữ dist cũ.
- Không có cấu hình FIREBASE_SERVICE_ACCOUNT_JSON, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, GOOGLE_DRIVE_FOLDER_ID trong môi trường kiểm thử, không có phiên giáo viên thử nghiệm được cấu hình. Vite đơn thuần không phục vụ các hàm api. Chưa chạy đăng nhập chính thức, upload Drive thật, nghe trong trình duyệt hoặc lưu và mở lại đề trên hệ thống thật. Cần môi trường chạy cả API và frontend với biến máy chủ được nạp bảo mật và tài khoản thử được cấp quyền. Không gửi bí mật qua chat hay biến VITE_.

## Đề xuất Firestore Rules để duyệt, chưa áp dụng

Không có bản Rules đang chạy trong repo. Trước khi đưa lên môi trường thật, cần đối chiếu toàn bộ các match hiện có. Các collection sau chỉ dành cho Admin SDK. Ví dụ trong phạm vi /databases/{database}/documents:

```text
match /edutest_listening_sessions/{id} { allow read, write: if false; }
match /edutest_listening_grants/{id}   { allow read, write: if false; }
match /edutest_listening_logins/{id}   { allow read, write: if false; }
match /edutest_listening_quotas/{id}   { allow read, write: if false; }
```

Loại bỏ quyền cho phép trùng đường dẫn từ các wildcard rộng. Không thể chỉ ghép bốn dòng này vào một bộ Rules đang cho phép ghi rộng. Kiểm tra cả quyền tạo, sửa, xóa giáo viên và system_config/admin_credentials. Nếu trình duyệt có thể đổi mật khẩu người khác, sửa quyền hay thay hồ sơ quản trị, máy chủ có thể gặp dữ liệu không đáng tin cậy.

Ứng dụng hiện còn đọc hồ sơ kèm passwordHash phía client, tự đăng ký trực tiếp và ghi thay đổi mật khẩu từ App.jsx. Cần tách hồ sơ công khai khỏi dữ liệu đăng nhập, chuyển các thao tác nhạy cảm còn lại sang máy chủ, di chuyển hash cũ sang định dạng mật khẩu có salt khi đăng nhập và kiểm thử trước khi chặn các thao tác client cũ. Không triển khai quy tắc chặn toàn bộ ngay vì có thể làm hỏng đăng nhập, đăng ký và đổi mật khẩu. Cần xác minh tài khoản quản trị gốc đã đổi mật khẩu mặc định. Chưa xác nhận an toàn vận hành khi thiếu Rules thực tế.
