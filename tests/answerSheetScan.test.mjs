import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerSheetLocations, buildAnswerSheet } from '../src/modules/exam-studio/answerSheet.js';
import { scanAnswerSheetPage, scoreScannedParts } from '../src/modules/exam-studio/answerSheetScan.js';

const exam = { questions: [
  { id: 'a', type: 'mcq', options: ['red', 'blue', 'green'], answer: '1', points: 2 },
  { id: 'b', type: 'true_false', statements: [{ id: 'b1', answer: 'F' }, { id: 'b2', answer: 'T' }], points: 1 },
  { id: 'c', type: 'mcq', options: ['✓', '✗'], answer: '0', points: 1 },
  { id: 'd', type: 'mcq', options: ['a', 'b'], answer: '1', points: 1 },
  { id: 'e', type: 'essay', points: 5 },
] };
const [rows] = buildAnswerSheet(exam);

function markedImage(isMarked) {
  const width = 960, height = 1250;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const markers = [[7, 7], [203, 7], [7, 290], [203, 290]];
  const choices = answerSheetLocations(rows, 0).flatMap(row =>
    row.options.map(option => ({ ...option, id: row.partId || row.questionId })));
  for (let v = 0; v < height; v++) for (let u = 0; u < width; u++) {
    // Inverse mapping of a small shear and rotation, as with a handheld photo.
    const x = (u - 62 - .06 * (v - 20)) / 3.65;
    const y = (v - 20 + .15 * x) / 4;
    const marker = markers.some(([mx, my]) => Math.abs(x - mx) < 2 && Math.abs(y - my) < 2);
    const stroke = choices.some(option => {
      const distance = Math.hypot(x - option.x, y - option.y);
      return distance < 1.15 || (isMarked(option.id, option.index) && Math.abs(distance - 3.85) < .27);
    });
    if (marker || stroke) {
      const i = (v * width + u) * 4;
      data[i] = data[i + 1] = data[i + 2] = 25;
    }
  }
  return { data, width, height };
}

test('detects marks on a tilted sheet and scores only the photographed choice rows', () => {
  const marked = { a: [1], b1: [0], b2: [0], c: [0, 1], d: [] };
  const parts = scanAnswerSheetPage(markedImage((id, i) => marked[id].includes(i)), rows, 0);
  assert.deepEqual(parts.map(part => part.selected), Object.values(marked));
  const result = scoreScannedParts(exam, parts);
  assert.equal(result.points, 2.5);
  assert.equal(result.max, 5);
  assert.deepEqual(result.scored.filter(part => part.review).map(part => part.questionId), ['c']);
});

test('printed symbols alone stay blank and an image without markers is rejected', () => {
  const image = markedImage(() => false);
  assert(scanAnswerSheetPage(image, rows, 0).every(part => !part.selected.length && !part.unclear));
  image.data.fill(255);
  assert.throws(() => scanAnswerSheetPage(image, rows, 0), /bốn dấu vuông/);
});
