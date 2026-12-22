import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';

import {
  toggleInlineFormat,
  sanitizeFormattedHtml,
  hasInlineFormatting,
  handleFormatKeyDown,
} from '../src/modules/exam-studio/importer/richText.js';
import { relocate, insertAt } from '../src/modules/exam-studio/importer/structure.js';
import { fromQuestions, numbered, projectStudio, packStudio, unpackStudio } from '../src/modules/exam-studio/importer/studioModel.js';
import { extractDocxDocument } from '../src/modules/exam-studio/importer/docxImporter.js';

function makeMinimalZip(entries) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;
  for (const [name, dataBuf] of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const compBuf = zlib.deflateRawSync(dataBuf);
    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(compBuf.length, 18);
    local.writeUInt32LE(dataBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(local, 30);
    localParts.push(local, compBuf);

    const cd = Buffer.alloc(46 + nameBuf.length);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(compBuf.length, 20);
    cd.writeUInt32LE(dataBuf.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);
    nameBuf.copy(cd, 46);
    cdParts.push(cd);
    offset += local.length + compBuf.length;
  }
  const cdTotal = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdTotal.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, cdTotal, eocd]);
}

test('Ctrl+B, Ctrl+I, Ctrl+U toggle ON/OFF cleanly and prevent browser defaults', () => {
  // Toggle ON bold on "world"
  const on = toggleInlineFormat('Hello world!', 6, 11, 'b');
  assert.equal(on.value, 'Hello <b>world</b>!');
  assert.equal(on.value.slice(on.selectionStart, on.selectionEnd), 'world');

  // Toggle OFF bold by pressing Ctrl+B again with same selection
  const off = toggleInlineFormat(on.value, on.selectionStart, on.selectionEnd, 'b');
  assert.equal(off.value, 'Hello world!');
  assert.equal(off.value.slice(off.selectionStart, off.selectionEnd), 'world');

  // Nested italic + underline
  const it = toggleInlineFormat('Hello world!', 6, 11, 'i');
  const un = toggleInlineFormat(it.value, it.selectionStart, it.selectionEnd, 'u');
  assert.equal(un.value, 'Hello <i><u>world</u></i>!');
  assert.equal(hasInlineFormatting(un.value), true);

  // Event handler prevents browser default for Ctrl+U
  let prevented = false;
  let updated = '';
  const fakeEvent = {
    ctrlKey: true,
    metaKey: false,
    altKey: false,
    key: 'u',
    preventDefault() { prevented = true; },
    stopPropagation() {},
    currentTarget: { selectionStart: 0, selectionEnd: 4, value: 'word', focus() {}, setSelectionRange() {} },
  };
  const handled = handleFormatKeyDown(fakeEvent, 'word', (v) => { updated = v; });
  assert.equal(handled, true);
  assert.equal(prevented, true);
  assert.equal(updated, '<u>word</u>');
});

test('sanitizeFormattedHtml preserves safe formatting and neutralizes XSS payloads', () => {
  const dirty = 'Choose <b>bold</b>, <i>italic</i>, <u>under</u> <script>alert(1)</script><img src=x onerror=alert(2)>';
  const clean = sanitizeFormattedHtml(dirty);
  assert.ok(clean.includes('<b>bold</b>'));
  assert.ok(clean.includes('<i>italic</i>'));
  assert.ok(clean.includes('<u>under</u>'));
  assert.ok(!clean.includes('<script>'));
  assert.ok(!clean.includes('<img'));
  assert.ok(clean.includes('&lt;script&gt;'));
});

