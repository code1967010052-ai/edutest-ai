# Exam Studio — Nghiệm thu Giai đoạn A

Ngày 20/12/2026. Đã kiểm tra git status và git diff trước khi sửa. Giữ nguyên bộ trích xuất PDF, API Listening, xác thực và cấu hình Google Drive. Không thay Rules, không commit, push hay deploy.

## Luồng sử dụng

- Chọn **Tạo đề không có hình ảnh** để dùng các phương thức nhập văn bản, Word, PDF hoặc AI hiện có. Có thể chuyển sang **Tạo đề có hình ảnh** và giữ nguồn đã chọn. Hai luồng mở Exam Studio. Chế độ AI tự soạn, soạn tay và sửa đề cũ vẫn có editor trước đây.
- Đổi môn, khối lớp, thời lượng, mô tả và thư mục ngay trong Studio. Nút đầu và cuối cho phép quay lại, lưu nháp, xem trước và lưu kho. Xem trước dùng màn hình làm bài hiện có. Hộp thoại ba lựa chọn dùng khi bấm Quay lại với bản chưa lưu. Khi đóng tab, trình duyệt chỉ cho phép cảnh báo hệ thống.
- Kéo tay nắm đến nửa trên hoặc dưới thanh đích, dùng mũi tên, nút chèn trước/sau hoặc chọn nhóm đích. Đổi Task hoặc Section có cảnh báo thay đổi ngữ cảnh. Khi chuyển riêng hướng dẫn hoặc đoạn chung giữa hai Task, hai nội dung cùng loại đổi chỗ. Thứ tự câu được đánh lại theo toàn đề. ID và dữ liệu chấm được giữ khi di chuyển. Có thể sắp xếp cả nhận định, phương án và hình ảnh.
- **+ Thêm âm thanh** tại Section, Task và câu hỏi hỗ trợ tải file, thả file, dán URL âm thanh trực tiếp, nghe thử, thay hoặc gỡ, giới hạn lượt và cho phép tua. Gỡ liên kết không xóa file trên Drive. Trình phát dùng chung chỉ hiện một lần cho từng nhóm. Không có bộ chọn thư viện vì My Audio Library chưa triển khai.
- Bản nháp IndexedDB giữ trang gốc, văn bản và ghi chú giáo viên. Kho đề dùng handleSaveExam và lưu danh sách câu tương thích cùng trường studioV2 để khôi phục cấu trúc, dùng lại dữ liệu ảnh. Không lưu ảnh toàn trang, văn bản nguồn, Answer Key thô hay Audio Script thô vào studioV2. Bản nháp cục bộ mở lại từ máy được coi là bản tạo mới khi lưu kho. Để cập nhật đúng đề đã lưu, mở từ Kho đề. Bản xuất vượt 850 KiB bị chặn để tránh mất ảnh. Có thể lưu nháp khi thiếu đáp án.

## Tệp

- src/App.jsx tích hợp luồng nhập, làm thử, lưu, mở lại và phát âm thanh.
- Trong src/modules/exam-studio/importer, cập nhật ImportReviewWorkspace.jsx, ReviewBlocks.jsx, primaryTaskTypes.js, review.css, useReviewDraft.js. Thêm StudioControls.jsx, StudioAudio.jsx, OrderTools.jsx, structure.js và studioModel.js.
- Thêm tests/studioModel.test.mjs, tests/studioApp.local.mjs và tests/studioPdf.local.mjs.

## Kiểm thử đã chạy

| Kiểm thử | Kết quả |
| --- | --- |
| PDF lớp 2 Hoclieu_END-OF-TERM TEST (SEMESTER 1).pdf, 7.629.718 byte, phục vụ qua localhost, PDF.js 3.11.174 và canvas | 4 trang, 2 Section, 7 Task, 25 câu/cặp, 26 ảnh và 26 ID ảnh được tham chiếu. Không phát sinh câu 26. Ba câu còn cần phân loại ở lần nhận diện đầu |
| React Test Renderer trên PDF thật | Kéo Section cuối lên đầu, chèn Section giữa, hoàn tác và làm lại, kéo câu giữa Task, xem trước và thử cả ba lựa chọn khi rời. So khớp mediaMap và byte bốn trang sau khi khôi phục bằng fake-indexeddb |
| MP3 4.1.mp3 thật của đề lớp 2 | Chọn tại Section, Task, mục nối, trắc nghiệm và sắp xếp chữ. Hai dạng sau được chọn thủ công. Phản hồi upload mô phỏng. Mã hóa và mở lại dữ liệu lưu kho giữ nguyên cấu trúc và tham chiếu |
| App.jsx với Firestore trong bộ nhớ | Nhập đề toán văn bản, gắn URL ở 3 cấp, mở màn hình học sinh với 3 trình phát, quay lại, chọn đáp án, lưu và mở từ Kho đề thành công |
| Kiểm thử tự động | 13/13 qua, gồm 7 Listening, 2 hồi quy phân tích, 4 cấu trúc và lưu đề |
| Build | npm.cmd run build với --outDir ngoài repo để giữ dist hiện tại, 1.993 module, thành công. Vite cảnh báo thư mục ngoài dự án và chunk lớn hơn 500 kB. git diff --check không có lỗi, Git có cảnh báo LF/CRLF ở API cũ |

Lệnh chạy bằng Node 26 trong workspace:

~~~powershell
node --experimental-test-module-mocks --test tests/*.test.mjs src/modules/exam-studio/importer/documentAnalyzer.test.js
$env:STUDIO_TEST_DEPS="$env:TEMP/edu-phase-test"
$env:STUDIO_PDF=(Get-ChildItem "$HOME/Downloads/*lớp 2/Hoclieu*.pdf" | Select-Object -First 1).FullName
$env:STUDIO_MP3=(Get-ChildItem "$HOME/Downloads/*lớp 2" -Recurse -Filter 4.1.mp3 | Select-Object -First 1).FullName
node tests/studioApp.local.mjs
node tests/studioPdf.local.mjs
npm.cmd run build -- --outDir "$env:TEMP/edu-phase-test/studio-A-final"
~~~

Các bài kiểm thử local dùng thư mục phụ thuộc tạm từ lần kiểm thử PDF trước, gồm react 18, react-test-renderer 18, fake-indexeddb, pdfjs-dist 3.11.174 và @napi-rs/canvas. Không đưa PDF, MP3 hay thông tin xác thực vào repo.

## Giới hạn và thứ tự tiếp theo

Không có phiên trình duyệt khả dụng. Chưa kiểm tra trực quan kích thước màn hình, hành vi cảm ứng, thao tác tua hay nghe thực tế. Chưa có môi trường tích hợp Firebase Admin, Google Drive và tài khoản kiểm thử để xác nhận ghi đọc thật. Hạn mức nghe hiện do trình phát phía client áp dụng. Luồng đề cũ vẫn đọc dữ liệu chấm ở client, chưa bảo đảm bí mật đáp án. Không dùng kết quả mô phỏng để kết luận các dịch vụ thật đã hoạt động.

Dừng tại A. Giai đoạn B sẽ gom Matching thành một nhóm, di chuyển cả nhóm và chấm từng cặp theo ID. Giai đoạn C sẽ triển khai Word Builder và Sentence Builder. Hiện các dạng này vẫn dùng adapter làm bài trước đây. Giai đoạn D sẽ kiểm thử các dạng mới trên Student Exam, Practice, Game và dịch vụ lưu thật.
