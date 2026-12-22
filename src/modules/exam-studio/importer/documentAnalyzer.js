// Document Analysis Engine V2:
// 1. Phân tích cấu trúc hình học (tọa độ x, y, số trang, bảng, ảnh) -> Exam -> Sections -> Tasks -> Questions -> Options -> MediaRefs -> AnswerKey.
// 2. Hỗ trợ phân tích tăng cường đa phương thức bằng Gemini Vision (gửi cả ảnh từng trang PDF + văn bản có tọa độ, KHÔNG chỉ gửi chuỗi phẳng).
// 3. Quy tắc an toàn bắt buộc:
//    - Không tự suy đoán đáp án khi đề không có Answer Key (gắn answerStatus = 'missing').
//    - Không gom cả đề thành 1 câu tự luận.
//    - Phân biệt rõ Task cha (đề dẫn) và các câu hỏi/cặp nối con.
//    - Đánh dấu Missing Audio cho bài nghe chưa có file âm thanh và Needs Review cho câu chưa rõ loại.

import { PRIMARY_TASK_TYPES, makeStableId } from './primaryTaskTypes.js';

const SECTION_HEADER_RE =
  /^\s*(?:(?:PART|PHẦN)\s*(?:[IVX]+|\d+|[A-D])\s*[.:\-–]?\s*)?(?:(LISTENING|READING\s*(?:AND|&)\s*WRITING|READING|WRITING|SPEAKING|PHONICS|LANGUAGE\s*FOCUS|VOCABULARY\s*(?:AND|&)\s*GRAMMAR|NGHE|ĐỌC\s*(?:VÀ|&)\s*VIẾT|ĐỌC\s*HIỂU|VIẾT|NÓI))\b/i;

const TASK_HEADER_EXPLICIT_RE =
  /^\s*(?:Task|Exercise|Part|Section|Bài|Question)\s*(\d+|[IVX]+)\s*[.:\-–)]?\s*(.*)$/i;

const TASK_VERB_RE =
  /\b(listen\s+and|read\s+and|look\s+and|unscramble|reorder\s+the\s+letters|put\s+the\s+letters|arrange\s+the\s+letters|order\s+the\s+letters|circle\s+the|tick\s+(?:true|the|a|or)|match\s+the|complete\s+the|write\s+(?:a\s+paragraph|about|true|t\s+or\s+f|the\s+missing|one\s+word)|choose\s+the|answer\s+the|ask\s+and\s+answer|point\s+and\s+say|look\s+at\s+the\s+pictures?|nghe\s+và|đọc\s+và|nhìn\s+tranh|sắp\s+xếp\s+chữ)\b/i;

