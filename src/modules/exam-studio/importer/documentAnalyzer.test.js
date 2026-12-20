import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeExtractedDocument } from './documentAnalyzer.js';
import { summarizeImportDocument } from './primaryTaskTypes.js';

function analyze(lines) {
  return analyzeExtractedDocument({
    lines: lines.map((plainText, i) => ({
      id: String(i), pageNumber: 1, plainText, text: plainText,
      bbox: { x: 0, y: i / 50, w: 1, h: 0.01 }, mediaIds: [],
    })),
  });
}

test('front matter does not create fallback tasks or change scores', () => {
  const front = ['Trường: ABC', 'Điểm', 'Nhận xét của giáo viên', 'END-OF-TERM TEST'];
  const body = ['READING', 'Task 1. Read and write.', '1. Fill in the blank.'];
  const result = analyze([...front, ...body]);
  assert.deepEqual(result.headerBlocks.map(b => b.prompt), front);
  assert.deepEqual(summarizeImportDocument(result), summarizeImportDocument(analyze(body)));
  assert.equal(result.sections.length, 1);
  assert.equal(result.sections[0].tasks.length, 1);
});

test('unknown opening content stays available for review', () => {
  const result = analyze(['Mystery content', 'LISTENING', 'Task 1. Listen and choose.', '1. Cat']);
  assert.match(JSON.stringify(result.sections), /Mystery content/);
});