test('inline insert between questions and drag-drop preserve stable IDs and renumber automatically', async () => {
  const base = numbered(
    fromQuestions(
      [
        { id: 'q-1', type: 'mcq', prompt: 'One', options: ['A1', 'B1', 'C1'], answer: '1', points: 0.5 },
        { id: 'q-2', type: 'mcq', prompt: 'Two', options: ['A2', 'B2', 'C2'], answer: '2', points: 0.5 },
        { id: 'q-3', type: 'short', prompt: 'Three', answer: 'cat', points: 0.5 },
      ],
      { title: 'Order Test', grade: 'Lớp 4', subject: 'Tiếng Anh', duration: 35 }
    )
  );
  const taskId = base.sections[0].tasks[0].id;

  // Insert between Q1 and Q2 -> new becomes Q2, old Q2 becomes Q3, old Q3 becomes Q4
  const inserted = insertAt(base, 'questions', taskId, 1, {
    id: 'q-new',
    type: 'short_answer',
    prompt: 'Inserted',
    answer: 'dog',
    points: 0.5,
    options: [],
    mediaIds: [],
  });
  const qs = inserted.sections[0].tasks[0].questions;
  assert.deepEqual(qs.map((q) => [q.id, q.questionRef]), [
    ['q-1', '1'],
    ['q-new', '2'],
    ['q-2', '3'],
    ['q-3', '4'],
  ]);

  // Drag Q4 (q-3) before Q1 (q-1)
  const moved = relocate(inserted, { kind: 'questions', parent: taskId, id: 'q-3' }, { kind: 'questions', parent: taskId, id: 'q-1' }, false, () => true);
  const mqs = moved.sections[0].tasks[0].questions;
  assert.deepEqual(mqs.map((q) => [q.id, q.questionRef]), [
    ['q-3', '1'],
    ['q-1', '2'],
    ['q-new', '3'],
    ['q-2', '4'],
  ]);
  assert.equal(mqs[0].answer, 'cat');
  assert.equal(mqs[1].answer, '1');

  // Reorder MCQ options on q-1: move option C (index 2) before option A (index 0) -> B1 (was index 1) shifts to index 2 and answer follows!
  const q1 = mqs[1];
  const optReordered = relocate(moved, { kind: 'options', parent: 'q-1', id: q1.options[2].id }, { kind: 'options', parent: 'q-1', id: q1.options[0].id }, false, () => true);
  const rq1 = optReordered.sections[0].tasks[0].questions[1];
  assert.deepEqual(rq1.options.map((o) => o.label), ['A', 'B', 'C']);
  assert.deepEqual(rq1.options.map((o) => o.text), ['C1', 'A1', 'B1']);
  assert.equal(rq1.answer, '2'); // still points to B1!

  // Save/reopen round-trip preserves formatted prompt and explanation
  rq1.prompt = 'Find the <u>underlined</u> <b>word</b>';
  rq1.explanation = 'Because <i>B1</i> is correct';
  const exam = await projectStudio(optReordered);
  const restored = unpackStudio(packStudio(optReordered, exam));
  const restoredQ1 = restored.sections[0].tasks[0].questions[1];
  assert.equal(restoredQ1.prompt, 'Find the <u>underlined</u> <b>word</b>');
  assert.equal(restoredQ1.explanation, 'Because <i>B1</i> is correct');
});

test('DOCX importer builds multi-page visual docxBlocks preserving tables and inline images', async () => {
  // Needs DOMParser in Node — skip only if unavailable, otherwise verify via lightweight XML DOM or jsdom
  if (typeof globalThis.DOMParser === 'undefined') {
    const depDir = process.env.STUDIO_DOM_DEPS;
    if (!depDir || !fs.existsSync(depDir)) return;
    const { createRequire } = await import('node:module');
    const { JSDOM } = createRequire(depDir + '/index.js')('jsdom');
    globalThis.DOMParser = new JSDOM().window.DOMParser;
  }

  const pngBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
  <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
    <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>
  </Relationships>`;
  const docXml = `<?xml version="1.0" encoding="UTF-8"?>
  <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
              xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
              xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
              xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
    <w:body>
      <w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>END-OF-TERM TEST</w:t></w:r></w:p>
      <w:tbl>
        <w:tr>
          <w:tc><w:p><w:r><w:t>1. Look at the picture</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:drawing><wp:extent cx="952500" cy="762000"/><a:blip r:embed="rId1"/></w:drawing></w:r></w:p></w:tc>
        </w:tr>
      </w:tbl>
      <w:p><w:r><w:br w:type="page"/><w:t>Page 2 Question</w:t></w:r></w:p>
    </w:body>
  </w:document>`;

  const zipBuf = makeMinimalZip([
    ['word/_rels/document.xml.rels', Buffer.from(relsXml, 'utf8')],
    ['word/document.xml', Buffer.from(docXml, 'utf8')],
    ['word/media/image1.png', pngBytes],
  ]);
  const file = {
    name: 'sample.docx',
    async arrayBuffer() {
      return zipBuf.buffer.slice(zipBuf.byteOffset, zipBuf.byteOffset + zipBuf.byteLength);
    },
  };

  const extracted = await extractDocxDocument(file);
  assert.equal(extracted.pageCount, 2, 'Explicit Word page break must produce 2 pages');
  assert.equal(extracted.pages.length, 2);
  assert.equal(extracted.pages[0].docxBlocks[0].align, 'center');
  assert.equal(extracted.pages[0].docxBlocks[0].runs[0].bold, true);
  assert.equal(extracted.pages[0].docxBlocks[1].kind, 'table');
  const cellImgRun = extracted.pages[0].docxBlocks[1].rows[0][1].paragraphs[0].runs.find((r) => r.kind === 'image');
  assert.ok(cellImgRun?.mediaId, 'Inline image inside table cell must preserve mediaId');
  assert.equal(cellImgRun.widthPx, 100);
  assert.ok(extracted.mediaMap[cellImgRun.mediaId]?.dataUrl.startsWith('data:image/png;base64,'));
  assert.equal(extracted.pages[1].docxBlocks[0].runs[0].text, 'Page 2 Question');
});