const TEACHER_KEY_START_RE =
  /^\s*(?:[-–—=*#•]+\s*)?(?:(?:PART|PHẦN)\s+[IVX\dA-Z]+\s*[.:\-–]?\s*)?(?:ANSWER\s*KEYS?|ĐÁP\s*ÁN(?:\s*(?:VÀ|&)\s*(?:HƯỚNG\s*DẪN\s*CHẤM|THANG\s*ĐIỂM))?|HƯỚNG\s*DẪN\s*CHẤM|KEY\s*[:\-])(?:\b|$)/i;

const TEACHER_SCRIPT_START_RE =
  /^\s*(?:[-–—=*#•]+\s*)?(?:(?:PART|PHẦN)\s+[IVX\dA-Z]+\s*[.:\-–]?\s*)?(?:AUDIO\s*SCRIPTS?|AUDIOSCRIPTS?|TAPE\s*SCRIPTS?|TAPESCRIPTS?|LISTENING\s*SCRIPTS?|TRANSCRIPTS?|NỘI\s*DUNG\s*BÀI\s*NGHE|LỜI\s*BÀI\s*NGHE)(?:\b|$)/i;

const EXAMPLE_LINE_RE =
  /^\s*(?:(?:Example|Ex\.?\s*0|Ví\s*dụ)\b|0\s*[.):\-])/i;

const IGNORE_HEADER_FOOTER_RE =
  /^(?:page\s*\d+(?:\s*\/\s*\d+|\s+of\s+\d+)?$|trang\s*\d+$|[-–—\s]*the\s*end[-–—.\s]*$|hết\.?$|full\s*name\s*:|name\s*:|student(?:'s)?\s*name\s*:|class\s*:|school\s*:|date\s*:|mark\s*:|score\s*:|time\s*(?:allowed)?\s*:|họ\s*và\s*tên\s*:|lớp\s*:|trường\s*:|điểm\s*:|nhận\s*xét\s*:|phòng\s*giáo\s*dục|sở\s*giáo\s*dục|ubnd\b|năm\s*học\b|mark\s+listening\s+reading|\d+\s*\/\s*\d+$)/i;

const EXAM_TITLE_RE =
  /(?:END[- ]?OF[- ]?TERM|FINAL\s*TEST|MID[- ]?TERM|ENGLISH\s*TEST|SEMESTER\s*\d|ĐỀ\s*(?:KIỂM\s*TRA|KHẢO\s*SÁT|THI)|FIRST\s*TERM\s*TEST|SECOND\s*TERM\s*TEST)/i;

function cleanText(s) {
  return String(s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

export function classifyPrimaryTaskType(titleAndInstruction, sectionSkill = 'general', hasTaskMedia = false) {
  const txt = cleanText(titleAndInstruction).toLowerCase();
  const isListening = sectionSkill === 'listening' || /\blisten\b|nghe\b/i.test(txt);

  if (/\bspeaking\b|\bask\s+and\s+answer\b|\bpoint\s+and\s+say\b|\blook\s+and\s+say\b|\binterview\b/i.test(txt)) {
    return { taskType: 'speaking', questionType: 'speaking', isListening: false };
  }
  if (/\bunscramble\b|\breorder\s+(?:the\s+)?letters?\b|\bput\s+(?:the\s+)?letters?\s+in\s+order\b|\barrange\s+(?:the\s+)?letters?\b|\border\s+(?:the\s+)?letters?\b|sắp\s*xếp\s*chữ/i.test(txt)) {
    return { taskType: 'unscramble_letters', questionType: 'unscramble_letters', isListening: false };
  }
  if (/\bwrite\s+a\s+paragraph\b|\bwrite\s+about\b|\bwrite\s+\d+\s*[-–]\s*\d+\s*sentences\b|viết\s+đoạn/i.test(txt)) {
    return { taskType: 'writing_paragraph', questionType: 'writing_paragraph', isListening: false };
  }
  if (isListening && /\bmatch\b|\bdraw\s+lines?\b|nối/i.test(txt)) {
    return { taskType: 'listen_and_match', questionType: 'matching_pair', isListening: true };
  }
  if (isListening && /\bnumber\b|đánh\s*số/i.test(txt)) {
    return { taskType: 'listen_and_number', questionType: 'listen_and_number', isListening: true };
  }
  if (/[✓✔].*[✗✘×]|\btrue\s*(?:\(t\))?\s*(?:or|\/)\s*false\b|\bt\s*(?:or|\/)\s*f\b|\byes\s*(?:or|\/)\s*no\b|\btick\s*(?:✓|v)?\s*or\s*cross\b|đúng\s*(?:hay|\/)\s*sai/i.test(txt)) {
    return { taskType: 'true_false', questionType: 'true_false', isListening };
  }
  if (isListening && /\b(?:complete|fill|write)\b|điền/i.test(txt)) {
    return { taskType: 'listen_and_complete', questionType: 'fill_in_blanks', isListening: true };
  }
  if (isListening && /\banswer\b|trả\s*lời/i.test(txt)) {
    return { taskType: 'listen_and_answer', questionType: 'short_answer', isListening: true };
  }
  if (isListening && /\btick\b/i.test(txt)) {
    return { taskType: 'listen_and_tick', questionType: 'image_choice', isListening: true };
  }
  if (isListening && /\bcircle\b/i.test(txt)) {
    const picHint = /\bpicture|image|tranh|hình\b/i.test(txt) || hasTaskMedia;
    return {
      taskType: 'listen_and_circle',
      questionType: picHint ? 'image_choice' : 'single_choice',
      isListening: true,
    };
  }
  if (isListening && /\bchoose\b/i.test(txt)) {
    const picHint = /\bpicture|image|tranh|hình\b/i.test(txt) || hasTaskMedia;
    return {
      taskType: 'listen_and_choose',
      questionType: picHint ? 'image_choice' : 'single_choice',
      isListening: true,
    };
  }
  if (/\bmatch\b|nối/i.test(txt)) {
    return { taskType: 'read_and_match', questionType: 'matching_pair', isListening: false };
  }
  if (/\bread\s+and\s+tick\b/i.test(txt)) {
    return { taskType: 'read_and_tick', questionType: 'true_false', isListening: false };
  }
  if (/\blook\s+(?:at\s+the\s+pictures?\s+)?and\s+write\b|nhìn\s+tranh\s+và\s+viết/i.test(txt)) {
    return { taskType: 'look_and_write', questionType: 'look_and_write', isListening: false };
  }
  if (/\bread\s+(?:the\s+)?(?:passage|text|story|letter|email|dialogue)\b|\bread\s+and\s+(?:answer|circle|choose|complete)\b/i.test(txt)) {
    return { taskType: 'reading_passage', questionType: 'single_choice', isListening: false };
  }
  if (isListening) {
    return { taskType: 'listen_and_choose', questionType: hasTaskMedia ? 'image_choice' : 'single_choice', isListening: true };
  }
  return { taskType: 'needs_review', questionType: 'needs_review', isListening: false };
}

function detectSectionSkill(title) {
  const t = cleanText(title).toLowerCase();
  if (/listening|nghe/i.test(t) && !/reading|writing|đọc|viết/i.test(t)) return 'listening';
  if (/reading|writing|đọc|viết/i.test(t)) return 'reading_writing';
  if (/speaking|nói/i.test(t)) return 'speaking';
  return 'general';
}

// Tách dòng thành phần đề học sinh vs Audio Script vs Answer Key trên mảng dòng có tọa độ
function separateTeacherSections(lines) {
  const examLines = [];
  const audioScriptLines = [];
  const answerKeyLines = [];
  let zone = 'exam'; // 'exam' | 'audio_script' | 'answer_key'

  for (const ln of lines || []) {
    const plain = cleanText(ln.plainText || ln.text);
    if (!plain && !(ln.mediaIds?.length)) continue;

    if (zone === 'audio_script' && SECTION_HEADER_RE.test(plain) && !/listening|nghe/i.test(plain)) {
      zone = 'exam';
      examLines.push(ln);
      continue;
    }
    if (TEACHER_KEY_START_RE.test(plain)) {
      zone = 'answer_key';
      answerKeyLines.push(plain);
      continue;
    }
    if (TEACHER_SCRIPT_START_RE.test(plain)) {
      zone = 'audio_script';
      audioScriptLines.push(plain);
      continue;
    }
    if (zone === 'answer_key') answerKeyLines.push(plain);
    else if (zone === 'audio_script') audioScriptLines.push(plain);
    else examLines.push(ln);
  }

  return {
    examLines,
    audioScriptRaw: audioScriptLines.join('\n').trim(),
    answerKeyRaw: answerKeyLines.join('\n').trim(),
  };
}

// Parse các lựa chọn A. ... B. ... C. ... (D. ...) trên 1 dòng (hỗ trợ cả đáp án chữ và nhãn hình trống A  B  C)
function parseInlineOptions(text) {
  const str = String(text || '').replace(/\t+/g, '  ');
  // Trường hợp chỉ có nhãn chữ A   B   C (hoặc a   b   c) cho câu chọn hình
  const pureLabelMatch = str.trim().match(/^([A-Da-d])[.)]?\s+([A-Da-d])[.)]?(?:\s+([A-Da-d])[.)]?)?(?:\s+([A-Da-d])[.)]?)?$/);
  if (pureLabelMatch) {
    const letters = pureLabelMatch.slice(1).filter(Boolean).map((l) => l.toUpperCase());
    const expected = ['A', 'B', 'C', 'D'].slice(0, letters.length);
    if (letters.length >= 2 && letters.every((l, i) => l === expected[i])) {
      return {
        prefix: '',
        isPureLetterLabels: true,
        options: letters.map((l) => ({ label: l, text: '' })),
      };
    }
  }

  const re = /(?:^|\s)([A-Da-d])[.)]\s*/g;
  const hits = [];
  let m;
  while ((m = re.exec(str)) !== null) {
    hits.push({ letter: m[1].toUpperCase(), start: m.index, contentStart: m.index + m[0].length });
  }
  if (hits.length < 2) return null;
  const expected = ['A', 'B', 'C', 'D'].slice(0, hits.length);
  if (!hits.every((h, idx) => h.letter === expected[idx])) return null;
  const prefix = str.slice(0, hits[0].start).trim();
  const options = hits.map((h, idx) => {
    const end = idx + 1 < hits.length ? hits[idx + 1].start : str.length;
    return { label: h.letter, text: cleanText(str.slice(h.contentStart, end)) };
  });
  return {
    prefix,
    isPureLetterLabels: options.every((o) => !o.text),
    options,
  };
}

// Nhận diện chuỗi chữ cái bị xáo trộn cho dạng Unscramble letters (VD: "c / a / t", "b-o-o-k", "p e n c i l", "o/b/o/k")
function detectScrambledLetters(str) {
  const s = cleanText(str)
    .replace(/[-_]{2,}/g, ' ')
    .replace(/→|->|=>/g, ' ')
    .trim();
  const slashMatch = s.match(/\b([a-zA-Z](?:\s*[\/\-]\s*[a-zA-Z]){2,14})\b/);
  if (slashMatch) return slashMatch[1].replace(/\s*([\/\-])\s*/g, ' / ');
  const spacedMatch = s.match(/(?:^|\s)([a-zA-Z](?:\s+[a-zA-Z]){2,14})(?=\s|$)/);
  if (spacedMatch) return spacedMatch[1].trim().split(/\s+/).join(' / ');
  return '';
}

// Trích xuất đáp án từ Answer Key RAW (CHỈ chạy khi đề thực sự có Answer Key — không bao giờ tự suy đoán)
function parseAnswerKeyEntries(answerKeyRaw) {
  if (!String(answerKeyRaw || '').trim()) return [];
  const entries = [];
  for (const rawLine of String(answerKeyRaw).split('\n')) {
    const line = cleanText(rawLine);
    if (!line || TEACHER_KEY_START_RE.test(line)) continue;
    const multiRe = /(?:^|\s)(\d{1,3})\s*[.):\-]\s*(TRUE|FALSE|[A-Za-z0-9]+)(?=\s|$|[;,])/gi;
    const hits = [];
    let m;
    while ((m = multiRe.exec(line)) !== null) {
      const n = Number(m[1]);
      if (n >= 1 && n <= 200) {
        let val = m[2].trim();
        if (/^TRUE$/i.test(val)) val = 'T';
        else if (/^FALSE$/i.test(val)) val = 'F';
        hits.push({ num: n, value: val });
      }
    }
    if (hits.length >= 2) {
      entries.push(...hits);
      continue;
    }
    const single = line.match(/^(?:Câu\s*|Question\s*)?(\d{1,3})\s*[.):\-]\s*(.+)$/i);
    if (single) {
      const n = Number(single[1]);
      if (n >= 1 && n <= 200) {
        let val = cleanText(single[2]);
        if (/^TRUE$/i.test(val)) val = 'T';
        else if (/^FALSE$/i.test(val)) val = 'F';
        entries.push({ num: n, value: val });
      }
    }
  }
  return entries;
}

