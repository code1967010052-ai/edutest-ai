# Primary Exam Studio V2 — Giai đoạn A

Ngày 20/12/2026. Dừng để nghiệm thu trước Giai đoạn B.

## Phạm vi và nguyên nhân

Đã kiểm tra git status và git diff trước khi sửa. App.jsx có thay đổi chưa commit và thư mục importer chưa được Git theo dõi. Giữ nguyên pdfImporter.js, docxImporter.js, mediaBudget.js, adapter và các thay đổi trích xuất ảnh. Không sửa xác thực, phân quyền hay Firebase Rules. Không push hoặc deploy.

- src/App.jsx — Hai nút Quay lại và Thêm câu bị ghép vào một thẻ, làm className thành văn bản và đưa danh sách câu vào flex của thanh sticky. Đã tách nút, thanh công cụ và danh sách, nối lại tên đề, lưu và hủy. Gắn trạng thái nháp và chuyển dữ liệu vừa xác nhận sang preview hiện có.
- src/modules/exam-studio/importer/documentAnalyzer.js — Trước đây chỉ lấy tiêu đề đầu tiên và để các dòng điểm, nhận xét, tiêu đề còn lại tạo Section và Task dự phòng. Nay giữ các dòng đầu đề nhận diện được trong headerBlocks trước khi phân tích nội dung. Nội dung lạ vẫn đi qua bộ phân tích cũ.
- ImportReviewWorkspace.jsx và review.css trong cùng thư mục — Thanh điều hướng cố định, cảnh báo rời, ẩn đề, bố cục xếp dọc màn hình nhỏ, thêm Section và Task, đổi tên Task, nhân bản, tải và thay ảnh câu. Giữ zoom, cắt ảnh, thu gọn, sửa câu, đáp án, điểm, gộp, tách, di chuyển câu và MP3 của Task nghe.
- ReviewBlocks.jsx — Xem và sửa đầu đề, đáp án, kịch bản. Chuyển loại từ các khối này, câu hỏi, ví dụ, đoạn chung và hướng dẫn. Chuyển sang Section tạo Section mới. Khối ngoài Task chuyển thành câu sẽ vào Task đầu tiên. Chưa chuyển ngược trực tiếp tiêu đề Section có Task con.
- useReviewDraft.js — Hoàn tác tối đa 40 thay đổi, làm lại, cảnh báo đóng trang, một nháp IndexedDB cho mỗi tài khoản và workspace trên trình duyệt hiện tại. Lưu cả dữ liệu blob trang và âm thanh cục bộ. Xóa dữ liệu trang web sẽ mất nháp. Bản mở lại không có dữ liệu thô để chạy lại Vision.
- documentAnalyzer.test.js — Hai kiểm thử hồi quy đầu đề và nội dung lạ.

## Kiểm thử

Dùng Hoclieu_END-OF-TERM TEST (SEMESTER 1).pdf lớp 2 trong Downloads vì có 4 trang và bài quiz khớp mô tả. Không đưa PDF vào mã nguồn. Vite phục vụ PDF qua 127.0.0.1:5198. Chạy extractPdfDocument và analyzeExtractedDocument trong Node với PDF.js 3.11.174 và canvas, không gọi Gemini.

| Kiểm tra | Kết quả |
| --- | --- |
| Phân tích | 5 dòng đầu đề riêng, 2 Section, 7 Task, 25 câu/cặp theo nhóm 4+4+4+4+3+3+3 |
| Điểm | 6,25 ở mặc định 0,25 mỗi câu. Không có câu 26 |
| Ảnh | 26 ảnh, 26 ID có tham chiếu |
| React Test Renderer | Nhân bản, hoàn tác, làm lại, thêm Section và Task, chuyển câu thành đầu đề, ẩn và hiện cột gốc đều qua |
| fake-indexeddb | Lưu, xóa trạng thái trong bộ nhớ và mở lại. mediaMap trùng khớp, so sánh byte của cả 4 trang thành công |
| node --test src/modules/exam-studio/importer/documentAnalyzer.test.js | 2/2 qua |
| Babel và git diff --check | Không còn JSXText chứa className trong App.jsx. Không có lỗi khoảng trắng |
| npm.cmd run build -- --outDir %TEMP%/edu-phase-test/build-final | Thành công. Dùng thư mục tạm để giữ dist cũ. Vite cảnh báo thư mục ngoài dự án và chunk trên 500 kB |

Các công cụ kiểm thử tích hợp cài ngoài dự án. Đã dọn tệp thử và dừng máy chủ tạm. Không có phiên trình duyệt khả dụng. Chưa xác minh trực quan ảnh, cuộn, responsive, thao tác chuột/cảm ứng hoặc luồng đăng nhập trên trình duyệt thật. Kiểm thử lưu cục bộ không xác nhận lưu Firestore.

## Giới hạn và việc tiếp theo

- Ba câu Read and write còn Needs Review. Đề thiếu đáp án cho 25 mục và thiếu âm thanh cho 4 Task. Không tự điền.
- Preview hiện dùng adapter cũ. Matching và sắp xếp vẫn có thể chuyển thành short khi qua adapter. Cần giữ bản nháp V2 để bảo toàn cấu trúc. Chưa tích hợp Game, đồng bộ hai chiều với editor cũ, xuất bản trực tiếp hay kiểm thử lưu media trên Firebase. Các dạng tương tác và kiểm thử cuối thuộc B và C.
- **Chưa bảo đảm bí mật đáp án.** App.jsx đăng ký onSnapshot(EXAMS_COL()) đọc toàn bộ dữ liệu tài liệu, startTakingExam dùng exam.questions ở client, logic trộn và chấm đọc q.answer. Không thấy bước lọc đáp án phía máy chủ trong luồng này. Cần tách dữ liệu phát đề khỏi khóa đáp án và chấm ở máy chủ trước khi coi luồng thi là an toàn.
- Nếu đề vượt ngân sách Firestore, cần lưu ảnh ở kho media có kiểm soát truy cập, lưu tham chiếu bền vững và kiểm tra quyền đọc khi mở lại. Không mở rộng Storage Rules.
