# EDUTEST AI – EXAM STUDIO: KIẾN TRÚC & KẾ HOẠCH TRIỂN KHAI

> **Trạng thái:** Giai đoạn 1 — Phân tích kiến trúc & lập kế hoạch (chưa chỉnh sửa mã nguồn, chưa thay đổi Firebase Rules, không migration production).
> **Nguyên tắc nền tảng:** Bảo toàn 100% tính năng hiện có (`App.jsx`, `EduTestVisuals.jsx`, `api/google/*`, `api/listening/*`, dữ liệu Firestore v1), tách hoàn toàn module mới ra khỏi `src/App.jsx`, chỉ dùng `schemaVersion: 2` cho đề mới thông qua adapter tương thích ngược.

---

## 1. Phân tích Repository & Kiến trúc hiện tại

### 1.1 Cấu trúc hiện có
- **Frontend:** Vite 5.4 + React 18.3 + Tailwind CSS 3.4 + `lucide-react` + `mammoth` 1.8 + `firebase` 11.0. PDF.js 3.11.174 và MathJax 3 nạp động qua CDN.
- **Monolith:** `src/App.jsx` (~12.200 dòng, ~740 KB) gộp toàn bộ: parser Word/PDF/Primary, quản lý state (hơn 100 `useState`), CRUD Firestore, tạo/sửa đề, giao bài, thi trực tuyến, chấm tự động/thủ công, báo cáo, quản trị.
- **UI Visuals:** `src/components/EduTestVisuals.jsx` (~30 KB) — bảo toàn nguyên vẹn.
- **Backend Serverless (`api/`):** Vercel Functions dùng `firebase-admin` 13.4:
  - `api/_lib/firebaseTeacher.js`: xác thực Firebase Auth Email/Password + kiểm tra liên kết `listeningUid` + quota `edutest_listening_quotas`.
  - `api/_lib/drive.js`, `api/google/*`, `api/listening/*`: tải MP3 theo chunk 1 MiB (tối đa 50 MB) lên Google Drive và proxy stream `Range` (`/api/listening/audio?id=...`).

### 1.2 Mô hình dữ liệu Firestore hiện tại (v1)
Tất cả nằm dưới `artifacts/edutest-ai-ca2d3/public/data/`:
- `teachers`, `workspaces`, `classes`, `students`, `folders`
- `exams`: `{ workspaceId, ownerId, ownerName, folderId, title, grade, subject, description, duration, totalScore, questions[], createdAt, updatedAt }` (chưa có `schemaVersion`).
- `exam_drafts`: bản nháp tự động lưu khi soạn.
- `assignments`: `{ examId, examTitle, grade, subject, duration, totalScore, startTime, endTime, targetType, classId, assignedStudentIds[], maxAttempts, examPassword, monitorMode, verifyIdentity, shuffleMode, shuffleQuestionIds[], showScoreMode, showAnswerMode, shareCode, ... }`.
- `submissions`: lưu bài nộp, `autoScore`, `essayScores`, `finalScore`, `status`.

### 1.3 Cấu trúc câu hỏi hiện tại (v1) & các điểm nghẽn chính
- **5 dạng câu hiện có (`QUESTION_TYPE_LABELS`):** `mcq`, `true_false`, `short`, `error_correction`, `essay` (cũ có `word_bank` map về `short`).
- **4 luồng nhập hiện có:** Gemini AI (`callGeminiExtractOrGenerate`), Word không AI (`eduReadWordBlocks`/`eduParseWordBlocks`), PDF khoanh tay (`EduManualPdfImporter`), và Primary Mode (`createMode === 'primary'`).
- **Điểm nghẽn cần giải quyết trong Exam Studio:**
  1. **Monolith `App.jsx`:** Mọi tính năng mới nhồi thêm sẽ làm giảm tốc độ render và tăng rủi ro hồi quy.
  2. **Giới hạn 1 MB/document của Firestore:** Lưu nhiều ảnh gốc base64 trực tiếp trong `exams.questions[]` dễ chạm ngưỡng 1 MB với đề Tiếng Anh tiểu học nhiều tranh minh họa.
  3. **Bảo mật đáp án phía trình duyệt:** Luồng thi v1 tải cả `exam.questions` (kèm `answer`, `statements[].answer`, `correctionText`, `explanation`) về trình duyệt học sinh và gọi `evaluateSubmission()` ở client.
  4. **Thiếu cấu trúc rich layout & media:** Chưa bảo toàn bảng biểu gốc, tọa độ PDF, ảnh gốc DOCX (`word/media/*`), và chưa có mô hình chấm từng ý con (sub-items) thống nhất cho 24 dạng câu hỏi.

---

## 2. Kiến trúc tổng thể Exam Studio

Một nguồn dữ liệu duy nhất (**Unified Exam Schema v2**) cấp cho **3 trình hiển thị độc lập**:

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    IMPORT ENGINE (Module 2)                             │
│  DOCX (JSZip+Mammoth) │ PDF (PDF.js coords) │ Images │ AI Classifier*   │
│         ├── Original Paper Mode (overlay trên trang gốc)                │
│         └── Smart Interactive Mode (khối câu hỏi có cấu trúc)           │
└───────────────────────────────┬─────────────────────────────────────────┘
                                ▼
┌─────────────────────────────────────────────────────────────────────────┐
│             UNIFIED EXAM SCHEMA v2 + V1 ADAPTER (Module 1)              │
│   exam.schemaVersion = 2  │  blocks/sections/items  │  answerKey tách   │
└───────────┬───────────────────┬────────────────────────┬────────────────┘
            ▼                   ▼                        ▼
   ┌─────────────────┐  ┌────────────────┐      ┌─────────────────┐
   │ EXAM STUDIO     │  │ LISTENING      │      │ QUESTION ENGINE │
   │ 3-Column Editor │  │ STUDIO         │      │ 24 Question     │
   │ (Module 3)      │  │ (Module 5)     │      │ Types (Module 4)│
   └────────┬────────┘  └───────┬────────┘      └────────┬────────┘
            └───────────────────┴────────────────────────┘
                                ▼
        ┌───────────────────────┼───────────────────────┐
        ▼                       ▼                       ▼