// Tìm các media thuộc vùng (pageNumber, yMin..yMax) của 1 Task
function findMediaInRange(mediaList, startPage, startY, endPage, endY) {
  return (mediaList || []).filter((m) => {
    const p = m.pageNumber || 1;
    if (p < startPage || p > endPage) return false;
    const midY = m.bbox ? m.bbox.y + m.bbox.h * 0.5 : 0.5;
    if (p === startPage && startPage === endPage) {
      return midY >= startY - 0.025 && midY <= endY + 0.025;
    }
    if (p === startPage) return midY >= startY - 0.025;
    if (p === endPage) return midY <= endY + 0.025;
    return true;
  });
}

// Trích xuất các câu hỏi / cặp nối con bên trong 1 Task đã khoanh vùng
function buildQuestionsForTask(rawTask, secIdx, taskIdx, taskMedia, defaultPoints) {
  const lines = rawTask.lines || [];
  const taskId = makeStableId('tsk', secIdx + 1, taskIdx + 1);
  const hasMedia = taskMedia.length > 0 || lines.some((l) => (l.mediaIds || []).length > 0);
  const classified = classifyPrimaryTaskType(
    `${rawTask.title} ${rawTask.instruction}`,
    rawTask.sectionSkill,
    hasMedia
  );

  let taskType = classified.taskType;
  let defaultQType = classified.questionType;
  const isListening = classified.isListening;

  const taskInlineMediaIds = [];
  for (const ln of lines) {
    (ln.mediaIds || []).forEach((id) => {
      if (!taskInlineMediaIds.includes(id)) taskInlineMediaIds.push(id);
    });
  }
  const allTaskMediaIds = [...new Set([...taskInlineMediaIds, ...taskMedia.map((m) => m.id)])];

  const questions = [];
  const passageLines = [];
  let exampleObj = null;
  let lastQ = null;
  let skippingExampleOpts = false;

  const rightPool = []; // dùng cho Read & Match / Listen & Match khi cột phải nằm riêng (A..E / a..e)

  const makeQuestion = (qRef, overrides = {}) => {
    const idx = questions.length + 1;
    return {
      id: makeStableId('q', secIdx + 1, taskIdx + 1, idx),
      taskId,
      questionRef: String(qRef || idx),
      type: overrides.type || defaultQType,
      isExample: false,
      prompt: overrides.prompt || '',
      options: overrides.options || [],
      pair: overrides.pair || null,
      scrambledLetters: overrides.scrambledLetters || '',
      mediaIds: overrides.mediaIds || [],
      pageNumber: overrides.pageNumber || rawTask.startPage || 1,
      bbox: overrides.bbox || null,
      points: defaultPoints,
      answer: '',
      acceptedAnswers: [],
      answerStatus: 'missing',
      needsReview: (overrides.type || defaultQType) === 'needs_review',
      reviewReason: (overrides.type || defaultQType) === 'needs_review' ? 'Chưa xác định chắc chắn dạng câu hỏi' : '',
    };
  };

  // --- ĐẶC THÙ 1: Dạng Nối cặp (Listen and match / Read and match) ---
  if (taskType === 'listen_and_match' || taskType === 'read_and_match') {
    const leftItems = [];
    const seenNums = new Set();

    for (const ln of lines) {
      const plain = cleanText(ln.plainText || ln.text);
      if (!plain || IGNORE_HEADER_FOOTER_RE.test(plain)) continue;
      if (EXAMPLE_LINE_RE.test(plain)) {
        exampleObj = {
          id: makeStableId('ex', secIdx + 1, taskIdx + 1),
          text: plain,
          points: 0,
          mediaIds: ln.mediaIds || [],
        };
        continue;
      }

      // 1a. Dòng bảng 2 cột từ PDF/DOCX: "1. What's your name? \t A. My name is Hoa."
      if ((ln.columns || []).length >= 2) {
        const leftCol = cleanText(ln.columns[0].text);
        const rightCol = cleanText(ln.columns.slice(1).map((c) => c.text).join(' '));
        const leftNum = leftCol.match(/^(\d{1,2})\s*[.):\-]?\s*(.*)$/);
        const rightLet = rightCol.match(/^([A-Fa-f])\s*[.):\-]?\s*(.*)$/);
        if (leftNum && Number(leftNum[1]) >= 1 && Number(leftNum[1]) <= 20) {
          const n = Number(leftNum[1]);
          if (!seenNums.has(n)) {
            seenNums.add(n);
            leftItems.push({
              num: n,
              text: cleanText(leftNum[2]),
              pageNumber: ln.pageNumber,
              bbox: ln.bbox,
              mediaIds: ln.mediaIds || [],
            });
          }
          if (rightLet) {
            rightPool.push({ label: rightLet[1].toUpperCase(), text: cleanText(rightLet[2]) });
          } else if (rightCol) {
            rightPool.push({ label: String.fromCharCode(65 + rightPool.length), text: rightCol });
          }
          continue;
        }
      }

      // 1b. Dòng chứa nhiều số ngang hàng cho Listen & Match tranh: "1   2   3   4" hoặc "0   1   2   3   4"
      const multiNums = plain.match(/^(?:0[.)]?\s+)?(1[.)]?\s+2[.)]?(?:\s+3[.)]?)?(?:\s+4[.)]?)?(?:\s+5[.)]?)?(?:\s+6[.)]?)?)$/);
      if (multiNums) {
        const nums = plain.match(/\d+/g).map(Number).filter((n) => n >= 1 && n <= 20);
        for (const n of nums) {
          if (!seenNums.has(n)) {
            seenNums.add(n);
            leftItems.push({ num: n, text: `Mục nối ${n}`, pageNumber: ln.pageNumber, bbox: ln.bbox, mediaIds: [] });
          }
        }
        continue;
      }

      // 1c. Dòng chứa nhiều chữ cái ngang hàng cho cột nối: "A   B   C   D" hoặc "a   b   c   d"
      const multiLetters = plain.match(/^([A-Fa-f])[.)]?(?:\s+([A-Fa-f])[.)]?){1,6}$/);
      if (multiLetters) {
        const lets = plain.match(/[A-Fa-f]/g).map((l) => l.toUpperCase());
        for (const l of lets) {
          if (!rightPool.some((r) => r.label === l)) {
            rightPool.push({ label: l, text: `Tranh / Mục ${l}` });
          }
        }
        continue;
      }

      // 1d. Dòng đơn bắt đầu bằng số "1. ..."
      const singleNum = plain.match(/^(\d{1,2})\s*[.):\-]\s*(.*)$/);
      if (singleNum && Number(singleNum[1]) >= 1 && Number(singleNum[1]) <= 20) {
        const n = Number(singleNum[1]);
        if (!seenNums.has(n)) {
          seenNums.add(n);
          leftItems.push({
            num: n,
            text: cleanText(singleNum[2]) || `Mục nối ${n}`,
            pageNumber: ln.pageNumber,
            bbox: ln.bbox,
            mediaIds: ln.mediaIds || [],
          });
        }
        continue;
      }

      // 1e. Dòng đơn bắt đầu bằng chữ cái "A. ..." hoặc "a. ..."
      const singleLet = plain.match(/^([A-Fa-f])\s*[.):\-]\s*(.+)$/);
      if (singleLet) {
        const lbl = singleLet[1].toUpperCase();
        if (!rightPool.some((r) => r.label === lbl)) {
          rightPool.push({ label: lbl, text: cleanText(singleLet[2]) });
        }
        continue;
      }
    }

    // Nếu Listen & Match chỉ có hình ảnh (không in text số 1..4), ước lượng số cặp từ số ảnh phát hiện được
    if (leftItems.length === 0 && taskMedia.length >= 2) {
      const estimatedPairs = Math.min(6, Math.max(2, Math.floor(taskMedia.length / 2)));
      for (let i = 1; i <= estimatedPairs; i++) {
        leftItems.push({ num: i, text: `Cặp nối ${i}`, pageNumber: rawTask.startPage || 1, bbox: null, mediaIds: [] });
      }
    }

    leftItems.sort((a, b) => a.num - b.num);
    leftItems.forEach((li, idx) => {
      const matchedMedia = li.mediaIds?.length
        ? li.mediaIds
        : taskMedia[idx]
        ? [taskMedia[idx].id]
        : [];
      const rightSummary = rightPool.length
        ? rightPool.map((r) => `${r.label}. ${r.text}`).join(' | ')
        : '';
      questions.push(
        makeQuestion(li.num, {
          type: 'matching_pair',
          prompt: li.text || `Cặp nối ${li.num}`,
          pair: {
            leftText: li.text || `Mục ${li.num}`,
            rightOptions: rightPool.map((r) => ({ label: r.label, text: r.text })),
            rightSummary,
            leftMediaId: matchedMedia[0] || '',
            rightMediaId: '',
          },
          mediaIds: matchedMedia,
          pageNumber: li.pageNumber,
          bbox: li.bbox,
        })
      );
    });
  } else {
    // --- ĐẶC THÙ 2: Các dạng còn lại (Image Choice, True/False, MCQ, Unscramble, Look & Write, Reading, Writing, Speaking) ---
    for (const ln of lines) {
      const plain = cleanText(ln.plainText || ln.text);
      if (!plain && !(ln.mediaIds?.length)) continue;
      if (plain && IGNORE_HEADER_FOOTER_RE.test(plain)) continue;

      // Bỏ dòng tiêu đề cột bảng "True   False" / "T   F"
      if (/^(?:true\s+false|t\s+f|yes\s+no|tick\s+cross)$/i.test(plain)) continue;

      // Dòng Example mẫu -> tách riêng, 0 điểm
      if (plain && EXAMPLE_LINE_RE.test(plain)) {
        exampleObj = {
          id: makeStableId('ex', secIdx + 1, taskIdx + 1),
          text: plain,
          points: 0,
          mediaIds: ln.mediaIds || [],
        };
        lastQ = null;
        skippingExampleOpts = true;
        continue;
      }

      if (skippingExampleOpts && plain && parseInlineOptions(plain)) {
        if (exampleObj) exampleObj.text = `${exampleObj.text}\n${plain}`;
        skippingExampleOpts = false;
        continue;
      }
      skippingExampleOpts = false;

      // Trường hợp câu đánh số: "1. ...", "1) ...", hoặc chỉ có "1." / "1" đứng trước tranh (Listen & Tick / Image Choice)
      const numberedMatch = plain.match(/^(?:(?:Câu|Question)\s*)?(\d{1,3})\s*[.):\-]\s*(.*)$/i)
        || (defaultQType === 'image_choice' && plain.match(/^(\d{1,2})\s+([A-Da-d]\s+[A-Da-d](?:\s+[A-Da-d])?)$/));

      if (numberedMatch && Number(numberedMatch[1]) >= 1 && Number(numberedMatch[1]) <= 150) {
        const qNum = Number(numberedMatch[1]);
        let rest = cleanText(numberedMatch[2] || '');

        // Với True/False, bỏ chữ "True False" / "T F" ở cuối dòng (cột tích của bảng PDF)
        if (defaultQType === 'true_false') {
          rest = rest.replace(/\s+(?:[✓✔]\s*[✗✘×]|true\s+false|t\s+f|☐\s*☐|\[\s*\]\s*\[\s*\])$/i, '').trim();
        }

        const inlineOpts = parseInlineOptions(rest);
        const scrambled = taskType === 'unscramble_letters' || defaultQType === 'unscramble_letters'
          ? (detectScrambledLetters(rest) || rest)
          : detectScrambledLetters(rest);

        let qType = defaultQType;
        if (inlineOpts) {
          qType = inlineOpts.isPureLetterLabels || taskType === 'listen_and_tick' ? 'image_choice' : 'single_choice';
        } else if (scrambled && (taskType === 'unscramble_letters' || taskType === 'look_and_write')) {
          qType = 'unscramble_letters';
        }

        const promptText = inlineOpts
          ? (inlineOpts.prefix || (qType === 'image_choice' ? `Nghe và chọn hình đúng (Câu ${qNum})` : `Câu ${qNum}`))
          : (rest || (qType === 'image_choice' ? `Nghe và chọn hình đúng (Câu ${qNum})` : `Câu ${qNum}`));

        const opts = inlineOpts
          ? inlineOpts.options.map((o, oi) => ({
              id: `opt_${oi}`,
              label: o.label,
              text: o.text,
              mediaId: '',
            }))
          : qType === 'image_choice'
          ? [
              { id: 'opt_0', label: 'A', text: '', mediaId: '' },
              { id: 'opt_1', label: 'B', text: '', mediaId: '' },
              { id: 'opt_2', label: 'C', text: '', mediaId: '' },
            ]
          : [];

        const q = makeQuestion(qNum, {
          type: qType,
          prompt: promptText,
          options: opts,
          scrambledLetters: qType === 'unscramble_letters' ? scrambled : '',
          mediaIds: ln.mediaIds || [],
          pageNumber: ln.pageNumber,
          bbox: ln.bbox,
        });
        questions.push(q);
        lastQ = q;
        continue;
      }

      // Dòng phương án A / B / C / (D) nằm dưới câu hỏi hiện hành
      if (lastQ) {
        const nextInlineOpts = parseInlineOptions(plain);
        if (nextInlineOpts && !nextInlineOpts.prefix) {
          const optType = nextInlineOpts.isPureLetterLabels || taskType === 'listen_and_tick' ? 'image_choice' : 'single_choice';
          lastQ.type = optType;
          if(nextInlineOpts.isPureLetterLabels && ln.columns?.length===nextInlineOpts.options.length){
            // Match the row below the labels, even if its centre is nearer the next number.
            const next=lines.find(row=>row.pageNumber===ln.pageNumber && row.bbox?.y>ln.bbox.y);
            const row=taskMedia.filter(m=>m.pageNumber===ln.pageNumber && m.bbox &&
              m.bbox.y>=ln.bbox.y && m.bbox.y<(next?.bbox.y??1));
            for(const [i,col] of ln.columns.entries()){
              const center=(col.x+col.right)/2;
              const hits=row.filter(m=>center>=m.bbox.x-.015 && center<=m.bbox.x+m.bbox.w+.015);
              if(hits.length===1)nextInlineOpts.options[i].mediaId=hits[0].id;
            }
          }
          lastQ.options = nextInlineOpts.options.map((o, oi) => ({
            id: `opt_${oi}`,
            label: o.label,
            text: o.text,
            mediaId: o.mediaId || lastQ.options?.[oi]?.mediaId || '',
          }));
          lastQ.needsReview = false;
          continue;
        }
        const singleOpt = plain.match(/^([A-Da-d])[.)]\s+(.+)$/);
        if (singleOpt) {
          const optIdx = singleOpt[1].toUpperCase().charCodeAt(0) - 65;
          if (lastQ.type !== 'single_choice' && lastQ.type !== 'image_choice') {
            lastQ.type = 'single_choice';
            lastQ.options = [];
          }
          if (optIdx === 0 && lastQ.options.every((o) => !o.text)) {
            lastQ.options = [];
          }
          while (lastQ.options.length <= optIdx) {
            lastQ.options.push({
              id: `opt_${lastQ.options.length}`,
              label: String.fromCharCode(65 + lastQ.options.length),
              text: '',
              mediaId: '',
            });
          }
          lastQ.options[optIdx].text = cleanText(singleOpt[2]);
          if (ln.mediaIds?.[0]) lastQ.options[optIdx].mediaId = ln.mediaIds[0];
          lastQ.needsReview = false;
          continue;
        }
        // Dòng nối tiếp nội dung câu hỏi hiện hành (hoặc ảnh thuộc câu này)
        if (plain && !/^[A-D]\s+[A-D]$/i.test(plain)) {
          lastQ.prompt = `${lastQ.prompt}\n${plain}`.trim();
        }
        if (ln.mediaIds?.length) {
          lastQ.mediaIds = [...new Set([...(lastQ.mediaIds || []), ...ln.mediaIds])];
        }
      } else {
        // Dòng nằm trước câu 1 của Task -> đoạn văn đọc hiểu (Reading Passage) hoặc hướng dẫn bổ sung
        if (plain) passageLines.push(plain);
      }
    }
  }

  // Gắn các ảnh trích xuất từ PDF vào đúng câu hỏi gần nhất theo tọa độ (pageNumber, y)
  if (taskMedia.length > 0 && questions.length > 0) {
    const usedMedia = new Set(questions.flatMap(q=>[...q.mediaIds,...q.options.map(o=>o.mediaId)]));
    const remaining = taskMedia.filter((m) => !usedMedia.has(m.id));
    for (const m of remaining) {
      const mY = m.bbox ? m.bbox.y + m.bbox.h * 0.5 : 0.5;
      let bestQ = null;
      let bestDist = Infinity;
      for (const q of questions) {
        if ((q.pageNumber || 1) !== (m.pageNumber || 1)) continue;
        const qY = q.bbox ? q.bbox.y + q.bbox.h * 0.5 : 0.5;
        const dist = Math.abs(mY - qY);
        if (dist < bestDist) {
          bestDist = dist;
          bestQ = q;
        }
      }
      if (bestQ && bestDist <= 0.22) {
        if (bestQ.type === 'image_choice' && bestQ.options?.length >= 2) {
          const emptyOpt = bestQ.options.find((o) => !o.mediaId);
          if (emptyOpt) emptyOpt.mediaId = m.id;
          else bestQ.mediaIds = [...new Set([...(bestQ.mediaIds || []), m.id])];
        } else {
          bestQ.mediaIds = [...new Set([...(bestQ.mediaIds || []), m.id])];
        }
      }
    }
  }

  // Nếu Task là Listen & Tick / Listen & Choose (chọn hình) mà chỉ có hình ảnh không có số dòng text
  if (questions.length === 0 && (taskType === 'listen_and_tick' || taskType === 'listen_and_number' || taskType === 'writing_paragraph' || taskType === 'speaking')) {
    if (taskType === 'writing_paragraph' || taskType === 'speaking') {
      questions.push(
        makeQuestion(1, {
          type: taskType,
          prompt: passageLines.join('\n') || rawTask.instruction || rawTask.title,
          mediaIds: allTaskMediaIds.slice(0, 2),
          pageNumber: rawTask.startPage || 1,
        })
      );
    } else if (taskMedia.length > 0) {
      // Nhóm ảnh theo hàng y để suy ra số câu chọn hình
      const rows = [];
      for (const m of taskMedia) {
        const y = m.bbox?.y ?? 0;
        const row = rows.find((r) => Math.abs(r.y - y) <= 0.08);
        if (row) row.items.push(m);
        else rows.push({ y, items: [m] });
      }
      rows.forEach((r, idx) => {
        r.items.sort((a, b) => (a.bbox?.x ?? 0) - (b.bbox?.x ?? 0));
        questions.push(
          makeQuestion(idx + 1, {
            type: taskType === 'listen_and_number' ? 'listen_and_number' : 'image_choice',
            prompt: `Câu ${idx + 1} (${PRIMARY_TASK_TYPES[taskType]?.shortLabel || taskType})`,
            options:
              taskType === 'listen_and_tick'
                ? r.items.slice(0, 4).map((m, oi) => ({
                    id: `opt_${oi}`,
                    label: String.fromCharCode(65 + oi),
                    text: '',
                    mediaId: m.id,
                  }))
                : [],
            mediaIds: r.items.map((m) => m.id),
            pageNumber: r.items[0]?.pageNumber || rawTask.startPage || 1,
            bbox: r.items[0]?.bbox || null,
          })
        );
      });
    }
  }

  // Nếu vẫn chưa tách được câu con nào trong Task -> tạo 1 mục Needs Review (TUYỆT ĐỐI không âm thầm biến cả đề thành 1 câu tự luận)
  if (questions.length === 0 && passageLines.length > 0) {
    const q = makeQuestion(1, {
      type: 'needs_review',
      prompt: passageLines.join('\n'),
      mediaIds: allTaskMediaIds.slice(0, 3),
      pageNumber: rawTask.startPage || 1,
    });
    q.needsReview = true;
    q.reviewReason = 'Không phát hiện số thứ tự câu con trong Task này — vui lòng tách câu hoặc chọn loại phù hợp.';
    questions.push(q);
  }

  // Tinh chỉnh lại taskType nếu toàn bộ câu con đều là single_choice (trắc nghiệm văn bản) hoặc image_choice
  if (questions.length > 0) {
    const allTextMcq = questions.every((q) => q.type === 'single_choice' && q.options.some((o) => o.text));
    const anyImageChoice = questions.some((q) => q.type === 'image_choice');
    if (taskType === 'listen_and_choose' && anyImageChoice) {
      // giữ listen_and_choose nhưng các câu con đã là image_choice
    } else if (taskType === 'listen_and_tick' && allTextMcq) {
      taskType = 'listen_and_choose';
    }
  }

  return {
    id: taskId,
    title: rawTask.title || `Task ${taskIdx + 1}`,
    instruction: rawTask.instruction || rawTask.title || '',
    taskType,
    isListening,
    missingAudio: isListening,
    audioUrl: '',
    audioName: '',
    passage: taskType === 'writing_paragraph' || taskType === 'speaking' ? '' : passageLines.join('\n').trim(),
    example: exampleObj,
    mediaIds: allTaskMediaIds,
    pageNumber: rawTask.startPage || 1,
    questions,
  };
}

