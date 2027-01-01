import {trueFalsePoints} from './importer/scores.js';
import { eligible } from './publishing.js';
import { canonical, indices } from './importer/choices.js';

const round = value => Math.round((value + Number.EPSILON) * 100) / 100;
export const cleanPaperCode = value => String(value ?? '').trim().toUpperCase();

export function samePaperQuestions(first, second) {
  if (first === second) return true;
  if (!first || !second || typeof first !== 'object' || typeof second !== 'object' ||
      Array.isArray(first) !== Array.isArray(second)) return false;
  const keys = Object.keys(first);
  return keys.length === Object.keys(second).length &&
    keys.every(key => Object.hasOwn(second, key) && samePaperQuestions(first[key], second[key]));
}

export function paperStudentMatches(assignment, students, code) {
  const normalized = cleanPaperCode(code);
  if (!assignment || !normalized) return [];
  return students.filter(student => student.workspaceId === assignment.workspaceId &&
    cleanPaperCode(student.studentCode) === normalized && eligible(assignment, student));
}

export const paperManualQuestions = exam => (exam.questions || []).filter(q =>
  !q.isExample && !['mcq', 'true_false'].includes(q.type) && Number(q.points) > 0);

export function paperSubmission(exam, assignment, student, input, teacherId) {
  const name = input.name.trim();
  if (!name || name.length > 120) throw Error('Hãy nhập họ tên học sinh, tối đa 120 ký tự.');
  if (!assignment || assignment.examId !== exam.id || assignment.workspaceId !== exam.workspaceId)
    throw Error('Đợt giao bài không còn khớp với đề.');
  if (student && paperStudentMatches(assignment, [student], input.code).length !== 1)
    throw Error('Số báo danh hoặc danh sách học sinh đã thay đổi. Hãy kiểm tra lại.');

  const answers = {};
  const paperQuestionScores = {};
  let correctCount = 0, wrongCount = 0, autoScore = 0, manualScore = 0;
  for (const q of exam.questions || []) {
    if (q.isExample) continue;
    const max = Number(q.points || 0);
    let earned = 0, correct = false;
    if (q.type === 'mcq') {
      const selected = input.answers[q.id];
      const key = indices(q.answer);
      if (typeof selected !== 'string' || !key.length ||
          key.some(index => index >= (q.options?.length || 0))) throw Error('Câu khoanh còn thiếu đáp án hoặc chưa được đọc.');
      const marked = indices(selected);
      if (marked.some(index => index >= q.options.length) || (!q.multiple && marked.length > 1)) throw Error('Còn lựa chọn khoanh cần xem lại.');
      answers[q.id] = canonical(marked);
      correct = answers[q.id] === canonical(key);
      earned = correct ? max : 0;
    } else if (q.type === 'true_false') {
      const values = input.answers[q.id];
      const statements = q.statements || [];
      if (!statements.length || !values || statements.some(s => !['T','F'].includes(s.answer) || !['','T','F'].includes(values[s.id])))
        throw Error('Câu đúng/sai còn thiếu đáp án hoặc chưa được đọc.');
      answers[q.id] = Object.fromEntries(statements.map(s => [s.id, values[s.id]]));
      const hits = statements.filter(s => values[s.id] === s.answer).length;
      correct = hits === statements.length;
      earned = trueFalsePoints(q,hits);
    } else if (max > 0) {
      const value = input.manual[q.id];
      earned = Number(value);
      if (value == null || String(value).trim() === '' || !Number.isFinite(earned) || earned < 0 || earned > max)
        throw Error('Hãy nhập điểm hợp lệ cho các câu chấm tay.');
      earned = round(earned);
      manualScore += earned;
      correct = earned === max;
    } else continue;
    if (q.type === 'mcq' || q.type === 'true_false') autoScore += earned;
    paperQuestionScores[q.id] = { earned, max, correct };
    if (correct) correctCount++; else wrongCount++;
  }

  return {
    source: 'paper', paperGuest: !student, paperQuestionScores, recordedBy: teacherId,
    workspaceId: assignment.workspaceId, assignmentId: assignment.id, examId: exam.id, examTitle: assignment.examTitle,
    studentId: student?.id || input.guestId, studentName: name, studentCode: student?.studentCode || cleanPaperCode(input.code),
    classId: student?.classId || '', answers, answerImages: {}, autoScore: round(autoScore),
    essayScore: round(manualScore), finalScore: round(autoScore + manualScore), correctCount, wrongCount,
    status: 'graded', submittedAt: input.submittedAt,
  };
}
