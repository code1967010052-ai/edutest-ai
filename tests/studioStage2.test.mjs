// Kiểm thử Stage 2 cho Exam Studio:
// 1. Tự động nhận diện và gắn đúng ảnh A/B/C, True/False, Matching, Sentence Builder từ DOCX (mô phỏng chuẩn cấu trúc "Đề Thi cuối kì 1 ko Speaking.docx")
// 2. Nhận diện linh hoạt Section/Task (Bài 1, Exercise 1, Question 1, Task 1) giữ nguyên nhãn gốc
// 3. Phân biệt chính xác Word Builder ("a / c / t") vs Sentence Builder ("kite / a / It's", "popcorn / I / like", ...)
// 4. Nhận diện chính xác điểm số thập phân dấu phẩy & dấu chấm + cảnh báo chênh điểm
// 5. Chuẩn hóa tọa độ Crop (kể cả sau đổi kích thước khung / cuộn trang) & cắt trực tiếp từ DOCX/PDF
// 6. Bảo toàn nội dung/ảnh/âm thanh khi đổi dạng câu hỏi; UI tinh giản Section/Task/Supplementary & Crop preview

import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { extractDocxDocument } from '../src/modules/exam-studio/importer/docxImporter.js';
import { importStudio } from '../src/modules/exam-studio/importer/studioImport.js';
import { analyzeExtractedDocument, parseScoreSpec } from '../src/modules/exam-studio/importer/documentAnalyzer.js';
import { prepareBuilder, detectSlashBuilderKind, WORD, SENTENCE } from '../src/modules/exam-studio/importer/builder.js';
import { numbered, projectStudio, packStudio, unpackStudio } from '../src/modules/exam-studio/importer/studioModel.js';
import { summarizeImportDocument } from '../src/modules/exam-studio/importer/primaryTaskTypes.js';
import { getNormalizedPagePoint } from '../src/modules/exam-studio/importer/cropHelper.js';