// Phân tích cấu trúc tài liệu xác định (chạy ngay không cần AI, giữ 100% ảnh gốc & tọa độ)
export function analyzeExtractedDocument(extractedDoc, options = {}) {
  const defaultPoints = Number.isFinite(Number(options.defaultPoints)) && Number(options.defaultPoints) > 0
    ? Number(Number(options.defaultPoints).toFixed(2))
    : 0.25;

  const { examLines, audioScriptRaw, answerKeyRaw } = separateTeacherSections(extractedDoc?.lines || []);

  // 1. Dò tiêu đề đề thi ở đầu trang 1
  let detectedTitle = '';
  const headerBlocks = [];
  const bodyLines = [];
  for (let i = 0; i < examLines.length; i++) {
    const ln = examLines[i];
    const plain = cleanText(ln.plainText || ln.text);
    if(ln.bbox?.y>.93 && examLines.some(other=>other.pageNumber!==ln.pageNumber &&
      other.bbox?.y>.93 && cleanText(other.plainText||other.text)===plain))continue;
    // Keep front matter separate, without swallowing unknown or numbered questions.
    if (!bodyLines.length && plain && !TASK_HEADER_EXPLICIT_RE.test(plain) &&
        !SECTION_HEADER_RE.test(plain) && !/^\d+\s*[.):]/.test(plain) &&
        (EXAM_TITLE_RE.test(plain) || IGNORE_HEADER_FOOTER_RE.test(plain) ||
         /^(?:điểm|nhận xét|thời gian làm bài|marks?|scores?|teacher[’']?s? comments?)(?:\s|:|$)/i.test(plain))) {
      if (EXAM_TITLE_RE.test(plain)) detectedTitle = plain.slice(0, 140);
      headerBlocks.push({ ...ln, id: ln.id || makeStableId('header', i), prompt: plain });
      continue;
    }
    bodyLines.push(ln);
  }
  if (!detectedTitle && extractedDoc?.fileName) {
    detectedTitle = String(extractedDoc.fileName).replace(/\.[^.]+$/, '');
  }

  // 2. Phân tách thành Sections -> Tasks dựa trên dòng tiêu đề Section & Task
  const rawSections = [];
  let currentSection = null;
  let currentTask = null;

  const ensureSection = (title, pageNumber) => {
    const sec = {
      title: cleanText(title) || 'GENERAL',
      skill: detectSectionSkill(title),
      startPage: pageNumber || 1,
      tasks: [],
    };
    rawSections.push(sec);
    currentSection = sec;
    currentTask = null;
    return sec;
  };

  const isSectionLine = (ln) => {
    const plain = cleanText(ln.plainText || ln.text);
    if (!plain || plain.length > 90) return false;
    // Không nhầm câu hỏi có chữ "listening" hoặc "reading" thành Section header
    if (/^\d+\s*[.):]/.test(plain)) return false;
    if (/^(?:task|question|exercise|bài)\s*\d/i.test(plain)) return false;
    if (TASK_VERB_RE.test(plain)) return false;
    return SECTION_HEADER_RE.test(plain);
  };

  const matchTaskHeader = (ln) => {
    const plain = cleanText(ln.plainText || ln.text);
    if (!plain) return null;
    const explicit = plain.match(TASK_HEADER_EXPLICIT_RE);
    if (explicit) {
      const keyword = plain.split(/\s+/)[0].toLowerCase();
      const rest = cleanText(explicit[2] || '');
      // "Task 1." / "Exercise 1." / "Bài 1." luôn là Task cha; "Question 1." chỉ là Task cha nếu có động từ hướng dẫn
      if (keyword !== 'question' || TASK_VERB_RE.test(rest) || !rest) {
        return {
          title: `${plain.split(/[.:\-–)]/)[0].trim()}`,
          instruction: rest || plain,
        };
      }
    }
    // Tiêu đề kiểu "I. Listen and match." hoặc "A. Read and tick True or False."
    const romanOrAlpha = plain.match(/^([IVX]+|[A-G])\s*[.:\-–)]\s*(.+)$/);
    if (romanOrAlpha && TASK_VERB_RE.test(romanOrAlpha[2])) {
      return {
        title: `Task ${romanOrAlpha[1]}`,
        instruction: cleanText(romanOrAlpha[2]),
      };
    }
    return null;
  };

  for (let i = 0; i < bodyLines.length; i++) {
    const ln = bodyLines[i];
    const plain = cleanText(ln.plainText || ln.text);
    if (!plain && !(ln.mediaIds?.length)) continue;
    if (plain && IGNORE_HEADER_FOOTER_RE.test(plain)) continue;

    if(currentTask && !currentTask.lines.length && /^(?:nghe|nhìn tranh|đọc|sắp xếp|viết)[,\s]+.{8,}/i.test(plain)
      && !/^(?:nghe|đọc|viết)\s*[-–(]/i.test(plain)){
      currentTask.instruction=[currentTask.instruction,plain].filter(Boolean).join('\n');
      continue;
    }
    if (ln.studioSection || isSectionLine(ln)) {
      ensureSection(plain, ln.pageNumber);
      continue;
    }

    const tMatch = matchTaskHeader(ln);
    if (tMatch) {
      if (!currentSection) {
        const inferredSkill = /\blisten\b|nghe/i.test(tMatch.instruction) ? 'LISTENING' : 'READING AND WRITING';
        ensureSection(inferredSkill, ln.pageNumber);
      }
      // Nếu dòng ngay sau Task chỉ là phần hướng dẫn tiếp nối (không bắt đầu bằng số 0./1./Example)
      let instruction = tMatch.instruction;
      const taskObj = {
        title: tMatch.title,
        instruction,
        sectionSkill: currentSection.skill,
        startPage: ln.pageNumber || 1,
        startY: ln.bbox?.y ?? 0,
        endPage: ln.pageNumber || 1,
        endY: 1,
        lines: [],
      };
      currentSection.tasks.push(taskObj);
      currentTask = taskObj;
      continue;
    }

    if (!currentSection) {
      ensureSection('EXAM CONTENT', ln.pageNumber);
    }
    if (!currentTask) {
      const fallbackTask = {
        title: 'Task 1',
        instruction: '',
        sectionSkill: currentSection.skill,
        startPage: ln.pageNumber || 1,
        startY: ln.bbox?.y ?? 0,
        endPage: ln.pageNumber || 1,
        endY: 1,
        lines: [],
      };
      currentSection.tasks.push(fallbackTask);
      currentTask = fallbackTask;
    }

    // Nếu Task vừa mở chưa có instruction và dòng đầu chứa động từ hướng dẫn
    if (!currentTask.instruction && currentTask.lines.length === 0 && TASK_VERB_RE.test(plain) && !/^\d+\s*[.):]/.test(plain)) {
      currentTask.instruction = plain;
      continue;
    }

    currentTask.lines.push(ln);
    currentTask.endPage = ln.pageNumber || currentTask.endPage;
    currentTask.endY = ln.bbox ? ln.bbox.y + ln.bbox.h : currentTask.endY;
  }

  // Tính khoảng (endPage, endY) giữa các Task liên tiếp để gắn đúng ảnh trên từng trang PDF
  const flatRawTasks = rawSections.flatMap((s) => s.tasks);
  for (let i = 0; i < flatRawTasks.length; i++) {
    const cur = flatRawTasks[i];
    const next = flatRawTasks[i + 1];
    if (next) {
      if (next.startPage === cur.startPage) {
        cur.endPage = cur.startPage;
        cur.endY = Math.max(cur.endY, next.startY - 0.005);
      } else {
        cur.endPage = next.startPage;
        cur.endY = Math.max(0.02, next.startY - 0.005);
      }
    } else {
      cur.endPage = extractedDoc?.pageCount || cur.endPage || 1;
      cur.endY = 0.98;
    }
  }

  // 3. Xây dựng cấu trúc Exam -> Sections -> Tasks -> Questions
  const mediaList = extractedDoc?.mediaList || [];
  const sections = rawSections
    .filter((s) => s.tasks.length > 0)
    .map((sec, sIdx) => {
      const builtTasks = sec.tasks.map((rt, tIdx) => {
        const taskMedia = findMediaInRange(mediaList, rt.startPage, rt.startY, rt.endPage, rt.endY);
        const rubric=rt.instruction.match(/(\d+)\s*(?:câu|questions?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*(?:điểm|points?)/i);
        const task=buildQuestionsForTask(rt, sIdx, tIdx, taskMedia, defaultPoints);
        const items=task.questions.filter(q=>!q.isExample);
        if(rubric && items.length===Number(rubric[1]))items.forEach(q=>q.points=Number(rubric[2].replace(',','.')));
        return task;
      });
      return {
        id: makeStableId('sec', sIdx + 1),
        title: sec.title,
        skill: sec.skill,
        pageNumber: sec.startPage,
        tasks: builtTasks,
      };
    });

  // 4. CHỈ ghép đáp án nếu tài liệu thực sự có Answer Key (KHÔNG tự suy đoán)
  const answerQueue = parseAnswerKeyEntries(answerKeyRaw);
  const hasRealAnswerKey = answerQueue.length > 0;
  if (hasRealAnswerKey) {
    for (const sec of sections) {
      for (const task of sec.tasks) {
        for (const q of task.questions) {
          if (q.isExample) continue;
          const qNum = Number(q.questionRef);
          if (!Number.isFinite(qNum)) continue;
          const hitIdx = answerQueue.findIndex((e) => e.num === qNum);
          if (hitIdx === -1) continue;
          const [{ value: ans }] = answerQueue.splice(hitIdx, 1);
          if (!ans) continue;
          if (q.type === 'single_choice' || q.type === 'image_choice') {
            const letter = ans.match(/^([A-D])$/i)?.[1]?.toUpperCase();
            if (letter) {
              const optIdx = letter.charCodeAt(0) - 65;
              if (optIdx >= 0 && optIdx < (q.options || []).length) {
                q.answer = String(optIdx);
                q.answerStatus = 'matched';
              }
            }
          } else if (q.type === 'true_false') {
            const tf = ans.trim().toUpperCase();
            if (tf === 'T' || tf === 'F') {
              q.answer = tf;
              q.answerStatus = 'matched';
            }
          } else {
            const parts = ans.split(/\s*\|\s*/).map(cleanText).filter(Boolean);
            q.answer = parts[0] || ans;
            q.acceptedAnswers = parts.slice(1);
            q.answerStatus = 'matched';
          }
        }
      }
    }
  }

  return {
    schemaVersion: 'import_v2',
    sourceType: extractedDoc?.sourceType || 'pdf',
    fileName: extractedDoc?.fileName || '',
    headerBlocks,
    title: detectedTitle || 'Đề kiểm tra Tiếng Anh Tiểu học',
    pageCount: extractedDoc?.pageCount || 1,
    pages: extractedDoc?.pages || [],
    mediaMap: extractedDoc?.mediaMap || {},
    sections,
    audioScriptRaw,
    answerKeyRaw,
    hasAnswerKey: hasRealAnswerKey,
    analyzedBy: 'structural_v2',
  };
}

// Phân tích tăng cường đa phương thức bằng Gemini Vision:
// Gửi ĐỒNG THỜI ảnh từng trang tài liệu + văn bản có tọa độ + danh sách mediaId,
// tuyệt đối KHÔNG chỉ gửi primaryRawText phẳng và KHÔNG cho phép AI tự bịa đáp án.
export async function enhanceAnalysisWithGemini(extractedDoc, baseDoc, geminiConfig = {}) {
  const apiKeys = Array.isArray(geminiConfig.apiKeys) ? geminiConfig.apiKeys.filter(Boolean) : [];
  if (apiKeys.length === 0) {
    throw new Error('Chưa có Gemini API Key. Thầy/cô vẫn có thể dùng kết quả phân tích cấu trúc tự động ngay bên dưới.');
  }
  const modelPool = geminiConfig.models?.length
    ? geminiConfig.models
    : ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3-flash-preview'];

  const parts = [];

  // 1. Gửi ảnh gốc từng trang PDF để AI nhìn thấy tranh chọn hình, cặp nối, bảng biểu
  const pagesWithImages = (extractedDoc?.pages || []).filter((p) => p.aiPreviewDataUrl).slice(0, 8);
  for (const pg of pagesWithImages) {
    const b64 = String(pg.aiPreviewDataUrl).split(',')[1];
    if (b64) {
      parts.push({ text: `--- HÌNH ẢNH TRANG ${pg.pageNumber} ---` });
      parts.push({ inlineData: { mimeType: 'image/jpeg', data: b64 } });
    }
  }

  // 2. Gửi văn bản kèm tọa độ (x, y) & danh sách mediaId trích xuất được
  const coordSummary = (extractedDoc?.lines || [])
    .slice(0, 350)
    .map((l) => `[P${l.pageNumber} y=${l.bbox?.y ?? 0} x=${l.bbox?.x ?? 0}] ${l.text}`)
    .join('\n');
  const mediaSummary = (extractedDoc?.mediaList || [])
    .map((m) => `${m.id}: P${m.pageNumber} bbox=${JSON.stringify(m.bbox || null)}`)
    .join('\n');

  const instruction = `Bạn là bộ phân tích cấu trúc đề kiểm tra Tiếng Anh Tiểu học (Lớp 2–5).
Dựa trên CẢ hình ảnh từng trang PDF VÀ văn bản có tọa độ dưới đây, hãy trích xuất cấu trúc JSON chính xác theo lược đồ:
{
  "title": string,
  "sections": [
    {
      "title": "LISTENING" | "READING AND WRITING" | string,
      "skill": "listening" | "reading_writing" | "speaking",
      "tasks": [
        {
          "title": "Task 1",
          "instruction": string,
          "taskType": "listen_and_match"|"listen_and_choose"|"listen_and_tick"|"listen_and_circle"|"listen_and_number"|"listen_and_complete"|"listen_and_answer"|"read_and_match"|"read_and_tick"|"true_false"|"look_and_write"|"unscramble_letters"|"reading_passage"|"writing_paragraph"|"speaking"|"needs_review",
          "isListening": boolean,
          "passage": string,
          "example": { "text": string } | null,
          "pageNumber": number,
          "questions": [
            {
              "questionRef": string,
              "type": "matching_pair"|"image_choice"|"true_false"|"single_choice"|"listen_and_number"|"fill_in_blanks"|"look_and_write"|"unscramble_letters"|"short_answer"|"writing_paragraph"|"speaking"|"needs_review",
              "prompt": string,
              "options": [{ "label": "A", "text": string, "mediaId": string }],
              "pair": { "leftText": string, "rightOptions": [{ "label": "A", "text": string }] } | null,
              "scrambledLetters": string,
              "mediaIds": [string],
              "pageNumber": number,
              "answer": string
            }
          ]
        }
      ]
    }
  ],
  "audioScriptRaw": string,
  "answerKeyRaw": string
}

QUY TẮC BẮT BUỘC:
1. Phân biệt rõ Task cha và các câu hỏi/cặp nối con (VD: Listen and match có 4 cặp -> trả 4 questions type "matching_pair"; Listen and tick có 4 câu tranh -> 4 questions type "image_choice"). KHÔNG gom cả đề hoặc cả Task thành 1 câu tự luận.
2. KHÔNG viết lại đề, KHÔNG bịa thêm câu hỏi, KHÔNG thay ảnh bằng emoji.
3. KHÔNG tự suy đoán đáp án: nếu đề KHÔNG có phần Answer Key / Đáp án, BẮT BUỘC để "answer": "" và "answerKeyRaw": "".
4. Tách dòng Example (0 điểm) vào trường "example" của Task, không trộn vào mảng questions.
5. Gắn mediaIds từ danh sách media trích xuất bên dưới nếu khớp vị trí trang/tọa độ.

VĂN BẢN CÓ TỌA ĐỘ:
${coordSummary}

DANH SÁCH MEDIA ĐÃ TRÍCH XUẤT:
${mediaSummary || '(Không có)'}`;

  parts.push({ text: instruction });

  let rawJsonText = '';
  let lastError = null;
  outer: for (const model of modelPool) {
    for (const key of apiKeys) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            body: JSON.stringify({
              contents: [{ parts }],
              generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
            }),
          }
        );
        if (!res.ok) {
          lastError = new Error(`Gemini HTTP ${res.status}`);
          continue;
        }
        const data = await res.json();
        rawJsonText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        if (rawJsonText) break outer;
      } catch (e) {
        lastError = e;
      }
    }
  }

  if (!rawJsonText) {
    throw lastError || new Error('Gemini không trả về dữ liệu phân tích.');
  }

  const parsed = JSON.parse(rawJsonText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim());
  const defaultPts = Number(geminiConfig.defaultPoints) || 0.25;
  const mediaMap = baseDoc?.mediaMap || extractedDoc?.mediaMap || {};
  const aiHasKey = Boolean(String(parsed.answerKeyRaw || baseDoc?.answerKeyRaw || '').trim());

  const normalizedSections = (parsed.sections || []).map((sec, sIdx) => ({
    id: makeStableId('sec', sIdx + 1),
    title: cleanText(sec.title) || `Section ${sIdx + 1}`,
    skill: sec.skill || detectSectionSkill(sec.title),
    pageNumber: Number(sec.tasks?.[0]?.pageNumber) || 1,
    tasks: (sec.tasks || []).map((t, tIdx) => {
      const taskId = makeStableId('tsk', sIdx + 1, tIdx + 1);
      const isListening = Boolean(t.isListening || sec.skill === 'listening');
      return {
        id: taskId,
        title: cleanText(t.title) || `Task ${tIdx + 1}`,
        instruction: cleanText(t.instruction || t.title),
        taskType: PRIMARY_TASK_TYPES[t.taskType] ? t.taskType : 'needs_review',
        isListening,
        missingAudio: isListening,
        audioUrl: '',
        audioName: '',
        passage: cleanText(t.passage || ''),
        example: t.example?.text
          ? { id: makeStableId('ex', sIdx + 1, tIdx + 1), text: cleanText(t.example.text), points: 0, mediaIds: [] }
          : null,
        mediaIds: [],
        pageNumber: Number(t.pageNumber) || 1,
        questions: (t.questions || []).map((q, qIdx) => {
          const validMedia = (q.mediaIds || []).filter((id) => Boolean(mediaMap[id]));
          const safeAnswer = aiHasKey ? cleanText(q.answer || '') : '';
          const qType = q.type || 'needs_review';
          return {
            id: makeStableId('q', sIdx + 1, tIdx + 1, qIdx + 1),
            taskId,
            questionRef: String(q.questionRef || qIdx + 1),
            type: qType,
            isExample: false,
            prompt: cleanText(q.prompt || ''),
            options: (q.options || []).map((o, oi) => ({
              id: `opt_${oi}`,
              label: o.label || String.fromCharCode(65 + oi),
              text: cleanText(o.text || ''),
              mediaId: o.mediaId && mediaMap[o.mediaId] ? o.mediaId : '',
            })),
            pair: q.pair || null,
            scrambledLetters: cleanText(q.scrambledLetters || ''),
            mediaIds: validMedia,
            pageNumber: Number(q.pageNumber || t.pageNumber) || 1,
            bbox: null,
            points: defaultPts,
            answer: safeAnswer,
            acceptedAnswers: [],
            answerStatus: safeAnswer ? 'matched' : 'missing',
            needsReview: qType === 'needs_review',
            reviewReason: qType === 'needs_review' ? 'Cần giáo viên xác nhận dạng câu' : '',
          };
        }),
      };
    }),
  }));

  // Chống gom nhầm: nếu AI trả về ít hơn 2 câu trong khi bản phân tích cấu trúc tìm được nhiều hơn -> giữ bản cấu trúc
  const aiTotalQs = normalizedSections.reduce((sum, s) => sum + s.tasks.reduce((ts, t) => ts + t.questions.length, 0), 0);
  const baseTotalQs = (baseDoc?.sections || []).reduce((sum, s) => sum + s.tasks.reduce((ts, t) => ts + t.questions.length, 0), 0);
  if (aiTotalQs < 2 && baseTotalQs >= 2) {
    return { ...baseDoc, analyzedBy: 'structural_v2_preserved' };
  }

  return {
    ...baseDoc,
    title: cleanText(parsed.title) || baseDoc.title,
    sections: normalizedSections,
    audioScriptRaw: cleanText(parsed.audioScriptRaw || baseDoc.audioScriptRaw || ''),
    answerKeyRaw: cleanText(parsed.answerKeyRaw || baseDoc.answerKeyRaw || ''),
    hasAnswerKey: aiHasKey,
    analyzedBy: 'gemini_multimodal_v2',
  };
}
