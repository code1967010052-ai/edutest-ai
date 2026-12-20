# Giai đoạn C · Word Builder và Sentence Builder

Trong Exam Studio, chọn dạng câu Word Builder hoặc Sentence Builder. Nhập đáp án trước khi chỉnh thẻ. Khi nhập lại đáp án hoặc bấm Tạo lại thẻ, Studio tách lại toàn bộ đáp án. Nút Xáo trộn thẻ chỉ thay đổi thứ tự hiển thị. Với Sentence Builder, dùng Ghép → và Tách để sửa cụm từ. Đổi chế độ dấu câu vẫn giữ cụm từ. Có thể thêm hoặc xóa thẻ nhiễu.

Chọn Thử sắp xếp để luyện ngay trong editor. Học sinh có thể bấm, trả thẻ, kéo đổi vị trí hoặc làm lại. Khi thi, bảng không báo đúng sai. Mỗi thẻ có ID riêng. Chấm trọn điểm khi học sinh điền đủ thẻ và văn bản khớp đáp án sau chuẩn hóa Unicode, hoa thường và khoảng trắng. Dấu tiếng Việt và dấu câu được giữ khi so sánh. Hai thẻ chữ giống nhau có thể đổi chỗ. Câu ví dụ không tính điểm.

## Kết quả kiểm thử ngày 20/12/2026

- Build Vite thành công, 2.000 module. Gói JS chính 1.476,11 KB trước gzip, vượt ngưỡng cảnh báo 500 KB.
- 20/20 kiểm thử Node thành công. Bao gồm Unicode tổ hợp, nhóm 3 và 2 ô, chữ lặp, thiếu dấu, chọn thiếu hoặc trùng thẻ, thẻ nhiễu, cụm từ, dấu câu và lưu mở lại.
- PDF lớp 2 thật đọc qua localhost giữ 2 Section, 7 Task, 20 thẻ, 25 thành phần, 26/26 ảnh và 6,25 điểm. Ba câu cuối tự nhận dạng Word Builder và giữ trống đáp án. Bài kiểm thử nhập quiz cho chuỗi z / u / i / q rồi xác minh ảnh và dữ liệu xem trước.
- React Test Renderer chạy App với câu trắc nghiệm, nối cặp, quả lê và This is my book. Đã kiểm tra bấm, trả thẻ, kéo đổi vị trí, làm bài có cụm từ và thẻ nhiễu, chấm thử, quay lại, lưu và mở lại.
- git diff --check thành công.

## Giới hạn

Firestore và upload được mô phỏng. Chưa xác nhận bố cục bằng trình duyệt thật hoặc thiết bị cảm ứng. Bài thi vẫn chấm trên máy khách theo kiến trúc hiện tại. Game Mode độc lập thuộc giai đoạn D.

## Lệnh kiểm tra

```powershell
node --experimental-test-module-mocks --test tests/*.test.mjs src/modules/exam-studio/importer/documentAnalyzer.test.js
npm.cmd run build -- --outDir "$env:TEMP/edu-phase-test/studio-C"
node tests/studioApp.local.mjs
node tests/studioPdf.local.mjs
```

Hai kiểm thử tích hợp sử dụng STUDIO_TEST_DEPS, STUDIO_PDF và STUDIO_MP3 như hướng dẫn trong EXAM_STUDIO_PHASE_B.md.
