import { choiceLabel } from './answerSheet.js';
import { gradeMatch } from './importer/matching.js';

export const paperShortAnswer = question => ['short', 'word_bank'].includes(question?.type);
export const paperEssay = question => question?.type === 'essay' && question.primarySubType !== 'speaking';

const normalizeText = value => String(value ?? '').normalize('NFC').trim().toLowerCase().replace(/[.?!]+$/g, '').trimEnd().replace(/\s+/g, ' ');

export function reviewedWrittenScore(question, fields, answers) {
  if (!fields.length || fields.some(field => !Object.hasOwn(answers, field.id))) return null;
  if (question.type === 'matching') {
    const { left = [], right = [] } = question.matching || {};
    if (fields.length !== left.length || !question.matchKey?.length ||
        question.matchKey.some(pair => !pair.rightId)) return null;
    const links = {};
    for (const field of fields) {
      const letter = answers[field.id].trim().toUpperCase();
      const index = right.findIndex((_, i) => choiceLabel(i) === letter);
      if (letter && index < 0) return null;
      if (index >= 0) links[left[field.part - 1].id] = right[index].id;
    }
    return gradeMatch(question, links).earned;
  }
  if (!paperShortAnswer(question)) return null;
  const keys = [question.answer, ...(question.acceptedAnswers || [])]
    .flatMap(item => String(item ?? '').split('|')).map(normalizeText).filter(Boolean);
  if (!keys.length) return null;
  return keys.includes(normalizeText(answers[fields[0].id])) ? Number(question.points || 0) : 0;
}

export function groupPaperFiles(files, pageCount) {
  if (!files.length || pageCount < 1 || files.length % pageCount)
    throw Error(`Hãy chọn đủ ${pageCount} ảnh cho mỗi phiếu và đặt tên theo thứ tự học sinh, rồi đến số trang.`);
  const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (new Set(sorted.map(file => file.name)).size !== sorted.length)
    throw Error('Các ảnh trong cùng lượt cần có tên khác nhau để ghép đúng trang.');
  if (pageCount === 1) return sorted.map(file => [file]);
  const groups = new Map();
  for (const file of sorted) {
    const match = file.name.match(/^(.+)[-_](\d+)\.[^.]+$/);
    const page = Number(match?.[2]);
    if (!match || page < 1 || page > pageCount)
      throw Error('Đặt tên ảnh theo mẫu mã-phiếu-số-trang, ví dụ 01-1.jpg, 01-2.jpg.');
    const group = groups.get(match[1]) || new Map();
    if (group.has(page)) throw Error(`Phiếu ${match[1]} có hai ảnh cho trang ${page}.`);
    group.set(page, file);
    groups.set(match[1], group);
  }
  for (const [name, pages] of groups) {
    if (pages.size !== pageCount) throw Error(`Phiếu ${name} cần đủ ${pageCount} trang.`);
  }
  return [...groups.values()].map(pages => Array.from({length: pageCount}, (_, i) => pages.get(i + 1)));
}

export function validatedEssaySuggestion(result, max) {
  if (typeof result?.score !== 'number' || !Number.isFinite(result.score) || result.score < 0 ||
      result.score > max || typeof result.reason !== 'string' || !result.reason.trim()) return null;
  return { score: Number(result.score.toFixed(2)), reason: result.reason.trim().slice(0, 800) };
}
