// Định nghĩa chuẩn các dạng bài Tiếng Anh Tiểu học (Lớp 2–5) và kiểu dữ liệu Import Engine V2.

export const PRIMARY_TASK_TYPES = {
  general: {id:'general', label:'Nhóm câu hỏi', shortLabel:'Nhóm', skill:'general', isListening:false, defaultQuestionType:'single_choice'},
  listen_and_match: {
    id: 'listen_and_match',
    label: 'Listen and match (Nghe & nối cặp)',
    shortLabel: 'Nghe & nối',
    skill: 'listening',
    isListening: true,
    defaultQuestionType: 'matching_pair',
  },
  listen_and_choose: {
    id: 'listen_and_choose',
    label: 'Listen and choose (Nghe & chọn đáp án)',
    shortLabel: 'Nghe & chọn',
    skill: 'listening',
    isListening: true,
    defaultQuestionType: 'single_choice',
  },
  listen_tick_cross: {
    id: 'listen_tick_cross',
    label: 'Nghe và chọn ✓ hoặc ✗',
    shortLabel: 'Nghe ✓/✗',
    isListening: true,
    defaultQuestionType: 'listen_tick_cross',
  },
  listen_and_tick: {
    id: 'listen_and_tick',
    label: 'Listen and tick (Nghe & đánh dấu hình/đáp án)',
    shortLabel: 'Nghe & tích',
    skill: 'listening',
    isListening: true,
    defaultQuestionType: 'image_choice',
  },
  listen_and_circle: {
    id: 'listen_and_circle',
    label: 'Listen and circle (Nghe & khoanh tròn)',
    shortLabel: 'Nghe & khoanh',
    skill: 'listening',
    isListening: true,
    defaultQuestionType: 'single_choice',
  },
  listen_and_number: {
    id: 'listen_and_number',
    label: 'Listen and number (Nghe & đánh số tranh)',
    shortLabel: 'Nghe & đánh số',
    skill: 'listening',
    isListening: true,
    defaultQuestionType: 'listen_and_number',
  },
  listen_and_complete: {
    id: 'listen_and_complete',
    label: 'Listen and complete (Nghe & điền từ)',
    shortLabel: 'Nghe & điền',
    skill: 'listening',
    isListening: true,
    defaultQuestionType: 'fill_in_blanks',
  },
  listen_and_answer: {
    id: 'listen_and_answer',
    label: 'Listen and answer (Nghe & trả lời)',
    shortLabel: 'Nghe & trả lời',
    skill: 'listening',
    isListening: true,
    defaultQuestionType: 'short_answer',
  },
  read_and_match: {
    id: 'read_and_match',
    label: 'Read and match (Đọc & nối cặp)',
    shortLabel: 'Đọc & nối',
    skill: 'reading_writing',
    isListening: false,
    defaultQuestionType: 'matching_pair',
  },
  read_and_tick: {
    id: 'read_and_tick',
    label: 'Read and tick (Đọc & tích đúng/chọn hình)',
    shortLabel: 'Đọc & tích',
    skill: 'reading_writing',
    isListening: false,
    defaultQuestionType: 'true_false',
  },
  true_false: {
    id: 'true_false',
    label: 'True / False (Đúng / Sai)',
    shortLabel: 'True / False',
    skill: 'reading_writing',
    isListening: false,
    defaultQuestionType: 'true_false',
  },
  look_and_write: {
    id: 'look_and_write',
    label: 'Look and write (Nhìn tranh & viết từ/câu)',
    shortLabel: 'Nhìn & viết',
    skill: 'reading_writing',
    isListening: false,
    defaultQuestionType: 'look_and_write',
  },
  sentence_builder:{id:'sentence_builder',label:'Sentence Builder (Sắp xếp từ thành câu)',shortLabel:'Sắp xếp từ',skill:'reading_writing',isListening:false,defaultQuestionType:'sentence_builder'},
  unscramble_letters: {
    id: 'unscramble_letters',
    label: 'Unscramble letters (Sắp xếp chữ cái)',
    shortLabel: 'Sắp xếp chữ',
    skill: 'reading_writing',
    isListening: false,
    defaultQuestionType: 'unscramble_letters',
  },
  reading_passage: {
    id: 'reading_passage',
    label: 'Reading passage (Đọc hiểu đoạn văn)',
    shortLabel: 'Đọc hiểu',
    skill: 'reading_writing',
    isListening: false,
    defaultQuestionType: 'single_choice',
  },
  writing_paragraph: {
    id: 'writing_paragraph',
    label: 'Writing paragraph (Viết đoạn văn)',
    shortLabel: 'Viết đoạn',
    skill: 'reading_writing',
    isListening: false,
    defaultQuestionType: 'writing_paragraph',
  },
  speaking: {
    id: 'speaking',
    label: 'Speaking (Nói / Phỏng vấn)',
    shortLabel: 'Speaking',
    skill: 'speaking',
    isListening: false,
    defaultQuestionType: 'speaking',
  },
  needs_review: {
    id: 'needs_review',
    label: 'Needs Review (Cần giáo viên phân loại)',
    shortLabel: 'Cần rà soát',
    skill: 'general',
    isListening: false,
    defaultQuestionType: 'needs_review',
  },
};