┌───────────────┐       ┌───────────────┐       ┌───────────────┐
│  PAPER MODE   │       │   GAME MODE   │       │  PRINT MODE   │
│  (Azota-like) │       │ (Wayground)   │       │  (A4 / PDF)   │
│  (Module 6)   │       │  (Module 7)   │       │  (Module 8)   │
└───────────────┘       └───────────────┘       └───────────────┘
```
*\*AI chỉ nhận diện & phân loại cấu trúc; không viết lại đề, không thay ảnh gốc bằng emoji/ảnh AI, không tự đoán đáp án khi thiếu.*

### Nguyên tắc tích hợp vào `src/App.jsx`
- `src/App.jsx` chỉ giữ vai trò shell điều hướng (thêm nút/route mở `ExamStudioShell` và chọn renderer theo `exam.schemaVersion === 2`).
- Toàn bộ mã mới đặt trong `src/studio/*` và `api/exam/*` (tuỳ chọn cho secure paper delivery & server grading, dùng lại `firebase-admin` có sẵn, **không sửa Firebase Rules**).
- Các đề v1 không có `schemaVersion` tiếp tục chạy luồng cũ hoặc mở xem/chỉnh qua Adapter v1↔v2 trong bộ nhớ mà không ghi đè dữ liệu production.

---

## 3. Thiết kế Unified Question Schema (v2)

### 3.1 Cấu trúc Document `ExamDocumentV2`
```js
{
  schemaVersion: 2,
  // Bảo toàn 100% metadata v1 để tương thích Kho đề, Thư mục, Giao bài, Báo cáo
  workspaceId, ownerId, ownerName, folderId,
  title, grade, subject, description, duration, totalScore,
  createdAt, updatedAt,

  studio: {
    renderMode: 'smart_interactive', // 'original_paper' | 'smart_interactive'
    locale: 'bilingual',             // 'vi' | 'en' | 'bilingual'
    schoolName: '',
    className: '',
    typography: { fontFamily: 'Plus Jakarta Sans', fontSize: 15, lineHeight: 1.6, align: 'left' },
    pageAssets: [                    // Ảnh trang gốc cho Original Paper Mode (lưu URL Drive/Storage hoặc ref)
      { id: 'pg_1', pageIndex: 1, imageAssetId: 'asset_pg1', width: 1240, height: 1754 }
    ],
    assets: {                        // Kho tài nguyên ảnh/bảng/audio gốc tách biệt khỏi prompt
      asset_img1: {
        id: 'asset_img1', kind: 'image', source: 'docx_media', // 'docx_media'|'pdf_crop'|'upload'|'drive'
        url: '', mime: 'image/png', width: 640, height: 420,
        alt: '', caption: '', displayWidthPct: 100, align: 'center'
      }
    },
    listening: {
      defaultMaxPlays: 2,            // 0 = không giới hạn, 2, 3
      playbackRates: [0.8, 1, 1.2],
      tracks: [                      // Audio cấp Task hoặc cấp Câu
        {
          id: 'trk_1', scope: 'section', targetId: 'sec_1',
          sourceType: 'uploaded',    // 'uploaded' | 'tts_generated' | 'url'
          url: '/api/listening/audio?id=...', maxPlays: 2, defaultRate: 1,
          scriptSegments: [          // Hội thoại nhiều người + khoảng nghỉ
            { id: 'seg_1', speaker: 'Anna', voice: 'en-US-female', text: '...', pauseAfterMs: 1200 }
          ]
        }
      ]
    },
    sections: [
      {
        id: 'sec_1',
        order: 0,
        title: 'PART I. LISTENING',
        instructions: { en: 'Listen and tick A, B or C.', vi: 'Nghe và đánh dấu A, B hoặc C.' },
        sharedMedia: {               // Tài nguyên dùng chung cả nhóm câu hỏi
          assetIds: ['asset_img1'],
          passageHtml: '',
          tableData: null,           // { headers: [], rows: [[{ html, colspan, rowspan, align }]] }
          audioTrackId: 'trk_1'
        },
        examples: [                  // Example tách riêng, luôn 0 điểm, không tính vào tổng câu
          { id: 'ex_1', label: 'Example (0 pt)', promptHtml: '0. Where is he from?', assetIds: [], sampleAnswer: 'A' }
        ],
        itemIds: ['q_1', 'q_2']
      }
    ],
    items: [ /* QuestionItemV2[] */ ],
    teacherPrivate: {                // KHÔNG gửi xuống client khi học sinh đang thi
      rawAudioScript: '',
      rawAnswerKey: '',
      answerKeyMap: {                // Tách toàn bộ đáp án chuẩn vào 1 nhánh duy nhất để strip 1 lần
        q_1: {
          mode: 'auto',              // 'auto' | 'partial' | 'manual' | 'missing'
          correct: 'opt_b',          // tùy theo questionType (xem bảng 3.2)
          acceptedVariants: [],      // biến thể đáp án chấp nhận
          subKeys: {},               // đáp án & điểm từng ý con (sub-items)
          explanationHtml: '',
          explanationAssetIds: []
        }
      }
    }
  },

  // Projection v1 read-only nhẹ cho các bảng thống kê cũ không bị crash
  questions: [ /* minimal v1 fallback summary hoặc adapter sinh động */ ]
}
```

### 3.2 Cấu trúc `QuestionItemV2` & Bảng ánh xạ 24 dạng câu hỏi
```js
{
  id: 'q_1',
  sectionId: 'sec_1',
  order: 0,
  questionRef: '1',
  type: 'single_choice',             // 1 trong 24 loại bên dưới
  isExample: false,                  // true => 0 điểm, bỏ qua khi chấm & đếm câu
  points: 0.25,                      // hỗ trợ điểm lẻ 0.25 / 0.5 / 0.75 / 1
  scoringMode: 'all_or_nothing',     // 'all_or_nothing' | 'per_subitem' | 'manual'
  promptHtml: '',                    // giữ nguyên <u>, <b>, <i>, <sup>, <sub>, công thức
  instructions: { en: '', vi: '' },
  assetIds: [],                      // ảnh gốc gắn trực tiếp cho câu
  tableData: null,                   // bảng biểu chỉnh sửa được
  audioTrackId: '',                  // audio riêng cho câu (nếu có)
  overlayRect: null,                 // { pageId, x, y, w, h } (chuẩn hóa 0..1) cho Original Paper Mode
  config: {},                        // payload riêng theo từng type
  subItems: []                       // [{ id, label, points }] cho chấm điểm thành phần
}
```

| Nhóm | `type` (24 dạng) | `config` (Student-safe) | `answerKeyMap[id].correct` | Chế độ chấm |
|---|---|---|---|---|
| **Trắc nghiệm** | `single_choice` | `options[{id, html, assetId}]` | `optId` | Auto |
| | `multiple_choice` | `options[{id, html, assetId}]`, `minSelect/maxSelect` | `optId[]` | Auto / Partial |
| | `image_choice` | `options[{id, assetId, label}]`, `gridCols` | `optId` hoặc `optId[]` | Auto |
| **Đúng / Sai** | `true_false` | `statements[{id, html, assetId}]` | `{[stId]: 'T'\|'F'}` | Per sub-item |
| | `image_true_false` | `statements[{id, assetId, caption}]` | `{[stId]: 'T'\|'F'}` | Per sub-item |
| **Ghép / Phân loại** | `matching` | `left[{id, html}]`, `right[{id, html}]` | `{[leftId]: rightId}` | Per sub-item |
| | `image_matching` | `left[{id, assetId, label}]`, `right[{id, html, assetId}]` | `{[leftId]: rightId}` | Per sub-item |
| | `audio_matching` | `left[{id, audioTrackId, label}]`, `right[{id, html, assetId}]` | `{[leftId]: rightId}` | Per sub-item |
| | `drag_and_drop` | `tokens[{id, html, assetId}]`, `zones[{id, label, rect?}]` | `{[zoneId]: tokenId[]}` | Per sub-item |
| | `ordering` | `items[{id, html, assetId}]` | `itemId[]` | Auto / Partial |
| | `categorize` | `categories[{id, title}]`, `items[{id, html, assetId}]` | `{[itemId]: catId}` | Per sub-item |
| **Nghe (Listening)** | `listen_and_number` | `audioTrackId`, `pictures[{id, assetId, label}]` | `{[picId]: number}` | Per sub-item |
| | `listen_and_complete` | `audioTrackId`, `templateWithBlanks`, `blanks[{id, maxLen}]` | `{[blankId]: string[]}` | Per sub-item + variants |
| **Điền từ & Sắp xếp** | `fill_in_blanks` | `templateWithBlanks`, `blanks[{id, hint}]`, `wordBank?` | `{[blankId]: string[]}` | Per sub-item + variants |
| | `grouped_fill_in_blanks` | `passageWithBlanks`, `wordBank[]`, `blanks[{id, qRef}]` | `{[blankId]: string[]}` | Per sub-item + variants |
| | `unscramble_letters` | `scrambledChars[]`, `hintAssetId?`, `wordLength` | `string[]` | Auto + variants |
| | `unscramble_sentences` | `chunks[{id, text}]`, `punctuationHint?` | `string[]` | Auto + variants |
| **Đọc hiểu** | `reading_passage` | `passageHtml`, `assetIds`, `childQuestionIds[]` | Chấm theo từng `childQuestion` | Per sub-item |
| **Tương tác hình** | `hotspot` | `baseAssetId`, `zones[{id, shape, coords}]`, `multiSelect` | `zoneId[]` | Auto / Partial |
| | `labeling` | `baseAssetId`, `pins[{id, x, y}]`, `labelBank?` | `{[pinId]: string[]}` | Per sub-item + variants |
| **Tự luận & Kỹ năng** | `drawing` | `canvasBgAssetId?`, `canvasSize`, `tools[]` | `rubricText` / `sampleAssetId` | Manual |
| | `open_ended_writing` | `minWords?`, `maxWords?`, `allowImageUpload` | `rubricText` / `sampleAnswer` | Manual |
| | `speaking_recording` | `maxDurationSec`, `maxAttempts`, `promptAudioId?` | `rubricText` / `referenceText` | Manual |
| | `teacher_manual_grading` | `allowText`, `allowImage`, `rubricCriteria[{id, label, maxPts}]` | `rubricCriteria` | Manual (per criterion) |

> **Quy tắc thiếu đáp án:** Nếu tài liệu nhập không có đáp án cho câu nào, `answerKeyMap[id].mode = 'missing'` và gắn cờ cảnh báo vàng cho giáo viên kiểm tra — **tuyệt đối không tự suy đoán**.

### 3.3 Chiến lược lưu tài nguyên (tránh giới hạn 1 MB Firestore)
- Ảnh nhỏ (<80 KB) vẫn có thể hoạt động tạm trong draft cục bộ; khi lưu đề nhiều ảnh/bảng/PDF, ưu tiên tải asset ảnh/audio lên kho lưu trữ hiện có (Firebase Storage đã có `storageBucket: edutest-ai-ca2d3.firebasestorage.app` hoặc Google Drive proxy qua `/api/listening/*` nếu mở rộng sau khi duyệt) và chỉ lưu `url` + metadata kích thước trong Firestore. Nếu chạy chế độ không Storage, cảnh báo dung lượng document trước ngưỡng 850 KB và nén ảnh an toàn (giữ nguyên ảnh gốc, không thay bằng AI/emoji).

---

## 4. Phân rã thành 9 Module độc lập

### Module 1: Schema Core, V1↔V2 Adapter & Grading Engine
- **Phạm vi:** Định nghĩa Schema v2, validator, adapter hai chiều v1↔v2 (đọc đề cũ không mất dữ liệu, xuất fallback an toàn), hàm strip `teacherPrivate` trước khi gửi xuống học sinh, và bộ chấm điểm thống nhất (auto, per sub-item, partial, variants, manual override, làm tròn 2 chữ số thập phân).
- **Danh sách file:**
  - `src/studio/schema/examSchemaV2.js`
  - `src/studio/schema/questionTypes.js` (registry 24 loại câu)
  - `src/studio/schema/v1Adapter.js` (`v1ExamToV2`, `v2ExamToV1Projection`)
  - `src/studio/schema/studentSanitizer.js` (`stripAnswerKeyForStudent`)
  - `src/studio/grading/gradeEngine.js`
- **Cấu trúc dữ liệu:** `ExamDocumentV2`, `QuestionItemV2`, `GradeResultV2 { totalEarned, totalMax, breakdownByItem, breakdownBySubItem, pendingManualCount }`.
- **Tiêu chí nghiệm thu:**
  - Mọi đề v1 hiện có chuyển sang v2 và ngược lại không mất trường (`mcq`, `true_false`, `short`, `error_correction`, `essay`, `groupId`, `groupStem`, `imageUrl`, `optionImages`, `mediaUrl`, `maxPlays`).
  - `stripAnswerKeyForStudent()` loại bỏ 100% `teacherPrivate`, `answer`, `acceptedVariants`, `explanation` khỏi object gửi tới Paper/Game Mode.
  - Unit test cho toàn bộ 24 dạng câu (điểm lẻ `0.25/0.5/0.75`, Example 0đ, thiếu đáp án `mode: 'missing'`).
- **Phương án rollback:** Các file độc lập trong `src/studio/schema/*` và `src/studio/grading/*`; tắt feature flag `ENABLE_EXAM_STUDIO` để `App.jsx` bỏ qua hoàn toàn.

---

### Module 2: Import Engine (DOCX, PDF, Image — 2 chế độ nhập)
- **Phạm vi:** Trích xuất trung thực tài liệu gốc vào `ExamDocumentV2` theo 2 chế độ:
  1. **Original Paper Mode:** Render trang PDF/ảnh gốc (giữ nguyên 100% bố cục, hình ảnh, bảng biểu) và cho phép đặt vùng tương tác (`overlayRect`) lên đúng tọa độ câu hỏi.
  2. **Smart Interactive Mode:** Phân tích cấu trúc tài liệu thành `sections`, `examples`, `items`, `assets` (ảnh gốc), `tableData` (bảng gốc), tách riêng `rawAudioScript` và `rawAnswerKey`.
- **Chi tiết kỹ thuật từng định dạng:**
  - **DOCX:** Thêm `jszip` (chỉ sau khi được duyệt) + `mammoth` hiện có. `JSZip` giải nén `word/document.xml`, `word/_rels/document.xml.rels`, `word/media/*` để trích xuất **ảnh gốc nguyên chất** (PNG/JPG/EMF→PNG), vị trí neo ảnh theo đoạn/ô bảng, và cấu trúc `<w:tbl>` (colspan/rowspan/căn lề); kết hợp `mammoth` giữ inline formatting (`<u>`, `<b>`, `<i>`, `<sup>`, `<sub>`).
  - **PDF:** Dùng `PDF.js` để: (a) render trang nét cao phục vụ Original Paper Mode và cắt vùng ảnh minh họa gốc (`cropRegion`), (b) đọc `getTextContent()` kèm ma trận tọa độ `(x, y, width, height)` và `getOperatorList()` để phát hiện hình ảnh nhúng, cột, bảng, tiêu đề, nhóm câu hỏi.
  - **Hình ảnh (PNG/JPG/WEBP):** Nạp trực tiếp làm trang gốc (Original Paper Mode) hoặc cắt vùng gắn vào từng câu/nhóm (Smart Interactive Mode).
  - **Vai trò AI (tùy chọn):** Chỉ gửi cấu trúc/tọa độ đã trích xuất để **gợi ý phân loại** dạng câu (1 trong 24 loại), gom nhóm dùng chung ảnh/đoạn văn, nhận diện ranh giới Example/Audio Script/Answer Key. **Cấm AI viết lại nội dung câu hỏi, cấm sinh ảnh thay thế, cấm tự điền đáp án khi tài liệu gốc không có.**
- **Danh sách file:**
  - `src/studio/import/docxExtractor.js` (JSZip + Mammoth: text, media, tables, layout)
  - `src/studio/import/pdfLayoutAnalyzer.js` (PDF.js: page render, text coords, image/table detection)
  - `src/studio/import/structureParser.js` (tách Part/Task, Example, Audio Script, Answer Key, nhóm chung media)
  - `src/studio/import/aiClassifier.js` (AI chỉ phân loại & gắn nhãn cấu trúc, giữ nguyên text/ảnh gốc)
  - `src/studio/import/ImportStudioModal.jsx` (chọn Original Paper vs Smart Interactive + xem trước tài nguyên trích xuất)
- **Cấu trúc dữ liệu:** `ImportBundle { sourceType, pages[], extractedAssets[], rawBlocks[], detectedTables[], sections[], teacherPrivate, warnings[] }`.
- **Tiêu chí nghiệm thu:**
  - Nhập đề DOCX tiểu học có ảnh trong bảng (ví dụ Listen & Tick 3 tranh A/B/C): giữ đủ 100% ảnh gốc, đúng vị trí câu, giữ bảng biểu, tách đúng Example (0đ), Audio Script và Answer Key.
  - Nhập PDF đề thi có hình vẽ: hiển thị đúng trang gốc trong Original Paper Mode và cắt được vùng ảnh rõ nét trong Smart Interactive Mode.
  - Khi thiếu Answer Key: giữ `mode: 'missing'`, hiển thị danh sách cảnh báo, không tự bịa đáp án.
- **Phương án rollback:** Luồng nhập v1 (`ai_file`, `primary`, `EduManualPdfImporter`, `eduParseWordBlocks`) giữ nguyên trong `App.jsx`; gỡ nút gọi `ImportStudioModal` là quay về nguyên trạng.

---

### Module 3: Exam Studio Editor (Giao diện 3 cột)
- **Phạm vi:** Trình soạn đề trực quan 3 cột độc lập hoàn toàn với `App.jsx`:
  - **Cột trái (Structure & Outline):** Cây Part/Task, danh sách câu hỏi, kéo thả đổi thứ tự câu/phần, thêm/nhân bản/xóa câu, huy hiệu cảnh báo câu thiếu đáp án, bật/tắt Example (0đ).
  - **Cột giữa (Visual Canvas):** Sửa văn bản trực tiếp (rich inline: gạch chân phát âm, đậm/nghiêng, căn lề, font, line-height), thêm/xóa/thay thế/kéo chỉnh kích thước ảnh gốc, sửa ô bảng biểu trực tiếp, hỗ trợ cả chế độ **Original Paper Overlay** (kéo vẽ hộp tương tác trên ảnh trang gốc) và **Smart Interactive Canvas**; thanh công cụ **Undo/Redo** (history stack 50 bước), **Auto-save** (debounce 2s vào `exam_drafts`), chuyển đổi **Preview Desktop / Tablet / Mobile**.
  - **Cột phải (Inspector / Properties):** Thuộc tính của thành phần đang chọn: dạng câu (24 loại), điểm số lẻ (`0.25/0.5/0.75/1`) & điểm thành phần, đáp án & biến thể chấp nhận, hướng dẫn song ngữ (EN/VI), gắn audio/MP3 & Audio Script, cấu hình ảnh (căn lề, chiều rộng %).
- **Danh sách file:**
  - `src/studio/editor/ExamStudioShell.jsx` (layout 3 cột + topbar Undo/Redo/Auto-save/Preview viewport)
  - `src/studio/editor/OutlineSidebar.jsx` (cột trái, drag-and-drop)
  - `src/studio/editor/VisualCanvas.jsx` (cột giữa, Smart Interactive + Original Paper Overlay)
  - `src/studio/editor/PropertyInspector.jsx` (cột phải)
  - `src/studio/editor/TableBlockEditor.jsx` (chỉnh sửa bảng biểu)
  - `src/studio/editor/ImageAssetEditor.jsx` (thay thế, crop, resize, căn lề ảnh gốc)
  - `src/studio/editor/useStudioHistory.js` (Undo/Redo + debounced autosave)
- **Cấu trúc dữ liệu:** `StudioEditorState { doc: ExamDocumentV2, selectedNode: { kind, id }, viewport: 'desktop'|'tablet'|'mobile', past[], future[], dirty, saveStatus }`.
- **Tiêu chí nghiệm thu:**
  - Thao tác sửa text, ảnh, bảng, kéo thả thứ tự, nhân bản, Undo/Redo hoạt động mượt trên đề 40 câu có ảnh mà không re-render toàn bộ `App.jsx`.
  - Auto-save lưu và khôi phục nguyên vẹn bản nháp `schemaVersion: 2`.
  - Preview Desktop / Tablet / Mobile phản ánh đúng bố cục hiển thị thực tế.
- **Phương án rollback:** Nút mở Exam Studio chỉ là 1 tab/mode bổ sung; tắt flag là quay về màn hình `create_exam` v1.

---

### Module 4: Question Engine (24 dạng câu hỏi — 4 lớp chuẩn hóa)
- **Phạm vi:** Xây dựng kiến trúc plugin registry cho đủ **24 dạng câu hỏi**. Mỗi dạng câu đăng ký đúng 4 interface chuẩn:
  1. `Editor`: giao diện soạn nội dung, media, đáp án, điểm thành phần.
  2. `PaperRenderer`: hiển thị nghiêm túc kiểu đề giấy.
  3. `GameRenderer`: hiển thị tương tác kiểu trò chơi.
  4. `grade(item, answer, key)`: logic chấm tự động / thành phần / chờ chấm tay.
- **Chia theo 4 gói triển khai con** (giảm rủi ro, dễ kiểm thử từng đợt):
  - **Gói 4A (Cốt lõi Tiểu học — 8 dạng):** `single_choice`, `multiple_choice`, `image_choice`, `true_false`, `image_true_false`, `fill_in_blanks`, `grouped_fill_in_blanks`, `reading_passage`.
  - **Gói 4B (Nghe & Ghép — 7 dạng):** `listen_and_number`, `listen_and_complete`, `matching`, `image_matching`, `audio_matching`, `unscramble_letters`, `unscramble_sentences`.
  - **Gói 4C (Kéo thả & Tương tác hình — 5 dạng):** `drag_and_drop`, `ordering`, `categorize`, `hotspot`, `labeling`.
  - **Gói 4D (Tự luận & Đa phương thức — 4 dạng):** `drawing`, `open_ended_writing`, `speaking_recording`, `teacher_manual_grading`.
- **Danh sách file:**
  - `src/studio/questions/registry.js`
  - `src/studio/questions/choice/*` (Single, Multiple, Image Choice)
  - `src/studio/questions/trueFalse/*` (True/False, Image True/False)
  - `src/studio/questions/matching/*` (Matching, Image/Audio Matching, DragDrop, Ordering, Categorize)
  - `src/studio/questions/listening/*` (Listen & Number, Listen & Complete)
  - `src/studio/questions/text/*` (Fill Blanks, Grouped Fill Blanks, Unscramble Letters/Sentences, Reading Passage)
  - `src/studio/questions/visual/*` (Hotspot, Labeling, Drawing)
  - `src/studio/questions/open/*` (Open Writing, Speaking Recording, Teacher Manual Grading)
- **Cấu trúc dữ liệu:** `QuestionPlugin { type, label, category, createDefault(), Editor, PaperRenderer, GameRenderer, grade }`.
- **Tiêu chí nghiệm thu:**
  - Đủ 24 dạng có đủ 4 thành phần (`Editor`, `PaperRenderer`, `GameRenderer`, `grade`), hỗ trợ điểm thành phần (`subItems`) và không crash khi thiếu ảnh/audio/đáp án.
  - `speaking_recording` có fallback rõ ràng nếu trình duyệt không cấp quyền micro; `drawing` xuất ảnh PNG nhẹ gắn vào bài nộp.
- **Phương án rollback:** Các plugin đăng ký theo danh sách; bất kỳ dạng câu nào có lỗi có thể ẩn khỏi menu tạo mới mà không ảnh hưởng các dạng còn lại.

---

### Module 5: Listening Studio
- **Phạm vi:** Quản lý âm thanh chuyên sâu cho đề tiếng Anh:
  - Upload MP3/WAV/M4A/OGG riêng từng câu hoặc toàn bộ Task (tái sử dụng `api/listening/start`, `chunk`, `audio` hiện có — không sửa auth/quota).
  - Phát audio gốc, xem trước âm thanh ngay trong Studio.
  - Tạo audio từ Audio Script **chỉ khi giáo viên bấm yêu cầu**: hỗ trợ chọn giọng đọc, hội thoại nhiều nhân vật (`speaker`), tốc độ đọc (`0.75x–1.25x`), khoảng nghỉ (`pauseAfterMs`) giữa các câu/lượt.
  - Thiết lập giới hạn số lượt nghe (`0`, `1`, `2`, `3`) áp dụng đồng nhất cho Paper Mode & Game Mode.
- **Chiến lược TTS an toàn (không tăng chi phí bắt buộc):**
  - **Lớp 1 (miễn phí, chạy ngay tại trình duyệt):** Web Speech API (`speechSynthesis`) hỗ trợ xem trước trực tiếp hội thoại nhiều giọng + khoảng nghỉ theo `scriptSegments`.
  - **Lớp 2 (tùy chọn nâng cao sau khi duyệt):** Endpoint serverless `api/listening/tts.js` (dùng Google Cloud TTS / Gemini TTS nếu cấu hình key) để xuất file MP3 thật lưu về kho Drive, đảm bảo mọi thiết bị học sinh nghe giống hệt nhau.
- **Danh sách file:**
  - `src/studio/listening/ListeningStudioPanel.jsx`
  - `src/studio/listening/AudioScriptDialogueEditor.jsx` (hội thoại nhiều nhân vật + khoảng nghỉ)
  - `src/studio/listening/ControlledAudioPlayer.jsx` (trình phát khóa nút khi hết lượt nghe, chỉnh tốc độ, không cho tải xuống)
  - `src/studio/listening/ttsPreviewEngine.js`
- **Cấu trúc dữ liệu:** `ListeningTrack` & `ScriptSegment` trong `ExamDocumentV2.studio.listening.tracks[]`.
- **Tiêu chí nghiệm thu:**
  - Upload MP3 theo Task hoặc theo Câu hoạt động qua `api/listening/*` hiện có.
  - Trình phát khóa chính xác khi hết lượt nghe (không bị đếm nhầm khi Pause/Resume trong cùng 1 lượt), tôn trọng tốc độ phát.
  - Hội thoại nhiều người + khoảng nghỉ phát đúng thứ tự khi giáo viên xem trước.
- **Phương án rollback:** Tách độc lập; nếu tắt Listening Studio, câu nghe quay về ô dán link/upload MP3 cơ bản của v1.

---

### Module 6: Paper Mode (Thi trực tuyến giống Azota) & Bảo mật đáp án
- **Phạm vi:**
  - Giao diện nghiêm túc như đề thi giấy: hiển thị đầy đủ hình ảnh gốc, bảng biểu, đoạn văn, Example (0đ, tách khỏi tổng câu), hỗ trợ cả **Original Paper Mode** (nhập đáp án trực tiếp lên vùng tọa độ trang gốc) và **Smart Interactive Mode**.
  - Responsive điện thoại & máy tính: header cố định (tên đề, lớp, đồng hồ đếm ngược, nút Nộp bài), tự lưu nháp bài làm (`localStorage` + sync an toàn), thanh điều hướng câu (chưa làm / đã làm / đánh dấu xem lại), hộp thoại xác nhận khi còn câu chưa làm.
  - **Không gửi đáp án đúng xuống trình duyệt học sinh khi đang thi:**
    - Thiết kế cặp API serverless mới (tận dụng `firebase-admin` sẵn có trong `package.json`, **không sửa Firebase Rules**):
      - `api/exam/paper.js`: nhận `shareCode` / `assignmentId`, đọc `exams` bằng Admin SDK, chạy `stripAnswerKeyForStudent()` và chỉ trả bản đề **không có `teacherPrivate`/đáp án**.
      - `api/exam/submit.js`: nhận `answersMap`, chấm bằng `gradeEngine.js` ở server, ghi `submissions` và chỉ trả đáp án chi tiết nếu `showAnswerMode` cho phép.
    - *Giai đoạn chuyển tiếp (nếu chưa bật env `FIREBASE_SERVICE_ACCOUNT_JSON` trên bản dev):* fallback về sanitizer phía client kèm cảnh báo rõ cho admin, không làm gãy tính năng cũ.
- **Danh sách file:**
  - `src/studio/paper/PaperExamRunner.jsx`
  - `src/studio/paper/OriginalPaperOverlayView.jsx`
  - `src/studio/paper/PaperQuestionNav.jsx`
  - `src/studio/paper/PaperResultView.jsx` (hỗ trợ công tắc Chỉ hiện điểm / Hiện kèm đáp án & chấm tay/ghi đè điểm giáo viên)
  - `api/exam/paper.js` & `api/exam/submit.js` (dùng chung `gradeEngine` & `studentSanitizer`)
- **Cấu trúc dữ liệu:** `PaperSessionState { assignmentId, studentId, answers, flagged, playCounts, remainingSec, savedAt }` và `SubmissionV2` (mở rộng tương thích `submissions` hiện tại với `schemaVersion: 2`, `subItemScores`, `scoreOverrides`).
- **Tiêu chí nghiệm thu:**
  - Kiểm tra Network/DevTools khi học sinh đang thi: response đề thi **không chứa** `answerKeyMap`, `rawAnswerKey`, `rawAudioScript`.
  - Làm bài mượt trên màn hình 375px (mobile) và 1440px (desktop); tải lại trang vẫn khôi phục bài đã làm; nộp bài chấm đúng điểm lẻ 2 chữ số thập phân.
- **Phương án rollback:** Các bài giao của đề v1 tiếp tục dùng màn hình thi v1 trong `App.jsx`; đề v2 có nút chuyển nhanh về fallback nếu cần.

---

### Module 7: Game Mode (Trò chơi tương tác giống Wayground)
- **Phạm vi:** Dùng chung 100% dữ liệu câu hỏi `ExamDocumentV2` với Paper Mode (loại trừ Example hoặc hiển thị làm màn khởi động 0đ), cung cấp 3 chế độ chơi:
  - **Live Game:** Giáo viên điều khiển/mở phòng bằng mã PIN (đồng bộ qua Firestore sub-doc/collection riêng `game_sessions`, không đụng collection cũ), bảng xếp hạng realtime.
  - **Homework Mode:** Giao bài về nhà có hạn nộp, điểm XP và bảng xếp hạng lớp.
  - **Practice Mode:** Luyện tập cá nhân, có thể xem giải thích sau mỗi câu.
- **Tính năng trải nghiệm:** Chọn Avatar, hệ thống XP (tính theo độ chính xác + tốc độ tùy chọn), Streak (chuỗi đúng), Leaderboard, hiệu ứng đúng/sai & âm thanh ngắn, thanh tiến độ, giải thích đáp án, **công tắc Tắt hiệu ứng/âm thanh** (giảm xao nhãng cho học sinh nhỏ) và **công tắc Không công bố đáp án** (khi dùng kiểm tra).
- **Danh sách file:**
  - `src/studio/game/GameLobby.jsx` (chọn chế độ Live / Homework / Practice + Avatar + cài đặt tắt hiệu ứng/ẩn đáp án)
  - `src/studio/game/GameRunner.jsx` (luồng chơi từng câu, streak, XP, thanh tiến độ, âm thanh)
  - `src/studio/game/GameLeaderboard.jsx`
  - `src/studio/game/gameScoring.js` (quy đổi điểm câu hỏi sang XP + streak, vẫn lưu song song điểm thang 10 chuẩn cho báo cáo giáo viên)
- **Cấu trúc dữ liệu:** `GameConfig { mode: 'live'|'homework'|'practice', effectsEnabled, soundEnabled, revealAnswers, showLeaderboard, timePerQuestionSec? }`, `GameParticipant { studentId, name, avatarId, xp, streak, maxStreak, score, progress }`.
- **Tiêu chí nghiệm thu:**
  - Cùng 1 đề v2 chạy được cả Paper Mode lẫn Game Mode mà không cần nhập lại câu hỏi.
  - Khi bật "Tắt hiệu ứng" không chạy animation/âm thanh; khi bật "Không công bố đáp án" không lộ đáp án đúng trong suốt phiên chơi và màn kết thúc.
- **Phương án rollback:** Game Mode là entry point độc lập trong phần Giao bài/Xem trước; tắt flag không ảnh hưởng Paper Mode hay báo cáo v1.

---

### Module 8: Print Mode (Xuất đề thi để in A4 / PDF)
- **Phạm vi:** Kết xuất cùng dữ liệu `ExamDocumentV2` thành bản in giấy chuẩn trường học Việt Nam:
  - Quốc hiệu / Tên trường / Lớp / Họ tên học sinh / Thời gian làm bài / Khung điểm & lời phê.
  - Giữ nguyên ảnh gốc rõ nét, bảng biểu, dòng Example mẫu, khoảng trống kẻ dòng cho câu điền từ/tự luận.
  - 3 tùy chọn xuất in độc lập: **(1) Đề học sinh** (ẩn Answer Key & Audio Script), **(2) Đáp án & Biểu điểm (Answer Key)**, **(3) Audio Script**.
  - CSS `@media print` chuẩn khổ A4, chống ngắt trang giữa câu/ảnh (`break-inside: avoid`), xuất PDF qua hộp thoại in trình duyệt không cần thư viện nặng.
- **Danh sách file:**
  - `src/studio/print/PrintPreviewModal.jsx`
  - `src/studio/print/PrintExamSheet.jsx`
  - `src/studio/print/print.css`
- **Cấu trúc dữ liệu:** `PrintOptions { paperSize: 'A4', includeHeader, includeAnswerKeySeparatePage, includeAudioScriptSeparatePage, showPointsPerQuestion, fontSizePt }`.
- **Tiêu chí nghiệm thu:**
  - Bản in học sinh không lộ Answer Key / Audio Script; không bị cắt đôi hình ảnh hoặc bảng biểu qua trang.
- **Phương án rollback:** Module thuần hiển thị read-only; gỡ nút "In đề / Xuất PDF" là hoàn tác hoàn toàn.

---

### Module 9: Integration Shell & Feature Flags trong `src/App.jsx`
- **Phạm vi:** Điểm nối tối thiểu (~50–80 dòng) trong `src/App.jsx` để mở Exam Studio Editor, nhận diện `exam.schemaVersion === 2` khi xem/sửa/giao/thi/in, và đặt công tắc `STUDIO_FLAGS` cho phép bật/tắt từng module độc lập.
- **Danh sách file:**
  - `src/studio/featureFlags.js`
  - Chỉnh sửa tối thiểu tại `src/App.jsx` (chỉ thêm lazy-import + điểm gắn component, không xóa/sửa logic cũ).
- **Tiêu chí nghiệm thu:** Tắt toàn bộ `STUDIO_FLAGS` ⇒ ứng dụng hoạt động y hệt bản v38 hiện tại.
- **Phương án rollback:** Đổi flag về `false` hoặc revert duy nhất commit gắn integration trong `src/App.jsx`.

---

## 5. Lộ trình triển khai từng giai đoạn (Phased Roadmap)

Mỗi giai đoạn kết thúc bằng `npm run build` sạch (0 lỗi) và kiểm thử hồi quy trên bộ đề Tiếng Anh tiểu học thực tế (Lớp 2–5 có tranh, bảng, audio, nhóm câu hỏi, Example, Answer Key):

| Giai đoạn | Module | Sản phẩm bàn giao | Điều kiện chuyển giai đoạn |
|---|---|---|---|
| **Phase 1** | Module 1 + Module 9 (flags) | Schema v2, Adapter v1↔v2, Sanitizer, Grading Engine + unit tests | 100% đề v1 mở lại bình thường; unit test chấm 24 dạng pass |
| **Phase 2** | Module 2 (Import Engine) | Nhập DOCX (JSZip+Mammoth), PDF (PDF.js coords), Ảnh; 2 mode Original Paper & Smart Interactive | Đề DOCX/PDF tiểu học giữ nguyên ảnh gốc, bảng, Example, tách đúng Key & Script |
| **Phase 3** | Module 3 + Module 4A | Exam Studio Editor 3 cột (Undo/Redo, autosave, bảng, ảnh, preview 3 màn hình) + 8 dạng câu cốt lõi | Soạn mới, sửa, lưu & mở lại đề v2 ổn định; `App.jsx` không phình thêm |
| **Phase 4** | Module 5 + Module 4B | Listening Studio (upload MP3, giới hạn lượt nghe, tốc độ, hội thoại TTS preview) + 7 dạng Nghe/Ghép/Sắp xếp | Nghe đúng lượt, khóa nút chính xác; đề Listening tiểu học chạy trọn vẹn |
| **Phase 5** | Module 6 + Module 8 | Paper Mode (Azota-style, API tách đáp án & chấm server) + Print Mode (A4) | DevTools không thấy đáp án khi đang thi; bản in A4 chuẩn, không gãy ảnh/bảng |
| **Phase 6** | Module 4C + Module 4D | 9 dạng câu nâng cao (Drag&Drop, Ordering, Categorize, Hotspot, Labeling, Drawing, Writing, Speaking, Manual Rubric) | Chấm tự động + chấm tay điểm thành phần chính xác trên mobile & desktop |
| **Phase 7** | Module 7 (Game Mode) | Wayground-style Game Mode (Live/Homework/Practice, Avatar, XP, Streak, Leaderboard, tắt hiệu ứng, ẩn đáp án) | Chạy chung đề v2 với Paper Mode; kiểm thử hồi quy toàn hệ thống |

### Thư viện cần đề xuất bổ sung (chỉ cài sau khi được phê duyệt ở Phase 2)
- `jszip` (~95 KB): bắt buộc để giải nén `word/media/*` và `word/document.xml` khi nhập DOCX giữ ảnh gốc & bảng biểu. *(Tất cả tính năng còn lại tận dụng `mammoth`, `pdf.js`, `lucide-react`, `firebase-admin` hiện có — không cài thư viện thừa.)*

---

## 6. Rủi ro, Giảm thiểu & Phương án Rollback

| # | Rủi ro | Mức độ | Biện pháp giảm thiểu | Rollback |
|---|---|---|---|---|
| 1 | **Vượt giới hạn 1 MB/document Firestore** khi đề có 20–30 ảnh gốc | Cao | Lưu ảnh qua Storage/Asset URL thay vì nhồi base64 vào Firestore; cảnh báo dung lượng ở mức 850 KB; nén thông minh giữ nguyên ảnh gốc | Giữ cơ chế nén ảnh hiện có & tách asset theo doc con nếu chưa bật Storage |
| 2 | **Lộ đáp án phía client** nếu chưa cấu hình `FIREBASE_SERVICE_ACCOUNT_JSON` cho API serverless | Cao | Mọi đề v2 tách tuyệt đối đáp án vào `teacherPrivate.answerKeyMap`; API `/api/exam/paper` & `/api/exam/submit` chạy server-side khi có Admin SDK; hiển thị cảnh báo rõ nếu đang ở chế độ fallback | Không ảnh hưởng luồng v1; bật lại API ngay khi cấu hình xong env Vercel |
| 3 | **Hồi quy tính năng cũ trong `App.jsx`** (740 KB monolith) | Cao | Không viết code mới trong `App.jsx`; dùng `React.lazy` tách chunk; kiểm thử hồi quy luồng v1 (tạo đề, giao bài, thi, chấm, xuất Excel) sau mỗi Phase | Tắt `STUDIO_FLAGS` hoặc `git checkout` phần integration (<80 dòng) |
| 4 | **DOCX chứa ảnh định dạng EMF/WMF hoặc bảng lồng phức tạp** | Trung bình | Phát hiện định dạng không phải PNG/JPG/WEBP → cảnh báo rõ tên ảnh/vị trí để giáo viên tải thay thế, tuyệt đối không thay bằng emoji/AI | Cho phép chuyển sang Original Paper Mode (xuất PDF từ Word rồi nhập) |
| 5 | **Xung đột dữ liệu production giữa v1 và v2** | Cao | Tuyệt đối không chạy script migration trên DB thật; đề cũ không có `schemaVersion` vẫn đi luồng v1; đề mới gắn `schemaVersion: 2` | Dữ liệu cũ nguyên vẹn 100%; có thể ẩn UI tạo đề v2 mà không mất bất kỳ bản ghi nào |
| 6 | **Khác biệt trình duyệt với Speaking Recording / Web Speech TTS** (iOS Safari, Zalo WebView) | Trung bình | Kiểm tra `MediaRecorder` / `speechSynthesis` khả dụng; phát hiện WebView (đã có sẵn trong `App.jsx`) để nhắc mở bằng Safari/Chrome; audio thật (MP3) luôn được ưu tiên | Fallback nộp bài dạng chữ/ảnh hoặc dùng file MP3 giáo viên tải lên |

---

## 7. Bộ tiêu chí kiểm thử với đề Tiếng Anh Tiểu học thực tế

Trước khi nghiệm thu mỗi giai đoạn, chạy bộ test thực tế tối thiểu gồm 4 mẫu đề Lớp 2–5:
1. **Đề Lớp 2–3 (DOCX có bảng chứa ảnh A/B/C):** kiểm tra giữ nguyên ảnh gốc, đúng vị trí câu, tách Example (0đ), chấm `image_choice` & `listen_and_number`.
2. **Đề Lớp 4 (PDF có hình vẽ & bài đọc điền từ):** kiểm tra Original Paper Mode (đặt vùng tương tác chính xác tọa độ) và Smart Interactive Mode (`grouped_fill_in_blanks`, `true_false`).
3. **Đề Lớp 5 (Listening + Reading + Writing có điểm lẻ `0.25/0.5/0.75`):** kiểm tra giới hạn 2 lượt nghe, khóa nút phát, ẩn Answer Key & Audio Script trong Network, chấm điểm thành phần + ghi đè điểm thủ công.
4. **Hồi quy đề v1 cũ:** mở, chỉnh sửa, giao bài, học sinh làm và nộp bài trên 1 đề v1 đã lưu trước đó để xác nhận 0 lỗi hồi quy.
