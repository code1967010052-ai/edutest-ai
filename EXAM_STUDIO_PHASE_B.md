# Giai đoạn B · Matching Engine

Trong Exam Studio, chọn **+ Nối cặp** ở Task. Chọn bố cục và điền hai vế. Cặp tạo mới tự ghép khi đủ nội dung và hai vế còn trống liên kết. Với PDF thiếu khóa đáp án, chọn vế phải cho từng hàng. Kiểm tra bằng **Thử ghép**. Điểm nhóm được chia đến 0,01 điểm khi rời ô, phần dư phân bổ từ hàng đầu tiên.

Mỗi cặp mang điểm theo vế trái. Liên kết lưu bằng ID. Khi chọn một vế phải đã ghép, liên kết cũ được gỡ. Xóa hàng sẽ gỡ cả các liên kết chéo liên quan. Có thể hoàn tác. Lưu nháp chấp nhận câu chưa hoàn chỉnh. Lưu vào kho yêu cầu đủ vế và đáp án một đối một.

## Kiểm thử ngày 20/12/2026

- Build Vite thành công với thư mục đầu ra tạm. Gói JS chính 1.468 KB trước gzip, vượt ngưỡng cảnh báo 500 KB.
- 16 kiểm thử Node thành công, bao gồm chuyển đổi câu cũ, hai âm thanh khác nhau, điểm thành phần, di chuyển nhóm, lưu và mở lại.
- tests/studioPdf.local.mjs đọc PDF lớp 2 thật qua localhost. Hai nhóm 4 và 3 cặp, 20 thẻ, 25 thành phần, 6,25 điểm và 26/26 ảnh được tham chiếu. Đã đổi thứ tự cặp có đáp án chéo, thử tạo cặp mới bằng ảnh đã trích xuất, mô phỏng dán ảnh, kiểm tra nháp và khôi phục dữ liệu. Năm lượt MP3 dùng upload mô phỏng.
- tests/studioApp.local.mjs chạy React Test Renderer với Firestore mô phỏng. Đã tạo cặp chữ, nối bằng bấm và kéo, làm lại, lưu và mở lại.
- git diff --check thành công.

## Phạm vi cần nghiệm thu

Chưa có trình duyệt kết nối để kiểm tra bố cục, thao tác cảm ứng, clipboard hệ điều hành và cắt PDF trực tiếp. Chưa kiểm thử Drive hoặc Firestore thật. Khi thi, bảng nối không nhận khóa để báo đúng sai. Cơ chế chấm hiện tại vẫn tải dữ liệu đề và đáp án về máy khách. Game Mode độc lập thuộc giai đoạn D.

## Chạy lại

```powershell
node --experimental-test-module-mocks --test tests/*.test.mjs src/modules/exam-studio/importer/documentAnalyzer.test.js
npm.cmd run build -- --outDir "$env:TEMP/edu-phase-test/studio-B"
node tests/studioApp.local.mjs
node tests/studioPdf.local.mjs
```

Hai bài tích hợp dùng STUDIO_TEST_DEPS trỏ đến thư mục phụ thuộc thử nghiệm riêng. Bài PDF cần STUDIO_PDF trỏ đến đề Hoclieu lớp 2 học kỳ 1 và STUDIO_MP3 trỏ đến tệp nghe để chạy cả bước tải lên.