export const PRIMARY_QUESTION_TYPE_OPTIONS = [
  { id: 'error_correction', label:'Tìm và sửa lỗi sai', appType:'error_correction' },
  { id: 'matching_pair', label: 'Nối cặp (Matching)', appType: 'matching' },
  { id: 'image_choice', label: 'Chọn hình (Image Choice A/B/C)', appType: 'mcq' },
  { id: 'true_false', label: 'Đúng / Sai (True / False)', appType: 'true_false' },
  { id: 'single_choice', label: 'Trắc nghiệm văn bản (A/B/C/D)', appType: 'mcq' },
  { id: 'listen_tick_cross', label: 'Nghe và chọn ✓ hoặc ✗', appType: 'mcq' },
  { id: 'fill_in_blanks', label: 'Điền khuyết (Fill / Complete)', appType: 'short' },
  { id: 'look_and_write', label: 'Nhìn tranh & viết (Look & Write)', appType: 'short' },
  { id:'sentence_builder',label:'Sentence Builder · Sắp xếp từ thành câu',appType:'sentence_builder' },
  { id: 'unscramble_letters', label: 'Word Builder · Sắp xếp chữ cái', appType: 'unscramble_letters' },
  { id: 'short_answer', label: 'Trả lời ngắn (Short Answer)', appType: 'short' },
  { id: 'writing_paragraph', label: 'Viết đoạn văn (Writing)', appType: 'essay' },
  { id: 'speaking', label: 'Nói (Speaking)', appType: 'essay' },
  { id: 'needs_review', label: 'Cần phân loại (Needs Review)', appType: 'short' },
];

export function makeStableId(prefix, ...parts) {
  const slug = parts
    .map((p) => String(p ?? '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, ''))
    .filter(Boolean)
    .join('_');
  return slug ? `${prefix}_${slug}` : `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

export function normalizeBbox(bbox) {
  if (!bbox) return null;
  const x = Math.max(0, Math.min(1, Number(bbox.x) || 0));
  const y = Math.max(0, Math.min(1, Number(bbox.y) || 0));
  const w = Math.max(0.01, Math.min(1 - x, Number(bbox.w) || 0.1));
  const h = Math.max(0.01, Math.min(1 - y, Number(bbox.h) || 0.1));
  return {
    x: Number(x.toFixed(4)),
    y: Number(y.toFixed(4)),
    w: Number(w.toFixed(4)),
    h: Number(h.toFixed(4)),
  };
}

export function summarizeImportDocument(doc) {
  const sections = Array.isArray(doc?.sections) ? doc.sections : [];
  let taskCount = 0;
  let questionCount = 0, cardCount = 0;
  let exampleCount = 0;
  let missingAudioTasks = 0;
  let missingAnswerQuestions = 0;
  let needsReviewQuestions = 0;
  let totalPoints = 0;
  const referencedMediaIds = new Set();

  for (const sec of sections) {
    for (const task of sec.tasks || []) {
      taskCount += 1;
      if (task.isListening && !task.audioUrl && !sec.audioUrl && task.questions?.some(q=>!q.audioUrl)) missingAudioTasks += 1;
      if (task.example) exampleCount += 1;
      (task.mediaIds || []).forEach((id) => referencedMediaIds.add(id));
      for (const q of task.questions || []) {
        if (q.isExample) {
          exampleCount += 1;
          continue;
        }
        cardCount++;
        if(q.type==='matching'){
          questionCount+=q.pairs.length;
          totalPoints+=q.points;
          for(const p of q.pairs){
            if(!q.links[p.left.id]) missingAnswerQuestions++;
            for(const x of [p.left,p.right])if(x.mediaId)referencedMediaIds.add(x.mediaId);
          }
          continue;
        }
        questionCount += 1;
        totalPoints += Number(q.points) || 0;
        if (!['writing_paragraph','speaking'].includes(q.type) && (q.type==='true_false' && q.statements?.length
            ? q.statements.some(st=>!st.answer) : !String(q.answer ?? '').trim())) {
          missingAnswerQuestions += 1;
        }
        if (q.needsReview || q.type === 'needs_review') {
          needsReviewQuestions += 1;
        }
        (q.mediaIds || []).forEach((id) => referencedMediaIds.add(id));
        (q.options || []).forEach((opt) => {
          if (opt?.mediaId) referencedMediaIds.add(opt.mediaId);
        });
        if (q.pair?.leftMediaId) referencedMediaIds.add(q.pair.leftMediaId);
        if (q.pair?.rightMediaId) referencedMediaIds.add(q.pair.rightMediaId);
      }
    }
  }

  return {
    sectionCount: sections.length,
    taskCount,
    questionCount,cardCount,
    exampleCount,
    mediaCount: Object.keys(doc?.mediaMap || {}).length,
    referencedMediaCount: referencedMediaIds.size,
    missingAudioTasks,
    missingAnswerQuestions,
    needsReviewQuestions,
    totalPoints: Number(totalPoints.toFixed(2)),
  };
}
