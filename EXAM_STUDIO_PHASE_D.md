# Giai đoạn D · Làm bài, luyện tập và thử thách

## Cách sử dụng

- Giáo viên mở Xem trước, chọn Chấm thử rồi Xem kết quả. Chọn Luyện tập hoặc Chơi thử thách.
- Học sinh mở phần đáp án đã công bố trên biên nhận hoặc trong Kết quả học tập. Hai nút chỉ xuất hiện khi có câu hợp lệ và giáo viên cho phép xem đáp án. Quyền xem điểm riêng không mở trò chơi.
- Luyện tập theo thứ tự đề và có thể thử lại. Thử thách xáo câu, tính một sao cho mỗi câu đúng hoàn toàn và theo dõi chuỗi đúng dài nhất. Bỏ qua ngắt chuỗi. Hai chế độ không ghi bài nộp, điểm hoặc lượt chơi lên máy chủ.
- Hỗ trợ nối cặp, sắp xếp chữ và từ, trắc nghiệm một lựa chọn, trả lời ngắn và word_bank. Bỏ qua ví dụ, câu chưa có khóa hợp lệ và các dạng khác. Điểm bài thi nối vẫn tính theo từng cặp. Giao diện phân biệt thẻ và thành phần tính điểm.

## Kiểm thử ngày 20/12/2026

- 20/20 kiểm thử Node đạt. git diff --check đạt.
- React Test Renderer với Firestore trong bộ nhớ kiểm tra tạo đề, chấm thử, lưu, mở lại, vào vai học sinh, chọn câu trả lời, tải lại giữa chừng, nộp và xem lại. Lựa chọn trắc nghiệm đảo được quy về chỉ số gốc khi lưu và ánh xạ lại khi tiếp tục. Bài nộp trước bản sửa không được chuyển đổi.
- Đã kiểm tra công bố ngay sau khi nộp, không công bố và công bố sau khi cả lớp nộp với cả hai trạng thái lớp. Đã thử sai, sửa câu, bỏ qua, chơi lại, đúng 4/4 và kiểm tra số bài nộp không đổi.
- PDF Hoclieu lớp 2 thật 7.629.718 byte được nạp qua localhost. Bốn trang, 2 Section, 7 Task, 20 thẻ, 25 thành phần, 6,25 điểm, 26/26 ảnh được tham chiếu. Đã kiểm tra thứ tự, ảnh, âm thanh, khóa và điểm khi mở lại. Câu z / u / i / q được nhập đáp án quiz trong kiểm thử và chơi lại từ đề đã khôi phục. PDF gốc thiếu khóa đáp án. Không dùng kết quả này để kết luận cả đề đã sẵn sàng giao.
- Vite build thành công với 2.001 module. Gói JS chính 1.481,56 KB trước gzip, vượt ngưỡng cảnh báo 500 KB.

## Giới hạn

Không có trình duyệt kết nối để xác nhận bố cục, thao tác chạm, kéo thả thực tế và phát âm thanh trên thiết bị. Firestore và tải MP3 dùng mô phỏng. Chưa chạy với Drive thật. Ứng dụng vẫn chấm ở máy khách nên quyền hiển thị trên giao diện không ngăn người có công cụ phát triển đọc dữ liệu đáp án đã tải về. Không thay đổi Rules hay triển khai.

## Chạy lại

Dùng các biến STUDIO_TEST_DEPS, STUDIO_PDF và STUDIO_MP3 đã ghi trong báo cáo B.

```powershell
node --experimental-test-module-mocks --test tests/*.test.mjs src/modules/exam-studio/importer/documentAnalyzer.test.js
node tests/studioApp.local.mjs
node tests/studioPdf.local.mjs
npm.cmd run build -- --outDir "$env:TEMP/edu-phase-test/studio-D"
git diff --check
```