// Tạo file ZIP/DOCX tối giản chuẩn OOXML trong bộ nhớ
function buildZip(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const [name, data] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, 'utf8');
    const rawBuf = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
    const compBuf = zlib.deflateRawSync(rawBuf);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(compBuf.length, 18);
    local.writeUInt32LE(rawBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(local, 30);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(compBuf.length, 20);
    central.writeUInt32LE(rawBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    localParts.push(local, compBuf);
    centralParts.push(central);
    offset += local.length + compBuf.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(files).length, 8);
  eocd.writeUInt16LE(Object.keys(files).length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

// 1x1 PNG hợp lệ với màu khác nhau để phân biệt từng ảnh
function makeTinyPng(seed = 1) {
  const b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const buf = Buffer.from(b64, 'base64');
  // Đánh dấu comment nhẹ bằng cách nối chunk phụ hoặc giữ nguyên PNG hợp lệ
  return Buffer.concat([buf, Buffer.from([seed & 0xff])]);
}

function imgRun(rId) {
  return `<w:r><w:drawing><wp:inline><wp:extent cx="952500" cy="952500"/><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="${rId}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

function textP(txt) {
  const esc = txt.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<w:p><w:r><w:t>${esc}</w:t></w:r></w:p>`;
}

function cellXml(text, rIds = []) {
  const parts = [];
  if (rIds.length) parts.push(`<w:p>${rIds.map(imgRun).join('')}</w:p>`);
  if (text) parts.push(textP(text));
  if (!parts.length) parts.push('<w:p/>');
  return `<w:tc>${parts.join('')}</w:tc>`;
}

function rowXml(cells) {
  return `<w:tr>${cells.map((c) => cellXml(c.text || '', c.rIds || [])).join('')}</w:tr>`;
}

test('Word Builder vs Sentence Builder disambiguation keeps contractions & source order without fabricating answers', () => {
  assert.equal(detectSlashBuilderKind('a / c / t'), WORD);
  assert.equal(detectSlashBuilderKind('z / u / i / q'), WORD);
  assert.equal(detectSlashBuilderKind("kite / a / It's"), SENTENCE);
  assert.equal(detectSlashBuilderKind('popcorn / I / like'), SENTENCE);
  assert.equal(detectSlashBuilderKind('orange / It / is'), SENTENCE);
  assert.equal(detectSlashBuilderKind('jelly / the / Pass / me'), SENTENCE);
  assert.equal(detectSlashBuilderKind("a / van / It's"), SENTENCE);

  // Ngay cả khi câu bị gán nhầm WORD (unscramble_letters), prepareBuilder phải tự sửa sang SENTENCE và không tách từng chữ cái
  const wronglyTyped = prepareBuilder({
    id: 'q-sb-1',
    type: WORD,
    prompt: "kite / a / It's",
    answer: '',
  });
  assert.equal(wronglyTyped.type, SENTENCE);
  assert.deepEqual(
    wronglyTyped.builder.parts.map((p) => p.text),
    ['kite', 'a', "It's"]
  );
  assert.equal(wronglyTyped.answer, '');
  assert.deepEqual(
    wronglyTyped.builder.order,
    wronglyTyped.builder.parts.map((p) => p.id)
  );

  // Word Builder vẫn tách chữ cái đúng cho "a / c / t"
  const wb = prepareBuilder({
    id: 'q-wb-1',
    type: WORD,
    prompt: 'a / c / t',
    answer: '',
  });
  assert.equal(wb.type, WORD);
  assert.deepEqual(
    wb.builder.parts.map((p) => p.text),
    ['a', 'c', 't']
  );
  assert.equal(wb.answer, '');
});

test('parseScoreSpec handles Vietnamese/English commas, decimals, count*unit and totals accurately', () => {
  assert.deepEqual(parseScoreSpec('Put the words in order. (5 câu x 0,5 điểm = 2,5 điểm)'), {
    declaredCount: 5,
    perItemPoints: 0.5,
    declaredTotal: 2.5,
  });
  assert.deepEqual(parseScoreSpec('Listen and choose. (1,5 điểm)\nNghe và chọn. (3 câu x 0,5 điểm)'), {
    declaredCount: 3,
    perItemPoints: 0.5,
    declaredTotal: 1.5,
  });
  assert.deepEqual(parseScoreSpec('PART A. LISTENING – NGHE (2,5 điểm)'), {
    declaredCount: null,
    perItemPoints: null,
    declaredTotal: 2.5,
  });
  assert.deepEqual(parseScoreSpec('Read and answer. (0.75 pt each)'), {
    declaredCount: null,
    perItemPoints: 0.75,
    declaredTotal: null,
  });
});

test('Flexible Section/Task recognition preserves original labels (Bài 1, Exercise 1) without forcing standalone Câu 1 into Task', () => {
  const raw = {
    sourceType: 'docx',
    fileName: 'flexible-labels.docx',
    pageCount: 1,
    pages: [{ pageNumber: 1, docxBlocks: [] }],
    mediaMap: {},
    mediaList: [],
    lines: [
      'PHẦN I. NGHE HIỂU (2,0 điểm)',
      'Bài 1. Listen and choose the correct answer. (2 câu x 1,0 điểm)',
      'Câu 1. What is this? A. Cat B. Dog C. Bird',
      'Câu 2. What color is it? A. Red B. Blue C. Green',
      'PHẦN II. ĐỌC VIẾT (2,0 điểm)',
      'Exercise 1. Rearrange the words to make sentences. (2 câu x 1,0 điểm)',
      "1. kite / a / It's",
      '2. popcorn / I / like',
    ].map((plainText, idx) => ({
      id: `ln_${idx}`,
      pageNumber: 1,
      text: plainText,
      plainText,
      bbox: { x: 0.05, y: (idx + 1) / 12, w: 0.9, h: 0.04 },
      mediaIds: [],
    })),
  };

  const doc = numbered(analyzeExtractedDocument(raw));
  assert.equal(doc.sections.length, 2);
  assert.equal(doc.sections[0].title, 'PHẦN I. NGHE HIỂU (2,0 điểm)');
  assert.equal(doc.sections[0].tasks[0].title, 'Bài 1');
  assert.equal(doc.sections[0].tasks[0].questions.length, 2);
  assert.equal(doc.sections[1].tasks[0].title, 'Exercise 1');
  assert.equal(doc.sections[1].tasks[0].questions.length, 2);
  assert.ok(doc.sections[1].tasks[0].questions.every((q) => q.type === 'sentence_builder'));
  assert.equal(summarizeImportDocument(doc).totalPoints, 4);
  assert.equal(doc.declaredTotalPoints, 4);
});

test('DOCX fixture matching "Đề Thi cuối kì 1 ko Speaking.docx": auto-attaches all 19 images, Sentence Builder, True/False, Matching & 7.5 points', async () => {
  if (!process.env.STUDIO_DOM_DEPS) return;
  const { JSDOM } = createRequire(process.env.STUDIO_DOM_DEPS + '/index.js')('jsdom');
  globalThis.DOMParser = new JSDOM().window.DOMParser;

  // Tạo 19 ảnh đặt tên rõ ràng theo đề mẫu:
  // 1-3: Câu 1 (kite, book, bike); 4-6: Câu 2 (pizza, popcorn, noodles); 7-9: Câu 3 (road, river, rainbow)
  // 10-12: True/False (jam, answer a question, pasta)
  // 13-14: Matching (seaside, sail)
  // 15-19: 5 câu Sentence Builder (popcorn, kite, orange, jelly, van)
  const names = [
    'kite.png', 'book.png', 'bike.png',
    'pizza.png', 'popcorn.png', 'noodles.png',
    'road.png', 'river.png', 'rainbow.png',
    'tf_jam.png', 'tf_question.png', 'tf_pasta.png',
    'match_seaside.png', 'match_sail.png',
    'sb_popcorn.png', 'sb_kite.png', 'sb_orange.png', 'sb_jelly.png', 'sb_van.png',
  ];

  const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${names
  .map(
    (name, idx) =>
      `  <Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${name}"/>`
  )
  .join('\n')}
</Relationships>`;

  const docXml = `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
  xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
  xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
  xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
<w:body>
  ${textP('END-OF-TERM TEST - GRADE 2')}
  ${textP('PART A. LISTENING – NGHE (2,5 điểm)')}
  ${textP('Task 1. Listen and choose the correct answers. (1,5 điểm)')}
  ${textP('Nghe từ và khoanh tròn A, B hoặc C dưới tranh đúng. (3 câu x 0,5 điểm)')}
  <w:tbl>
    ${rowXml([{ text: '1.' }, { text: 'A', rIds: ['rId1'] }, { text: 'B', rIds: ['rId2'] }, { text: 'C', rIds: ['rId3'] }])}
    ${rowXml([{ text: '2.' }, { text: 'A', rIds: ['rId4'] }, { text: 'B', rIds: ['rId5'] }, { text: 'C', rIds: ['rId6'] }])}
    ${rowXml([{ text: '3.' }, { text: 'A', rIds: ['rId7'] }, { text: 'B', rIds: ['rId8'] }, { text: 'C', rIds: ['rId9'] }])}
  </w:tbl>
  ${textP('Task 2. Listen and circle the correct word. (1,0 điểm)')}
  ${textP('Nghe và khoanh tròn từ đúng. (2 câu x 0,5 điểm)')}
  ${textP('1. A. doing a quiz   B. riding a bike   C. colouring a square')}
  ${textP('2. A. juice   B. jam   C. jelly')}

  ${textP('PART B. READING – ĐỌC (2,5 điểm)')}
  ${textP('Task 1. Look, read and tick True or False. (1,5 điểm)')}
  ${textP('Nhìn tranh, đọc và đánh dấu Đúng hoặc Sai. (3 câu x 0,5 điểm)')}
  <w:tbl>
    ${rowXml([{ text: '1. jam', rIds: ['rId10'] }, { text: 'True   False' }])}
    ${rowXml([{ text: '2. answer a question', rIds: ['rId11'] }, { text: 'True   False' }])}
    ${rowXml([{ text: '3. pasta', rIds: ['rId12'] }, { text: 'True   False' }])}
  </w:tbl>
  ${textP('Task 2. Read and match. (1,0 điểm)')}
  ${textP('Đọc và nối câu với tranh phù hợp. (2 câu x 0,5 điểm)')}
  <w:tbl>
    ${rowXml([{ text: '1. I am at the seaside.' }, { rIds: ['rId13'] }])}
    ${rowXml([{ text: '2. Let’s look at the sail!' }, { rIds: ['rId14'] }])}
  </w:tbl>

  ${textP('PART C. WRITING – VIẾT (2,5 điểm)')}
  ${textP('Task 1. Put the words in order. (5 câu x 0,5 điểm = 2,5 điểm)')}
  ${textP('Sắp xếp các từ thành câu hoàn chỉnh.')}
  <w:tbl>
    ${rowXml([{ text: '1. popcorn / I / like' }, { rIds: ['rId15'] }])}
    ${rowXml([{ text: "2. kite / a / It's" }, { rIds: ['rId16'] }])}
    ${rowXml([{ text: '3. orange / It / is' }, { rIds: ['rId17'] }])}
    ${rowXml([{ text: '4. jelly / the / Pass / me' }, { rIds: ['rId18'] }])}
    ${rowXml([{ text: "5. a / van / It's" }, { rIds: ['rId19'] }])}
  </w:tbl>
</w:body>
</w:document>`;

  const files = {
    'word/document.xml': docXml,
    'word/_rels/document.xml.rels': relsXml,
  };
  names.forEach((n, i) => {
    files[`word/media/${n}`] = makeTinyPng(i + 1);
  });

  const zipBuf = buildZip(files);
  const docxFile = new File([zipBuf], 'Đề Thi cuối kì 1 ko Speaking.docx', {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });

  const raw = await extractDocxDocument(docxFile);
  const doc = numbered({ ...importStudio(raw), grade: 'Lớp 2', subject: 'Tiếng Anh', duration: 35 });
  const info = summarizeImportDocument(doc);

  // 3 Sections, 5 Tasks, 15 câu/cặp thành phần, 7.5 điểm (không tự ép lên 10)
  assert.equal(info.sectionCount, 3);
  assert.equal(info.taskCount, 5);
  assert.equal(info.questionCount, 15);
  assert.equal(info.totalPoints, 7.5);
  assert.equal(doc.declaredTotalPoints, 7.5);
  assert.equal(info.missingAnswerQuestions, 15); // Không tự bịa đáp án
  assert.equal(info.mediaCount, 19);
  assert.equal(info.referencedMediaCount, 19);

  const [t1, t2, t3, t4, t5] = doc.sections.flatMap((s) => s.tasks);

  // Câu 1..3: Tự động gắn đúng ảnh cho phương án A/B/C
  assert.equal(t1.questions.length, 3);
  assert.deepEqual(
    t1.questions[0].options.map((o) => raw.mediaMap[o.mediaId]?.name),
    ['kite.png', 'book.png', 'bike.png']
  );
  assert.deepEqual(
    t1.questions[1].options.map((o) => raw.mediaMap[o.mediaId]?.name),
    ['pizza.png', 'popcorn.png', 'noodles.png']
  );
  assert.deepEqual(
    t1.questions[2].options.map((o) => raw.mediaMap[o.mediaId]?.name),
    ['road.png', 'river.png', 'rainbow.png']
  );
  assert.ok(t1.questions.every((q) => q.points === 0.5));

  // Task 2: Trắc nghiệm văn bản
  assert.equal(t2.questions.length, 2);
  assert.ok(t2.questions.every((q) => q.type === 'single_choice' && q.points === 0.5));

  // Task 3: True/False tự động gắn 3 ảnh
  assert.equal(t3.questions.length, 3);
  assert.ok(t3.questions.every((q) => q.type === 'true_false' && q.points === 0.5));
  assert.deepEqual(
    t3.questions.map((q) => raw.mediaMap[q.mediaIds[0]]?.name),
    ['tf_jam.png', 'tf_question.png', 'tf_pasta.png']
  );

  // Task 4: Matching 2 cặp gắn đúng ảnh vế phải, 0.5 điểm mỗi cặp
  assert.equal(t4.questions.length, 1);
  assert.equal(t4.questions[0].type, 'matching');
  assert.equal(t4.questions[0].pairs.length, 2);
  assert.deepEqual(
    t4.questions[0].pairs.map((p) => raw.mediaMap[p.right.mediaId]?.name),
    ['match_seaside.png', 'match_sail.png']
  );
  assert.ok(t4.questions[0].pairs.every((p) => p.points === 0.5));

  // Task 5: 5 câu Sentence Builder, KHÔNG tách từng chữ cái, giữ nguyên It's và gắn đúng 5 ảnh minh họa
  assert.equal(t5.questions.length, 5);
  assert.ok(t5.questions.every((q) => q.type === 'sentence_builder' && q.points === 0.5));
  assert.deepEqual(
    t5.questions.map((q) => q.builder.parts.map((p) => p.text)),
    [
      ['popcorn', 'I', 'like'],
      ['kite', 'a', "It's"],
      ['orange', 'It', 'is'],
      ['jelly', 'the', 'Pass', 'me'],
      ['a', 'van', "It's"],
    ]
  );
  assert.deepEqual(
    t5.questions.map((q) => raw.mediaMap[q.mediaIds[0]]?.name),
    ['sb_popcorn.png', 'sb_kite.png', 'sb_orange.png', 'sb_jelly.png', 'sb_van.png']
  );

  // Lưu và mở lại (packStudio -> unpackStudio) giữ nguyên 100% ảnh & điểm số
  const exam = await projectStudio(doc);
  assert.equal(exam.totalScore, 7.5);
  const restored = unpackStudio(packStudio(doc, exam));
  assert.equal(Object.keys(restored.mediaMap).length, 19);
  assert.deepEqual(
    (await projectStudio(restored)).questions.map((q) => q.optionImages),
    exam.questions.map((q) => q.optionImages)
  );
});

test('Score mismatch between declared Task points and parsed items triggers scoreWarning', () => {
  const raw = {
    sourceType: 'docx',
    fileName: 'mismatch.docx',
    pageCount: 1,
    pages: [{ pageNumber: 1, docxBlocks: [] }],
    mediaMap: {},
    mediaList: [],
    lines: [
      'PART A. WRITING (2,5 điểm)',
      'Task 1. Put the words in order. (5 câu x 0,5 điểm = 2,5 điểm)',
      '1. popcorn / I / like',
      "2. kite / a / It's",
    ].map((plainText, idx) => ({
      id: `m_${idx}`,
      pageNumber: 1,
      text: plainText,
      plainText,
      bbox: { x: 0.05, y: (idx + 1) / 10, w: 0.9, h: 0.05 },
      mediaIds: [],
    })),
  };

  const doc = numbered(analyzeExtractedDocument(raw));
  assert.ok(doc.scoreWarnings && doc.scoreWarnings.length >= 1);
  assert.ok(doc.sections[0].tasks[0].scoreWarning.includes('2'));
  assert.ok(doc.sections[0].tasks[0].questions.every((q) => q.points === 0.5));
});

test('Normalized crop coordinates stay accurate across container resize and scroll offsets', () => {
  const narrowEl = { getBoundingClientRect: () => ({ left: 20, top: -150, width: 400, height: 600 }) };
  const wideEl = { getBoundingClientRect: () => ({ left: 20, top: -300, width: 800, height: 1200 }) };

  const p1 = getNormalizedPagePoint(narrowEl, 220, 150); // (200/400 = 0.5, 300/600 = 0.5)
  const p2 = getNormalizedPagePoint(wideEl, 420, 300);   // (400/800 = 0.5, 600/1200 = 0.5)
  assert.deepEqual(p1, { x: 0.5, y: 0.5 });
  assert.deepEqual(p2, { x: 0.5, y: 0.5 });
});

test('ImportReviewWorkspace Stage 2 UI: streamlined Section/Task/Supplementary, preserved legacy data, and PDF+DOCX Crop workflow', async () => {
  if (!process.env.STUDIO_TEST_DEPS) return;
  const { buildSync } = await import('esbuild');
  const req = createRequire(process.env.STUDIO_TEST_DEPS + '/index.js');
  const React = req('react');
  const { create, act } = req('react-test-renderer');
  const canvas = req('@napi-rs/canvas');

  const out = buildSync({
    entryPoints: ['src/modules/exam-studio/importer/ImportReviewWorkspace.jsx'],
    bundle: true,
    format: 'cjs',
    write: false,
    loader: { '.css': 'empty' },
    external: ['react'],
  });
  const mod = {};
  new Function('module', 'require', out.outputFiles[0].text)(mod, req);
  const View = mod.exports.default;

  // Tạo ảnh PNG hợp lệ trên canvas để crop thật
  const srcCanvas = canvas.createCanvas(200, 200);
  const sctx = srcCanvas.getContext('2d');
  sctx.fillStyle = '#2563eb';
  sctx.fillRect(0, 0, 200, 200);
  const sampleDataUrl = srcCanvas.toDataURL('image/png');

  globalThis.window = {
    innerWidth: 1280,
    addEventListener() {},
    removeEventListener() {},
    confirm: () => true,
    alert: () => {},
  };
  globalThis.Image = canvas.Image;
  globalThis.cancelAnimationFrame = () => {};
  globalThis.document = {
    addEventListener() {},
    removeEventListener() {},
    body: { style: {} },
    createElement: (tag) => {
      if (tag === 'canvas') return canvas.createCanvas(1, 1);
      return {};
    },
  };

  const makeDoc = (sourceType) => ({
    schemaVersion: 'import_v2',
    sourceType,
    fileName: sourceType === 'pdf' ? 'sample.pdf' : 'sample.docx',
    title: 'Đề mẫu Stage 2',
    pageCount: 1,
    pages: [
      sourceType === 'pdf'
        ? { pageNumber: 1, width: 595, height: 842, previewUrl: sampleDataUrl, mediaIds: ['m1'] }
        : {
            pageNumber: 1,
            width: 595,
            height: 842,
            previewUrl: '',
            docxBlocks: [
              {
                kind: 'paragraph',
                align: 'left',
                runs: [
                  { kind: 'text', text: 'Câu 1:', bold: true },
                  { kind: 'image', mediaId: 'm1', widthPx: 120, heightPx: 120 },
                ],
              },
            ],
            mediaIds: ['m1'],
          },
    ],
    mediaMap: {
      m1: { id: 'm1', name: 'kite.png', source: sourceType === 'pdf' ? 'pdf_embedded' : 'docx_media', pageNumber: 1, dataUrl: sampleDataUrl },
    },
    sections: [
      {
        id: 'sec_1',
        title: 'PART A. LISTENING – NGHE (2,5 điểm)',
        skill: 'listening',
        tasks: [
          {
            id: 'tsk_1',
            title: 'Task 1',
            instruction: 'Listen and choose the correct answers. (1,5 điểm)\nNghe từ và khoanh tròn A, B hoặc C dưới tranh đúng.',
            taskType: 'listen_and_choose',
            isListening: true,
            questions: [
              {
                id: 'q_1',
                taskId: 'tsk_1',
                questionRef: '1',
                type: 'image_choice',
                prompt: 'Nghe và chọn tranh đúng',
                points: 0.5,
                answer: '0',
                audioUrl: 'https://example.invalid/q1.mp3',
                mediaIds: ['m1'],
                passage: 'Legacy passage preserved in data',
                options: [
                  { id: 'o_1', label: 'A', text: 'kite', mediaId: 'm1' },
                  { id: 'o_2', label: 'B', text: 'book', mediaId: '' },
                ],
              },
              {
                id: 'q_match',
                taskId: 'tsk_1',
                questionRef: '2',
                type: 'matching',
                prompt: 'Nối cặp phù hợp',
                pairs: [
                  { id: 'p_1', points: 0.5, left: { id: 'L-1', text: 'seaside' }, right: { id: 'R-1', text: '', mediaId: 'm1' } },
                ],
                links: {},
                shuffleRight: true,
                mediaIds: [],
              },
            ],
          },
        ],
      },
    ],
  });

  const textOf = (n) => (typeof n === 'string' ? n : (n?.children || []).map(textOf).join(''));

  for (const mode of ['pdf', 'docx']) {
    let current = makeDoc(mode);
    let tree;
    const render = () => {
      const el = React.createElement(View, {
        importDoc: current,
        draft: { dirty: false, save: async () => true, discard() {}, undo: null, redo: null },
        onChangeDoc: (next) => {
          current = typeof next === 'function' ? next(current) : next;
          tree.update(React.createElement(View, {
            importDoc: current,
            draft: { dirty: false, save: async () => true, discard() {}, undo: null, redo: null },
            onChangeDoc: (n2) => {
              current = typeof n2 === 'function' ? n2(current) : n2;
            },
            onPreview: async () => {},
            onPublish: async () => {},
            onClose: () => {},
          }));
        },
        onPreview: async () => {},
        onPublish: async () => {},
        onClose: () => {},
      });
      if (!tree) tree = create(el);
      else tree.update(el);
    };

    const mount = () => {
      function Harness() {
        const [doc, setDoc] = React.useState(() => makeDoc(mode));
        current = doc;
        return React.createElement(View, {
          importDoc: doc,
          draft: { dirty: false, save: async () => true, discard() {}, undo: null, redo: null },
          onChangeDoc: (next) => setDoc((prev) => (typeof next === 'function' ? next(prev) : next)),
          onPreview: async () => {},
          onPublish: async () => {},
          onClose: () => {},
        });
      }
      act(() => {
        tree = create(React.createElement(Harness), {
          createNodeMock: (el) => {
            if (el.props?.['data-crop-surface']) {
              return {
                getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 600 }),
                querySelectorAll: (sel) => {
                  if (sel === 'img') {
                    return [
                      {
                        src: sampleDataUrl,
                        getAttribute: (k) => (k === 'src' ? sampleDataUrl : ''),
                        getBoundingClientRect: () => ({ left: 40, top: 60, right: 240, bottom: 260, width: 200, height: 200 }),
                      },
                    ];
                  }
                  return [];
                },
              };
            }
            return {};
          },
        });
      });
    };

    mount();
    const allText = textOf(tree.root);

    // 1. Không còn thanh "+ Thêm âm thanh · Section" và không còn select "Dạng Task"
    assert.ok(!allText.includes('Section ·'), 'Section audio bar should not appear on new exam');
    assert.equal(tree.root.findAllByProps({ 'aria-label': 'Dạng Task' }).length, 0);

    // 2. QuestionSupplementary CHỈ có Lời giải & Audio Script — không còn Ngữ liệu riêng hay Chuyển loại khối
    assert.ok(allText.includes('Lời giải'));
    assert.ok(allText.includes('Giải thích đáp án'));
    assert.ok(allText.includes('Audio Script (Kịch bản nghe)'));
    assert.ok(!allText.includes('Ngữ liệu riêng'));
    assert.ok(!allText.includes('Chuyển loại khối'));

    // 3. Nút "Cắt ảnh" xuất hiện trên câu hỏi, phương án A/B và nối cặp cho CẢ PDF và DOCX
    const cropButtons = tree.root
      .findAllByType('button')
      .filter((b) => textOf(b).trim() === 'Cắt ảnh');
    assert.ok(cropButtons.length >= 4, `Expected >=4 "Cắt ảnh" buttons for ${mode}, got ${cropButtons.length}`);

    // 4. Quy trình cắt ảnh 2 bước (khoanh vùng -> xem trước -> Cắt và gắn ảnh -> tự thoát chế độ cắt)
    // Chọn nút "Cắt ảnh" của phương án B (nút thứ 3: [0]=Question, [1]=Opt A, [2]=Opt B)
    await act(async () => {
      cropButtons[2].props.onClick();
    });
    const surface = tree.root.findByProps({ 'data-crop-surface': 'true' });
    await act(async () => {
      surface.props.onMouseDown({ preventDefault() {}, stopPropagation() {}, clientX: 50, clientY: 70 });
    });
    await act(async () => {
      surface.props.onMouseMove({ stopPropagation() {}, clientX: 220, clientY: 240 });
    });
    await act(async () => {
      await surface.props.onMouseUp({ stopPropagation() {} });
    });

    const confirmBtn = tree.root
      .findAllByType('button')
      .find((b) => textOf(b).includes('Cắt và gắn ảnh'));
    assert.ok(confirmBtn, `Expected "Cắt và gắn ảnh" confirm button for ${mode}`);
    await act(async () => {
      confirmBtn.props.onClick();
    });

    // Đã gắn ảnh cắt mới vào phương án B và tự thoát chế độ cắt
    const optBMediaId = current.sections[0].tasks[0].questions[0].options[1].mediaId;
    assert.ok(optBMediaId, `Expected cropped mediaId attached to Option B for ${mode}`);
    assert.ok(current.mediaMap[optBMediaId]?.dataUrl?.startsWith('data:image/'));
    assert.equal(tree.root.findAllByProps({ 'aria-label': 'Chế độ cắt ảnh' }).length, 0);

    // 5. Đổi dạng câu hỏi giữ nguyên nội dung, ảnh, âm thanh và dữ liệu q.passage cũ
    const typeSelect = tree.root.findByProps({ 'aria-label': 'Dạng câu hỏi' });
    await act(async () => {
      typeSelect.props.onChange({ target: { value: 'single_choice' } });
    });
    const q1 = current.sections[0].tasks[0].questions[0];
    assert.equal(q1.type, 'single_choice');
    assert.equal(q1.prompt, 'Nghe và chọn tranh đúng');
    assert.deepEqual(q1.mediaIds, ['m1']);
    assert.equal(q1.audioUrl, 'https://example.invalid/q1.mp3');
    assert.equal(q1.passage, 'Legacy passage preserved in data');
    assert.equal(q1.answer, '0');

    act(() => tree.unmount());
  }
});
