import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAnswerSheet, handwrittenLocations } from '../src/modules/exam-studio/answerSheet.js';
import { groupPaperFiles, reviewedWrittenScore, validatedEssaySuggestion } from '../src/modules/exam-studio/paperHandwriting.js';

test('matching maps handwritten letters to printed labels and applies weighted scores', () => {
  const question = { id: 'q1', type: 'matching', points: 1.5,
    matching: { left: [{id:'L1'}, {id:'L2'}], right: [{id:'R1'}, {id:'R2'}] },
    matchKey: [{leftId:'L1',rightId:'R2',points:1}, {leftId:'L2',rightId:'R1',points:.5}] };
  const [page] = buildAnswerSheet({ questions: [question] });
  const fields = handwrittenLocations(page, 0);
  assert.equal(fields.length, 2);
  assert.equal(reviewedWrittenScore(question, fields, { [fields[0].id]:'b', [fields[1].id]:'' }), 1);
  assert.equal(reviewedWrittenScore(question, fields, { [fields[0].id]:'B' }), null);
});

test('short text uses the teacher answers and essay suggestions must be in range', () => {
  const short = { id:'q2', type:'short', answer:'blue|navy', acceptedAnswers:['dark blue'], points:.25 };
  const [page] = buildAnswerSheet({ questions: [short, { id:'essay', type:'essay' }] });
  const fields = handwrittenLocations(page, 0);
  assert.equal(fields[1].box[3], 40);
  assert.equal(reviewedWrittenScore(short, [fields[0]], { q2:' DARK BLUE. ' }), .25);
  assert.equal(reviewedWrittenScore(short, [fields[0]], { q2:'red' }), 0);
  const sentence = {...short, answer:'This is English book', acceptedAnswers:[]};
  assert.equal(reviewedWrittenScore(sentence, [fields[0]], { q2:'this  is english book' }), .25);
  assert.equal(reviewedWrittenScore(sentence, [fields[0]], { q2:'this is english book .' }), .25);
  assert.equal(reviewedWrittenScore({...sentence, answer:'This is English book. '}, [fields[0]], { q2:'this is english book' }), .25);
  assert.equal(reviewedWrittenScore(sentence, [fields[0]], { q2:'this is english.book' }), 0);
  assert.equal(reviewedWrittenScore(sentence, [fields[0]], { q2:'thi i engli h book' }), 0);
  assert.equal(validatedEssaySuggestion({ score: 4, reason:'Vượt điểm' }, 3), null);
  assert.deepEqual(validatedEssaySuggestion({ score: 2.5, reason:' Có hai ý đúng. ' }, 3), { score: 2.5, reason:'Có hai ý đúng.' });
});

test('batch orders image names numerically and rejects incomplete or ambiguous sets', () => {
  const file = name => ({name});
  assert.deepEqual(groupPaperFiles(['10-2.jpg','2-2.jpg','10-1.jpg','2-1.jpg'].map(file),2)
    .map(group => group.map(f => f.name)), [['2-1.jpg','2-2.jpg'],['10-1.jpg','10-2.jpg']]);
  assert.throws(() => groupPaperFiles([file('1.jpg')],2), /chọn đủ/);
  assert.throws(() => groupPaperFiles([file('1.jpg'),file('1.jpg')],2), /tên khác nhau/);
  assert.throws(() => groupPaperFiles([file('1-1.jpg'),file('2-2.jpg')],2), /Phiếu 1 cần đủ/);
});
