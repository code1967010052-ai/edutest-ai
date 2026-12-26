import assert from 'node:assert/strict';
import { test } from 'node:test';
import { paperStudentMatches, paperSubmission, samePaperQuestions } from '../src/modules/exam-studio/paperResults.js';

const exam = { id: 'exam', workspaceId: 'ws', questions: [
  { id: 'q1', type: 'mcq', options: ['A','B','C'], answer: '1,2', multiple: true, points: 2 },
  { id: 'q2', type: 'true_false', statements: [{ id: 's1', answer: 'T' }, { id: 's2', answer: 'F' }], points: 2 },
  { id: 'q3', type: 'matching', points: 2 },
  { id: 'q4', type: 'essay', points: 4 },
] };
const assignment = { id: 'round', examId: 'exam', workspaceId: 'ws', targetType: 'class', classIds: ['class'], examTitle: 'Đề mẫu' };
const student = { id: 'account', fullName: 'Nguyễn An', studentCode: '001A', workspaceId: 'ws', classId: 'class' };
const input = { name: 'Nguyễn An', code: ' 001a ', guestId: 'guest-uuid', submittedAt: '2026-12-26T05:00:00.000Z',
  answers: { q1: '2,1', q2: { s1: 'T', s2: 'T' } }, manual: { q3: 2, q4: '3.25' } };

test('exam revision comparison tolerates Firestore field order but preserves question order and answer keys', () => {
  assert(samePaperQuestions([{ id: 'a', answer: '1' }], [{ answer: '1', id: 'a' }]));
  assert(!samePaperQuestions([{ id: 'a', answer: '1' }], [{ answer: '2', id: 'a' }]));
  assert(!samePaperQuestions([{ id: 'a' }, { id: 'b' }], [{ id: 'b' }, { id: 'a' }]));
});

test('paper identity matches only an exact code within the assignment roster', () => {
  const other = { ...student, id: 'other', classId: 'another' };
  assert.deepEqual(paperStudentMatches(assignment, [student, other], input.code), [student]);
  assert.deepEqual(paperStudentMatches(assignment, [student], '01A'), []);
  assert.deepEqual(paperStudentMatches(assignment, [{ ...student, archived: true }], input.code), []);
  assert.deepEqual(paperStudentMatches({ ...assignment, targetType: 'everyone' },
    [{ ...student, workspaceId: 'another' }], input.code), []);
});

test('stores linked and guest paper grades in the same result format without an online attempt', () => {
  const linked = paperSubmission(exam, assignment, student, input, 'teacher');
  assert.equal(linked.studentId, 'account');
  assert.equal(linked.paperGuest, false);
  assert.equal(linked.source, 'paper');
  assert.equal(linked.attempt, undefined);
  assert.equal(linked.autoScore, 3);
  assert.equal(linked.finalScore, 8.25);
  assert.deepEqual(linked.paperQuestionScores.q4, { earned: 3.25, max: 4, correct: false });
  const guest = paperSubmission(exam, assignment, null, { ...input, name: 'Lê Bình', code: '999' }, 'teacher');
  assert.equal(guest.studentId, 'guest-uuid');
  assert.equal(guest.studentName, 'Lê Bình');
  assert.equal(guest.paperGuest, true);
  assert.equal(guest.finalScore, linked.finalScore);
});

test('rejects incomplete or mismatched paper grades', () => {
  assert.throws(() => paperSubmission(exam, assignment, student, { ...input, code: '001B' }, 'teacher'), /Số báo danh/);
  assert.throws(() => paperSubmission(exam, assignment, student, { ...input, manual: { q3: 1 } }, 'teacher'), /điểm hợp lệ/);
  assert.throws(() => paperSubmission(exam, assignment, student, { ...input, answers: {} }, 'teacher'), /chưa được đọc/);
});
