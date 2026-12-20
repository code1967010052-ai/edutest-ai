# Exam Studio · Nhập đề, ghép tài liệu giáo viên và phân bổ điểm

## Cách dùng

1. Tải đề hoặc dán văn bản. Khi có tài liệu đã phân tích, chọn Tiếp tục Exam Studio để quay lại bản đang chỉnh sửa. Mục Xem nội dung nguồn giữ văn bản trích xuất.
2. Mở Ghép đáp án trong Studio. Xem số thẻ, thành phần, đáp án đã ghép, script, lời giải và cảnh báo. Chọn số câu hoặc cặp để đến vị trí cần kiểm tra. Các trường Audio Script, lời giải và hướng dẫn chấm chỉnh được trong Studio.
3. Muốn áp dụng một khóa đã sửa, nhập khóa ở mục Ghép đáp án, chọn Phân tích và ghép lại đáp án rồi xác nhận. Có thể hoàn tác. Mở bản đã lưu không tự chạy lại thao tác thay thế.
4. Nhập tổng mong muốn rồi chọn Chia điểm. Studio chia điểm theo đơn vị 0,01. Các đơn vị đầu nhận thêm 0,01 nếu có dư. Một cặp nối là một đơn vị. Các câu khác tính theo điểm toàn câu. Không tính ví dụ và khối hướng dẫn. Chỉnh thủ công không tự cân đối lại.

## Kiểm thử ngày 21/12/2026

| Tệp thật | Kết quả |
| --- | --- |
| End-of-term test 1 (Semester 1).docx | 5 Task, 15 đáp án và 8 đoạn nghe. Câu 4 Task 2 có 7 ảnh cho 3 nhãn lựa chọn. Cần đối chiếu ảnh và chọn lại đáp án. |
| End-of-term test 1 (Semester 1) .docx (có khoảng trắng trước phần mở rộng) | 9 Task, 24 đáp án và 12 đoạn nghe. Task V yêu cầu True/False nhưng khóa V là ba câu hỏi viết. Task VI yêu cầu câu viết nhưng khóa VI là F, T, T. Sáu vị trí để trống. |
| Hoclieu_END-OF-TERM TEST (SEMESTER 1).pdf | 4 trang, 2 Section, 7 Task, 20 thẻ và 25 thành phần. Giữ 26/26 ảnh và tổng 6,25 trước khi chia. Không có khóa riêng trong PDF. |

Cả hai Word được kiểm tra bằng bộ trích xuất DOCX V2, đóng gói và khôi phục trực tiếp. Kiểm tra lưu chính thức vẫn chặn các câu chưa xác nhận. Ảnh Word dung lượng lớn được nén trên bản sao lúc lưu. Ảnh gốc trong bản nhập cục bộ vẫn giữ nguyên. Tệp sau đóng gói lần lượt khoảng 700.821 và 504.193 byte.

- 25/25 kiểm thử Node đạt. Có kiểm tra 10 điểm cho 3, 25 và 30 thành phần, 20 điểm cho 25 thành phần, số thập phân dấu phẩy, điểm quá nhỏ, sửa tay, thiếu khóa, khóa trùng, bảng, ID và thứ tự thẻ.
- Kiểm thử React và DOM đạt. Kiểm tra dán ảnh, văn bản, ẩn nguồn, ghép lại sau xác nhận, hoàn tác, kéo thả, điều hướng hai chế độ, giữ điểm và dữ liệu khi mở lại, luồng thi và luyện tập. Các phép thử clipboard sử dụng sự kiện mô phỏng.
- Build Vite và git diff --check đạt. Cảnh báo gói JS chính 1.507,98 KB trước gzip.
- Không có trình duyệt kết nối để xác nhận trực quan tràn ngang, font chữ hoặc thao tác trên thiết bị thật. Firestore và upload được mô phỏng. Không thử ghi dữ liệu thật. Không thay đổi xác thực, Rules, Drive hay triển khai.
- Ghép bằng quy tắc dựa trên nội dung trích xuất. Bảng phức tạp, ảnh quét thiếu lớp chữ hoặc cách đánh số không rõ vẫn cần kiểm tra. Studio không tạo MP3 từ văn bản. Ứng dụng hiện vẫn chấm trên máy khách, dữ liệu khóa không được bảo mật ở cấp máy chủ chỉ bằng việc ẩn giao diện.

## Tệp thay đổi trong đợt này

- src/App.jsx và src/index.css điều phối nhập, hiển thị, dán và thao tác nhiều lựa chọn.
- Trong src/modules/exam-studio/importer/, các tệp mới studioImport.js, teacherMaterial.js, MaterialPanel.jsx, choices.js, scores.js và Scores.jsx phụ trách chuẩn hóa đầu vào V2, ghép, thống kê, chọn nhiều đáp án và chia điểm.
- Trong cùng thư mục, documentAnalyzer.js nhận dấu phân cách Section. builder.js giữ thứ tự thẻ từ. structure.js giữ đáp án khi đổi thứ tự lựa chọn. studioModel.js quản lý điểm mong muốn, đóng gói và xác thực. ImportReviewWorkspace.jsx, IssueBar.jsx, MatchingEditor.jsx và Practice.jsx tích hợp các điều khiển.
- Kiểm thử gồm tests/material.test.mjs, tests/studioWord.local.mjs, tests/studioPdf.local.mjs và tests/studioApp.local.mjs. Các thay đổi A–D và đợt chỉnh giao diện trước vẫn ở workspace.

## Chạy lại

Dùng STUDIO_TEST_DEPS cho phụ thuộc kiểm thử React và canvas, STUDIO_DOM_DEPS cho jsdom, STUDIO_PDF và STUDIO_MP3 cho các tệp thật. STUDIO_WORD_DIR mặc định là Downloads của tài khoản hiện tại. Nếu thay thư mục, thêm dấu / ở cuối.

```powershell
node --experimental-test-module-mocks --test tests/*.test.mjs src/modules/exam-studio/importer/documentAnalyzer.test.js
node tests/studioApp.local.mjs
node tests/studioWord.local.mjs
node tests/studioPdf.local.mjs
npm.cmd run build -- --outDir "$env:TEMP/edu-phase-test/studio-key"
git diff --check
```
