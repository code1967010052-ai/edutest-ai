import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import {
  compareNaturalText,
  sortStudioMediaList,
  formatStudioMediaOptionLabel,
  isManualCropMedia,
} from '../src/modules/exam-studio/importer/mediaOrder.js';
import { extractDocxDocument } from '../src/modules/exam-studio/importer/docxImporter.js';

const DUMMY_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function buildZip(entryPairs) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const [name, data] of entryPairs) {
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
  eocd.writeUInt16LE(entryPairs.length, 8);
  eocd.writeUInt16LE(entryPairs.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

test('Natural filename sorting orders image1.png..image19.png numerically instead of ASCII string order', () => {
  const asciiScrambled = Array.from({ length: 19 }, (_, i) => `image${i + 1}.png`).sort();
  assert.equal(asciiScrambled[1], 'image10.png'); // xác nhận chuỗi ASCII thông thường bị sai

  const mediaMap = {};
  for (const name of asciiScrambled) {
    const id = `id_${name}`;
    mediaMap[id] = { id, name, source: 'docx_media', pageNumber: 1, bbox: null, dataUrl: DUMMY_DATA_URL };
  }

  const sorted = sortStudioMediaList(mediaMap);
  assert.deepEqual(
    sorted.map((m) => m.name),
    Array.from({ length: 19 }, (_, i) => `image${i + 1}.png`)
  );
  assert.equal(compareNaturalText('image2.png', 'image10.png') < 0, true);
});

test('PDF 2D sorting orders by page -> top-to-bottom -> left-to-right on same row, keeps duplicate content at distinct positions, and puts manual crops last', () => {
  const mediaMap = {
    // Ảnh Crop thủ công ở đầu trang 1 nhưng phải được xếp xuống cuối danh sách
    med_crop_1_100: {
      id: 'med_crop_1_100',
      name: 'Cắt trang 1 (Câu 1 - Hình A)',
      source: 'pdf_manual_crop',
      pageNumber: 1,
      bbox: { x: 0.05, y: 0.05, w: 0.1, h: 0.1 },
      createdAt: 100,
      dataUrl: DUMMY_DATA_URL,
    },
    // Trang 2
    p2_img1: {
      id: 'p2_img1',
      name: 'Trang 2 - Hình 1',
      source: 'pdf_embedded',
      pageNumber: 2,
      bbox: { x: 0.15, y: 0.2, w: 0.2, h: 0.1 },
      dataUrl: DUMMY_DATA_URL, // trùng nội dung bytes với trang 1 nhưng khác vị trí -> phải giữ đủ
    },
    // Trang 1 - Hàng 2
    p1_row2: {
      id: 'p1_row2',
      name: 'Trang 1 - Hàng 2',
      source: 'pdf_embedded',
      pageNumber: 1,
      bbox: { x: 0.12, y: 0.55, w: 0.2, h: 0.1 },
      dataUrl: DUMMY_DATA_URL,
    },
    // Trang 1 - Hàng 1: 3 ảnh A, B, C cùng hàng ngang nhưng lệch nhẹ tọa độ y (C cao hơn A một chút, B thấp hơn A một chút)
    p1_row1_C: {
      id: 'p1_row1_C',
      name: 'Phương án C',
      source: 'pdf_embedded',
      pageNumber: 1,
      bbox: { x: 0.72, y: 0.205, w: 0.18, h: 0.1 },
      dataUrl: DUMMY_DATA_URL,
    },
    p1_row1_A: {
      id: 'p1_row1_A',
      name: 'Phương án A',
      source: 'pdf_visual_region',
      pageNumber: 1,
      bbox: { x: 0.12, y: 0.215, w: 0.18, h: 0.09 },
      dataUrl: DUMMY_DATA_URL,
    },
    p1_row1_B: {
      id: 'p1_row1_B',
      name: 'Phương án B',
      source: 'pdf_embedded',
      pageNumber: 1,
      bbox: { x: 0.42, y: 0.228, w: 0.18, h: 0.075 },
      dataUrl: DUMMY_DATA_URL,
    },
  };

  const sorted = sortStudioMediaList(mediaMap);
  assert.deepEqual(
    sorted.map((m) => m.id),
    ['p1_row1_A', 'p1_row1_B', 'p1_row1_C', 'p1_row2', 'p2_img1', 'med_crop_1_100']
  );
  assert.equal(isManualCropMedia(sorted.at(-1)), true);
  assert.match(formatStudioMediaOptionLabel(sorted.at(-1), sorted.length - 1), /\[Ảnh cắt\]/);
});

test('DOCX extraction & UI selectors stay 100% synchronized in exact document appearance order', async () => {
  if (!process.env.STUDIO_DOM_DEPS || !process.env.STUDIO_TEST_DEPS) return;
  const reqDom = createRequire(process.env.STUDIO_DOM_DEPS + '/index.js');
  const reqTest = createRequire(process.env.STUDIO_TEST_DEPS + '/index.js');
  const { JSDOM } = reqDom('jsdom');
  globalThis.DOMParser = new JSDOM().window.DOMParser;

  const pngBuf = Buffer.from(DUMMY_DATA_URL.split(',')[1], 'base64');
  const imgRun = (rId) =>
    `<w:r><w:drawing><wp:inline><wp:extent cx="900000" cy="900000"/><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="${rId}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;

  // Ghi file vào ZIP theo thứ tự ASCII lộn xộn (image10, image2, image1, image19)
  // Nhưng trong document.xml thứ tự xuất hiện thực tế là:
  // Hàng 1 bảng (trái -> phải): image10.png -> image2.png -> image19.png
  // Đoạn dưới bảng: image1.png
  const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdA" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image10.png"/>
  <Relationship Id="rIdB" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image2.png"/>
  <Relationship Id="rIdC" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image19.png"/>
  <Relationship Id="rIdD" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>
</Relationships>`;

  const docXml = `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
  xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
  xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
  xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
<w:body>
  <w:tbl>
    <w:tr>
      <w:tc><w:p>${imgRun('rIdA')}</w:p></w:tc>
      <w:tc><w:p>${imgRun('rIdB')}</w:p></w:tc>
      <w:tc><w:p>${imgRun('rIdC')}</w:p></w:tc>
    </w:tr>
  </w:tbl>
  <w:p>${imgRun('rIdD')}</w:p>
</w:body>
</w:document>`;

  const zipBuf = buildZip([
    ['word/document.xml', docXml],
    ['word/_rels/document.xml.rels', relsXml],
    ['word/media/image10.png', pngBuf],
    ['word/media/image19.png', pngBuf],
    ['word/media/image1.png', pngBuf],
    ['word/media/image2.png', pngBuf],
  ]);

  const raw = await extractDocxDocument(new File([zipBuf], 'order.docx'));
  assert.deepEqual(
    raw.mediaList.map((m) => m.name),
    ['image10.png', 'image2.png', 'image19.png', 'image1.png']
  );

  // Kiểm tra đồng bộ 100% giữa Kho ảnh, Chọn ảnh câu hỏi, Ảnh phương án và Kho ảnh Nối cặp (+ ảnh Crop xếp cuối)
  const { buildSync } = await import('esbuild');
  const React = reqTest('react');
  const { create, act } = reqTest('react-test-renderer');
  const out = buildSync({
    entryPoints: ['src/modules/exam-studio/importer/ImportReviewWorkspace.jsx'],
    bundle: true,
    format: 'cjs',
    write: false,
    loader: { '.css': 'empty' },
    external: ['react'],
  });
  const mod = {};
  new Function('module', 'require', out.outputFiles[0].text)(mod, reqTest);
  const View = mod.exports.default;

  globalThis.window = { innerWidth: 1280, addEventListener() {}, removeEventListener() {}, confirm: () => true };
  globalThis.document = { body: { style: {} }, createElement: () => ({}) };

  const cropAsset = {
    id: 'med_crop_1_999999',
    name: 'Cắt trang 1 (Câu 1)',
    source: 'docx_manual_crop',
    isManualCrop: true,
    createdAt: 999999,
    pageNumber: 1,
    dataUrl: DUMMY_DATA_URL,
  };

  const doc = {
    schemaVersion: 'import_v2',
    sourceType: 'docx',
    fileName: 'order.docx',
    title: 'Kiểm tra đồng bộ thứ tự ảnh',
    pageCount: raw.pageCount,
    pages: raw.pages,
    // Cố tình chèn cropAsset lên đầu object mediaMap để xác nhận mọi danh sách UI đều tự động đẩy xuống cuối
    mediaMap: {
      [cropAsset.id]: cropAsset,
      ...raw.mediaMap,
    },
    sections: [
      {
        id: 'sec1',
        title: 'PART A',
        skill: 'listening',
        tasks: [
          {
            id: 'tsk1',
            title: 'Task 1',
            instruction: 'Choose and match.',
            taskType: 'listen_and_choose',
            questions: [
              {
                id: 'q1',
                taskId: 'tsk1',
                questionRef: '1',
                type: 'image_choice',
                prompt: 'Câu 1',
                points: 0.5,
                answer: '0',
                mediaIds: [],
                options: [
                  { id: 'o1', label: 'A', text: '', mediaId: raw.mediaList[0].id },
                  { id: 'o2', label: 'B', text: '', mediaId: raw.mediaList[1].id },
                ],
              },
              {
                id: 'qm',
                taskId: 'tsk1',
                questionRef: '2',
                type: 'matching',
                prompt: 'Nối',
                pairs: [
                  { id: 'p1', points: 0.5, left: { id: 'L1', text: '1' }, right: { id: 'R1', text: '', mediaId: raw.mediaList[2].id } },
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
  };

  let tree;
  act(() => {
    tree = create(
      React.createElement(View, {
        importDoc: doc,
        draft: { dirty: false, save: async () => true, discard() {}, undo: null, redo: null },
        onChangeDoc: () => {},
        onPreview: async () => {},
        onPublish: async () => {},
        onClose: () => {},
      }),
      {
        createNodeMock: (el) => (el.type === 'dialog' ? { showModal() {}, close() {} } : {}),
      }
    );
  });

  const expectedIds = [...raw.mediaList.map((m) => m.id), cropAsset.id];

  // 1. Dropdown câu hỏi ("Chọn ảnh từ tài liệu gốc")
  const qSelect = tree.root.findByProps({ 'aria-label': 'Chọn ảnh từ tài liệu gốc' });
  const qOptionIds = qSelect.findAllByType('option').map((o) => o.props.value).filter(Boolean);
  assert.deepEqual(qOptionIds, expectedIds);

  // 2. Dropdown Nối cặp ("Kho ảnh Vế phải 1")
  const mSelect = tree.root.findByProps({ 'aria-label': 'Kho ảnh Vế phải 1' });
  const mOptionIds = mSelect.findAllByType('option').map((o) => o.props.value).filter(Boolean);
  assert.deepEqual(mOptionIds, expectedIds);

  // 3. Modal phương án A ("+ Ảnh tài liệu")
  const optAGroup = tree.root.findByProps({ 'aria-label': 'Ảnh phương án A' });
  const openLibBtn = optAGroup.findAllByType('button').find((b) => b.children.join('').includes('Ảnh tài liệu'));
  act(() => openLibBtn.props.onClick());
  const modalImgs = optAGroup.findByType('dialog').findAllByType('button').filter((b) => b.props['aria-pressed'] !== undefined);
  assert.equal(modalImgs.length, expectedIds.length);
  const textOf = (n) => (typeof n === 'string' ? n : (n?.children || []).map(textOf).join(''));
  const lastModalText = textOf(modalImgs.at(-1));
  assert.match(lastModalText, /Ảnh cắt/);
  assert.deepEqual(
    modalImgs.map((btn) => textOf(btn)),
    [
      '1. image10.png',
      '2. image2.png',
      '3. image19.png',
      '4. image1.png',
      '✂ Ảnh cắt[Ảnh cắt] Cắt trang 1 (Câu 1)',
    ]
  );

  // 4. Liên kết hình ảnh đã gắn vào phương án A, B và cặp nối vẫn giữ nguyên 100%
  assert.equal(doc.sections[0].tasks[0].questions[0].options[0].mediaId, raw.mediaList[0].id);
  assert.equal(doc.sections[0].tasks[0].questions[0].options[1].mediaId, raw.mediaList[1].id);
  assert.equal(doc.sections[0].tasks[0].questions[1].pairs[0].right.mediaId, raw.mediaList[2].id);

  act(() => tree.unmount());
});
