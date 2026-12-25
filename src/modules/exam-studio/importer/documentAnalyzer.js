// Document Analysis Engine V2:
// 1. Phân tích cấu trúc hình học (tọa độ x, y, số trang, bảng, ảnh) -> Exam -> Sections -> Tasks -> Questions -> Options -> MediaRefs -> AnswerKey.
// 2. Hỗ trợ phân tích tăng cường đa phương thức bằng Gemini Vision (gửi cả ảnh từng trang PDF + văn bản có tọa độ, KHÔNG chỉ gửi chuỗi phẳng).
// 3. Quy tắc an toàn bắt buộc:
//    - Không tự suy đoán đáp án khi đề không có Answer Key (gắn answerStatus = 'missing').
//    - Không gom cả đề thành 1 câu tự luận.
//    - Phân biệt rõ Task cha (đề dẫn) và các câu hỏi/cặp nối con.
//    - Đánh dấu Missing Audio cho bài nghe chưa có file âm thanh và Needs Review cho câu chưa rõ loại.

import { PRIMARY_TASK_TYPES, makeStableId } from './primaryTaskTypes.js';
import { detectSlashBuilderKind, SENTENCE, WORD } from './builder.js';

const SECTION_HEADER_RE =
  /^\s*(?:(?:PART|SECTION|PHẦN)\s*(?:[IVX]+|\d+|[A-D])\s*[.:\-–]?\s*)?(?:(LISTENING|READING\s*(?:AND|&)\s*WRITING|READING|WRITING|SPEAKING|PHONICS|LANGUAGE\s*FOCUS|VOCABULARY\s*(?:AND|&)\s*GRAMMAR|NGHE|ĐỌC\s*(?:VÀ|&)\s*VIẾT|ĐỌC\s*HIỂU|VIẾT|NÓI))\b/i;

const SECTION_PREFIX_ONLY_RE =
  /^\s*(?:PART|SECTION|PHẦN)\s*(?:[IVX]+|[A-D])(?:\s*[.:\-–]\s*.*)?$/i;

const TASK_HEADER_EXPLICIT_RE =
  /^\s*(?:Task|Exercise|Part|Section|Bài|Question|Câu)\s*(\d+|[IVX]+)\s*[.:\-–)]?\s*(.*)$/i;

const TASK_VERB_RE =
  /\b(listen\s+and|read\s+and|look\s+and|unscramble|reorder\s+the\s+(?:letters|words)|put\s+the\s+(?:letters|words)|rearrange\s+the\s+(?:letters|words)|arrange\s+the\s+(?:letters|words)|order\s+the\s+(?:letters|words)|make\s+(?:a\s+)?sentences?|circle\s+the|tick\s+(?:true|the|a|or)|match\s+the|complete\s+the|fill\s+in\s+(?:the\s+)?blanks?|write\s+(?:a\s+paragraph|about|true|t\s+or\s+f|the\s+missing|one\s+word|suitable)|choose\s+the|answer\s+the|ask\s+and\s+answer|point\s+and\s+say|look\s+at\s+the\s+pictures?|nghe\s+(?:và|từ)|đọc\s+và|nhìn\s+tranh|sắp\s+xếp\s*(?:các\s+)?(?:chữ|từ)|khoanh\s*tròn|nối\s+(?:cột|tranh|câu)|điền\s+(?:từ|vào))\b/i;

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

function parseDecimal(raw) {
  const n = Number(String(raw || '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? Number(n.toFixed(2)) : null;
}

// Nhận diện thông số điểm từ tiêu đề Section / hướng dẫn Task (hỗ trợ cả dấu phẩy và dấu chấm)
export function parseScoreSpec(text) {
  const src = String(text || '').replace(/\u00a0/g, ' ');
  let declaredCount = null;
  let perItemPoints = null;
  let declaredTotal = null;

  // 1. Dạng tường minh: "5 câu x 0,5 điểm = 2,5 điểm" hoặc "3 câu x 0,5 điểm"
  const mulMatch = src.match(
    /(\d{1,3})\s*(?:câu|cặp|ý|questions?|items?|pairs?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*(?:điểm|đ|pts?|points?)(?:\s*=\s*(\d+(?:[.,]\d+)?)\s*(?:điểm|đ|pts?|points?)?)?/i
  );
  if (mulMatch) {
    declaredCount = Number(mulMatch[1]);
    perItemPoints = parseDecimal(mulMatch[2]);
    const explicitEq = mulMatch[3] ? parseDecimal(mulMatch[3]) : null;
    if (explicitEq != null) declaredTotal = explicitEq;
    else if (declaredCount > 0 && perItemPoints != null) {
      declaredTotal = Number((declaredCount * perItemPoints).toFixed(2));
    }
  }

  // 2. Dạng đơn giá mỗi câu: "0,5 điểm/câu", "0.5 điểm mỗi câu", "0.5 pt each"
  if (perItemPoints == null) {
    const eachMatch =
      src.match(/(\d+(?:[.,]\d+)?)\s*(?:điểm|đ|pts?|points?)\s*(?:\/|mỗi|per)\s*(?:câu|cặp|ý|question|item|pair)/i) ||
      src.match(/(\d+(?:[.,]\d+)?)\s*(?:điểm|đ|pts?|points?)\s*each\b/i);
    if (eachMatch) perItemPoints = parseDecimal(eachMatch[1]);
  }

  // 3. Tổng điểm khai báo trong ngoặc hoặc sau dấu gạch ngang: "(1,5 điểm)", "(2.5 points)"
  const strippedMul = mulMatch ? src.replace(mulMatch[0], ' ') : src;
  const totalMatch =
    strippedMul.match(/\(\s*(\d+(?:[.,]\d+)?)\s*(?:điểm|đ|pts?|points?)\s*\)/i) ||
    strippedMul.match(/(?:[-–:]|tổng)\s*(\d+(?:[.,]\d+)?)\s*(?:điểm|đ|pts?|points?)\b/i);
  if (totalMatch) {
    const tVal = parseDecimal(totalMatch[1]);
    if (tVal != null && tVal > 0) declaredTotal = tVal;
  }

  return { declaredCount, perItemPoints, declaredTotal };
}

export function classifyPrimaryTaskType(titleAndInstruction, sectionSkill = 'general', hasTaskMedia = false) {
  const txt = cleanText(titleAndInstruction).toLowerCase();
  const isListening = sectionSkill === 'listening' || /\blisten\b|nghe\b/i.test(txt);

  if (/\bspeaking\b|\bask\s+and\s+answer\b|\bpoint\s+and\s+say\b|\blook\s+and\s+say\b|\binterview\b/i.test(txt)) {
    return { taskType: 'speaking', questionType: 'speaking', isListening: false };
  }
  // Phân biệt rõ Sentence Builder (sắp xếp TỪ thành câu) trước Word Builder (sắp xếp CHỮ CÁI thành từ)
  if (
    /\b(?:put|rearrange|reorder|arrange|order)\s+(?:the\s+)?words?\b|\bunscramble\s+(?:the\s+)?(?:words?|sentences?)\b|\bmake\s+(?:a\s+)?sentences?\b|sắp\s*xếp\s*(?:các\s+)?từ/i.test(txt)
  ) {
    return { taskType: 'sentence_builder', questionType: 'sentence_builder', isListening: false };
  }
  if (
    /\bunscramble\s+(?:the\s+)?letters?\b|\breorder\s+(?:the\s+)?letters?\b|\bput\s+(?:the\s+)?letters?\s+in\s+order\b|\barrange\s+(?:the\s+)?letters?\b|\border\s+(?:the\s+)?letters?\b|\bunscramble\b|sắp\s*xếp\s*chữ/i.test(txt)
  ) {
    return { taskType: 'unscramble_letters', questionType: 'unscramble_letters', isListening: false };
  }
  if (/\bwrite\s+a\s+paragraph\b|\bwrite\s+about\b|\bwrite\s+\d+\s*[-–]\s*\d+\s*sentences\b|viết\s+đoạn/i.test(txt)) {
    return { taskType: 'writing_paragraph', questionType: 'writing_paragraph', isListening: false };
  }
  if (isListening && /\bmatch\b|\bdraw\s+lines?\b|nối/i.test(txt)) {
    return { taskType: 'listen_and_match', questionType: 'matching_pair', isListening: true };
  }
  if (isListening && /\bnumber\b|đánh\s*số/i.test(txt)) {
    return { taskType: 'listen_and_match', questionType: 'matching_pair', isListening: true };
  }
  if (isListening && /\btick\b[^.\n]{0,40}\bcross\b/i.test(txt)) {
    return { taskType:'listen_tick_cross', questionType:'listen_tick_cross', isListening:true };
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
  if (/\bmatch\b|\bdraw\s+lines?\b|nối/i.test(txt)) {
    return { taskType: 'read_and_match', questionType: 'matching_pair', isListening: false };
  }
  if (/\bread\s+and\s+tick\b/i.test(txt)) {
    return { taskType: 'read_and_tick', questionType: 'true_false', isListening: false };
  }
  if (/\blook\s+(?:at\s+the\s+pictures?\s+)?and\s+(?:choose|circle|tick)\b|nhìn\s+tranh\s+và\s+(?:chọn|khoanh)/i.test(txt)) {
    const picHint = /\bpicture|image|tranh|hình\b/i.test(txt) || hasTaskMedia;
    return { taskType: 'listen_and_choose', questionType: picHint ? 'image_choice' : 'single_choice', isListening: false };
  }
  if (/\blook\s+(?:at\s+the\s+pictures?\s+)?and\s+write\b|nhìn\s+tranh\s+và\s+viết/i.test(txt)) {
    return { taskType: 'look_and_write', questionType: 'look_and_write', isListening: false };
  }
  if (/\bfill\s+in\s+(?:the\s+)?blanks?\b|\bcomplete\s+the\s+(?:sentences?|words?)\b|điền\s+(?:vào\s+chỗ\s+trống|từ)/i.test(txt)) {
    return { taskType: 'listen_and_complete', questionType: 'fill_in_blanks', isListening: false };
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

// Tìm các media có tọa độ (chủ yếu PDF) thuộc vùng (pageNumber, yMin..yMax) của 1 Task
// Ảnh DOCX (bbox === null) được gắn trực tiếp qua line.mediaIds & rowCells để không bị dồn nhầm Task
function findMediaInRange(mediaList, startPage, startY, endPage, endY) {
  return (mediaList || []).filter((m) => {
    if (!m.bbox) return false;
    const p = m.pageNumber || 1;
    if (p < startPage || p > endPage) return false;
    const midY = m.bbox.y + m.bbox.h * 0.5;
    if (p === startPage && startPage === endPage) {
      return midY >= startY - 0.025 && midY <= endY + 0.025;
    }
    if (p === startPage) return midY >= startY - 0.025;
    if (p === endPage) return midY <= endY + 0.025;
    return true;
  });
}

// Trích xuất phương án A/B/C/D kèm ảnh từ các ô của 1 hàng bảng DOCX (rowCells)
function extractOptionsFromRowCells(rowCells, qType, startCellIdx = 0) {
  if (!Array.isArray(rowCells) || rowCells.length < 2) return null;
  const cells = rowCells.slice(startCellIdx).filter((c) => c && (cleanText(c.text) || (c.mediaIds || []).length > 0));
  if (cells.length < 2 || cells.length > 5) return null;

  // 1. Các ô có nhãn chữ A/B/C/D rõ ràng (VD: "A." + ảnh, "B" + ảnh, "C. book")
  const labeled = cells.map((c) => {
    const txt = cleanText(c.text);
    const m = txt.match(/^([A-Da-d])(?:[.)\s]+(.*))?$/);
    if (!m) return null;
    return {
      label: m[1].toUpperCase(),
      text: cleanText(m[2] || ''),
      mediaId: c.mediaIds?.[0] || '',
    };
  });
  if (labeled.every(Boolean)) {
    const expected = ['A', 'B', 'C', 'D'].slice(0, labeled.length);
    if (labeled.every((o, i) => o.label === expected[i])) {
      return {
        isPureLetterLabels: labeled.every((o) => !o.text),
        hasMedia: labeled.some((o) => Boolean(o.mediaId)),
        options: labeled,
      };
    }
  }

  // 2. Các ô chỉ chứa ảnh (VD: hàng tranh trên cùng trước hàng A B C) trong dạng chọn hình
  if (qType === 'image_choice' && cells.every((c) => (c.mediaIds || []).length >= 1 && !cleanText(c.text))) {
    return {
      isPureLetterLabels: true,
      hasMedia: true,
      options: cells.slice(0, 4).map((c, idx) => ({
        label: String.fromCharCode(65 + idx),
        text: '',
        mediaId: c.mediaIds[0],
      })),
    };
  }
  return null;
}

// A Word picture grid has one picture per cell and labels in the row below.
function listeningPictureRows(lines, taskType, instruction) {
  const number = taskType === 'listen_and_match' && /\bnumber\b|đánh\s*số/i.test(instruction);
  if (!number && taskType !== 'listen_tick_cross') return null;
  for (let i = 0; i + 1 < lines.length; i++) {
    const imageRow = lines[i];
    const labelRow = lines[i + 1];
    const images = imageRow.rowCells;
    const labels = labelRow.rowCells;
    if (!imageRow.tableId || imageRow.tableId !== labelRow.tableId || !images || !labels ||
        images.length < 2 || labels.length !== images.length ||
        images.some(cell => cell.mediaIds?.length !== 1 || cell.text?.trim()) ||
        labels.some(cell => cell.mediaIds?.length)) continue;
    const tokens = labels.map(cell => cell.text.trim());
    if (!/^0(?:[.)]|\s|$)/.test(tokens[0])) continue;
    const validLabels = tokens.slice(1).every((token, index) => number
      ? new RegExp('^' + String.fromCharCode(65 + index) + '(?:[.\\)\\[\\s]|$)', 'i').test(token)
      : new RegExp('^' + (index + 1) + '(?:[.\\)\\[\\s]|$)').test(token));
    if (!validLabels) continue;
    const mark = /[✓✔√]/.test(tokens[0]) ? '0' : /[✗✘×Xx]/.test(tokens[0]) ? '1' : '';
    if (!number && !mark) continue;
    return {number, images: images.map(cell => cell.mediaIds[0]), mark, pageNumber: imageRow.pageNumber};
  }
  return null;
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

  const pictureGrid = listeningPictureRows(lines, taskType, rawTask.instruction);
  if (pictureGrid) {
    const [exampleImage, ...images] = pictureGrid.images;
    if (pictureGrid.number) {
      exampleObj = {id: taskId + '-example', text: '0', points: 0, mediaIds: [exampleImage], matchNumber: true};
      const rightOptions = images.map((_, i) => ({label: String(i + 1)}));
      for (const [i, image] of images.entries()) {
        questions.push(makeQuestion(String.fromCharCode(65 + i), {
          type: 'matching_pair',
          mediaIds: [image],
          pageNumber: pictureGrid.pageNumber,
          pair: {leftText: String(i + 1), rightMediaId: image, rightOptions, numberedPicture: true},
        }));
      }
    } else {
      const type = 'listen_tick_cross';
      const example = makeQuestion('0', {type, mediaIds: [exampleImage], pageNumber: pictureGrid.pageNumber});
      questions.push({...example, isExample: true, points: 0, answer: pictureGrid.mark, answerStatus: 'matched'});
      for (const [i, image] of images.entries())
        questions.push(makeQuestion(i + 1, {type, mediaIds: [image], pageNumber: pictureGrid.pageNumber}));
    }
    return {
      id: taskId, title: rawTask.title, instruction: rawTask.instruction,
      taskType, isListening: true, missingAudio: true, audioUrl: '', audioName: '',
      passage: '', example: exampleObj, mediaIds: pictureGrid.images,
      pageNumber: rawTask.startPage || 1, questions,
    };
  }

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

      // 1a-docx. Hàng bảng 2+ ô từ DOCX có ảnh riêng theo từng vế (VD: vế trái chữ + vế phải ảnh, hoặc 2 bên đều là ảnh)
      if (Array.isArray(ln.rowCells) && ln.rowCells.length >= 2) {
        const nonEmptyCells = ln.rowCells.filter((c) => cleanText(c.text) || (c.mediaIds || []).length > 0);
        if (nonEmptyCells.length >= 2) {
          const leftCell = nonEmptyCells[0];
          const rightCell = nonEmptyCells[nonEmptyCells.length - 1];
          const leftCol = cleanText(leftCell.text);
          const rightCol = cleanText(rightCell.text);
          const leftNum = leftCol.match(/^(\d{1,2})\s*[.):\-]?\s*(.*)$/);
          const rightLet = rightCol.match(/^([A-Fa-f])\s*[.):\-]?\s*(.*)$/);
          if (leftNum && Number(leftNum[1]) >= 1 && Number(leftNum[1]) <= 20) {
            const n = Number(leftNum[1]);
            if (!seenNums.has(n)) {
              seenNums.add(n);
              const lMed = leftCell.mediaIds?.[0] || '';
              const rMed = rightCell.mediaIds?.[0] || '';
              leftItems.push({
                num: n,
                text: cleanText(leftNum[2]),
                pageNumber: ln.pageNumber,
                bbox: ln.bbox,
                mediaIds: [lMed, rMed].filter(Boolean),
                leftMediaId: lMed,
                rightMediaId: rMed,
              });
            }
            if (rightLet) {
              rightPool.push({ label: rightLet[1].toUpperCase(), text: cleanText(rightLet[2]), mediaId: rightCell.mediaIds?.[0] || '' });
            } else if (rightCol || rightCell.mediaIds?.[0]) {
              rightPool.push({ label: String.fromCharCode(65 + rightPool.length), text: rightCol, mediaId: rightCell.mediaIds?.[0] || '' });
            }
            continue;
          }
        }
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
      const rightOpt = rightPool[idx];
      const rightSummary = rightPool.length
        ? rightPool.map((r) => `${r.label}. ${r.text}`).join(' | ')
        : '';
      const hasExplicitSides = Boolean(li.leftMediaId || li.rightMediaId);
      const leftMediaId = hasExplicitSides ? (li.leftMediaId || '') : (matchedMedia[0] || '');
      const rightMediaId = hasExplicitSides
        ? (li.rightMediaId || rightOpt?.mediaId || '')
        : (rightOpt?.mediaId || '');
      questions.push(
        makeQuestion(li.num, {
          type: 'matching_pair',
          prompt: li.text || `Cặp nối ${li.num}`,
          pair: {
            leftText: li.text || `Mục ${li.num}`,
            rightOptions: rightPool.map((r) => ({ label: r.label, text: r.text })),
            rightSummary,
            leftMediaId,
            rightMediaId,
          },
          mediaIds: matchedMedia,
          pageNumber: li.pageNumber,
          bbox: li.bbox,
        })
      );
    });
  } else {
    // --- ĐẶC THÙ 2: Các dạng còn lại (Image Choice, True/False, MCQ, Unscramble, Sentence Builder, Look & Write, Reading, Writing, Speaking) ---
    let pendingPreMedia = [];
    for (const ln of lines) {
      const plain = cleanText(ln.plainText || ln.text);
      if (!plain && !(ln.mediaIds?.length)) continue;
      if (plain && IGNORE_HEADER_FOOTER_RE.test(plain)) continue;

      // Bỏ dòng tiêu đề cột bảng "True   False" / "T   F"
      if (/^(?:true\s+false|t\s+f|yes\s+no|tick\s+cross)$/i.test(plain)) continue;

      // Dòng chỉ chứa hình ảnh (thường gặp trong DOCX: hàng tranh nằm ngay dưới câu hỏi hoặc ngay trên dòng A B C)
      if (!plain && ln.mediaIds?.length) {
        if (lastQ && lastQ.type === 'image_choice' && lastQ.options?.length >= 2 && lastQ.options.every((o) => !o.mediaId)) {
          if (ln.mediaIds.length === lastQ.options.length) {
            lastQ.options = lastQ.options.map((o, oi) => ({ ...o, mediaId: ln.mediaIds[oi] }));
            lastQ.mediaIds = (lastQ.mediaIds || []).filter((id) => !ln.mediaIds.includes(id));
          } else if (ln.mediaIds.length >= 2 && ln.mediaIds.length <= 4 && lastQ.options.every((o) => !o.text)) {
            lastQ.options = ln.mediaIds.map((mid, oi) => ({
              id: `opt_${oi}`,
              label: String.fromCharCode(65 + oi),
              text: '',
              mediaId: mid,
            }));
          } else {
            lastQ.needsReview = true;
            lastQ.reviewReason = `Phát hiện ${ln.mediaIds.length} ảnh nhưng có ${lastQ.options.length} phương án — thầy/cô kiểm tra lại.`;
          }
          continue;
        }
        if (lastQ && lastQ.type !== 'image_choice' && !(lastQ.mediaIds?.length)) {
          lastQ.mediaIds = [...ln.mediaIds];
          continue;
        }
        pendingPreMedia = [...ln.mediaIds];
        continue;
      }

      // Dòng Example mẫu -> tách riêng, 0 điểm
      if (plain && EXAMPLE_LINE_RE.test(plain)) {
        exampleObj = {
          id: makeStableId('ex', secIdx + 1, taskIdx + 1),
          text: plain,
          points: 0,
          mediaIds: ln.mediaIds || [],
        };
        lastQ = null;
        pendingPreMedia = [];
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
        const rowCellOpts = !inlineOpts && Array.isArray(ln.rowCells)
          ? extractOptionsFromRowCells(ln.rowCells, defaultQType, 1)
          : null;
        const slashKind = detectSlashBuilderKind(rest);
        const scrambled = taskType === 'unscramble_letters' || defaultQType === 'unscramble_letters'
          ? (slashKind === SENTENCE ? '' : (detectScrambledLetters(rest) || rest))
          : (slashKind === WORD ? detectScrambledLetters(rest) : '');

        let qType = defaultQType;
        if (rowCellOpts) {
          qType = rowCellOpts.hasMedia || rowCellOpts.isPureLetterLabels || taskType === 'listen_and_tick'
            ? 'image_choice'
            : 'single_choice';
        } else if (inlineOpts) {
          qType = inlineOpts.isPureLetterLabels || taskType === 'listen_and_tick' ? 'image_choice' : 'single_choice';
        } else if (slashKind === SENTENCE && !['true_false', 'single_choice', 'image_choice'].includes(defaultQType)) {
          qType = 'sentence_builder';
        } else if (scrambled && (taskType === 'unscramble_letters' || taskType === 'look_and_write')) {
          qType = 'unscramble_letters';
        }

        const promptText = rowCellOpts
          ? (cleanText(ln.rowCells[0]?.text || '').replace(/^(?:(?:Câu|Question)\s*)?\d{1,3}\s*[.):\-]\s*/i, '').trim()
              || (qType === 'image_choice' ? `Nghe và chọn hình đúng (Câu ${qNum})` : `Câu ${qNum}`))
          : inlineOpts
          ? (inlineOpts.prefix || (qType === 'image_choice' ? `Nghe và chọn hình đúng (Câu ${qNum})` : `Câu ${qNum}`))
          : (rest || (qType === 'image_choice' ? `Nghe và chọn hình đúng (Câu ${qNum})` : `Câu ${qNum}`));

        let opts = rowCellOpts
          ? rowCellOpts.options.map((o, oi) => ({
              id: `opt_${oi}`,
              label: o.label,
              text: o.text,
              mediaId: o.mediaId || '',
            }))
          : inlineOpts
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

        let qMediaIds = rowCellOpts
          ? (ln.rowCells[0]?.mediaIds || [])
          : [...(ln.mediaIds || [])];

        if (!qMediaIds.length && pendingPreMedia.length > 0) {
          if (qType === 'image_choice' && opts.length >= 2 && opts.every((o) => !o.mediaId) && pendingPreMedia.length === opts.length) {
            opts = opts.map((o, oi) => ({ ...o, mediaId: pendingPreMedia[oi] }));
          } else {
            qMediaIds = [...pendingPreMedia];
          }
          pendingPreMedia = [];
        } else {
          pendingPreMedia = [];
        }

        // Nếu 1 dòng bảng/đoạn của câu image_choice mang đúng N ảnh khớp N phương án -> gắn ngay vào từng phương án A/B/C/D
        if (qType === 'image_choice' && opts.length >= 2 && opts.every((o) => !o.mediaId) && qMediaIds.length === opts.length) {
          opts = opts.map((o, oi) => ({ ...o, mediaId: qMediaIds[oi] }));
          qMediaIds = [];
        }

        const q = makeQuestion(qNum, {
          type: qType,
          prompt: promptText,
          options: opts,
          scrambledLetters: qType === 'unscramble_letters' ? scrambled : '',
          mediaIds: qMediaIds,
          pageNumber: ln.pageNumber,
          bbox: ln.bbox,
        });
        questions.push(q);
        lastQ = q;
        continue;
      }

      // Dòng phương án A / B / C / (D) nằm dưới câu hỏi hiện hành
      if (lastQ) {
        const cellOpts = Array.isArray(ln.rowCells) ? extractOptionsFromRowCells(ln.rowCells, lastQ.type, 0) : null;
        if (cellOpts) {
          const optType = cellOpts.hasMedia || cellOpts.isPureLetterLabels || taskType === 'listen_and_tick'
            ? 'image_choice'
            : 'single_choice';
          lastQ.type = optType;
          lastQ.options = cellOpts.options.map((o, oi) => ({
            id: `opt_${oi}`,
            label: o.label,
            text: o.text || lastQ.options?.[oi]?.text || '',
            mediaId: o.mediaId || lastQ.options?.[oi]?.mediaId || '',
          }));
          lastQ.needsReview = false;
          continue;
        }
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
          // Với DOCX: nếu dòng nhãn A B C mang theo ảnh (hoặc vừa có hàng ảnh trước đó) -> gắn theo thứ tự
          const candidateMedia = ln.mediaIds?.length ? ln.mediaIds : pendingPreMedia;
          if (candidateMedia.length === nextInlineOpts.options.length) {
            nextInlineOpts.options.forEach((o, oi) => {
              if (!o.mediaId) o.mediaId = candidateMedia[oi];
            });
            pendingPreMedia = [];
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
        const singleOpt = plain.match(/^([A-Da-d])[.)]\s*(.*)$/);
        if (singleOpt && (singleOpt[2] || ln.mediaIds?.[0])) {
          const optIdx = singleOpt[1].toUpperCase().charCodeAt(0) - 65;
          if (lastQ.type !== 'single_choice' && lastQ.type !== 'image_choice') {
            lastQ.type = ln.mediaIds?.[0] && !singleOpt[2] ? 'image_choice' : 'single_choice';
            lastQ.options = [];
          }
          if (optIdx === 0 && lastQ.options.every((o) => !o.text && !o.mediaId)) {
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
          if (singleOpt[2]) lastQ.options[optIdx].text = cleanText(singleOpt[2]);
          if (ln.mediaIds?.[0]) {
            lastQ.options[optIdx].mediaId = ln.mediaIds[0];
            if (!lastQ.options[optIdx].text) lastQ.type = 'image_choice';
          }
          lastQ.needsReview = false;
          continue;
        }
        // Dòng nối tiếp nội dung câu hỏi hiện hành (hoặc ảnh thuộc câu này)
        if (plain && !/^[A-D]\s+[A-D]$/i.test(plain)) {
          lastQ.prompt = `${lastQ.prompt}\n${plain}`.trim();
        }
        if (ln.mediaIds?.length) {
          lastQ.mediaIds = [...(lastQ.mediaIds || []), ...ln.mediaIds];
        }
      } else {
        // Dòng nằm trước câu 1 của Task -> đoạn văn đọc hiểu (Reading Passage) hoặc hướng dẫn bổ sung
        if (plain) passageLines.push(plain);
      }
    }

    // Hậu xử lý: nếu câu image_choice có N ảnh trong q.mediaIds khớp N phương án trống -> chuyển vào từng phương án A/B/C/D
    for (const q of questions) {
      if (q.type === 'image_choice' && q.options?.length >= 2 && q.options.every((o) => !o.mediaId) && q.mediaIds?.length) {
        if (q.mediaIds.length === q.options.length) {
          q.options = q.options.map((o, oi) => ({ ...o, mediaId: q.mediaIds[oi] }));
          q.mediaIds = [];
        } else if (q.mediaIds.length >= 2 && q.mediaIds.length <= 4 && q.options.every((o) => !o.text)) {
          q.options = q.mediaIds.map((mid, oi) => ({
            id: `opt_${oi}`,
            label: String.fromCharCode(65 + oi),
            text: '',
            mediaId: mid,
          }));
          q.mediaIds = [];
        } else if (q.mediaIds.length > q.options.length) {
          q.needsReview = true;
          q.reviewReason = `Phát hiện ${q.mediaIds.length} ảnh nhưng có ${q.options.length} phương án — thầy/cô kiểm tra lại.`;
        }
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
  if (taskType === 'listen_tick_cross' && questions.length === 0 && taskMedia.length) {
    taskMedia.forEach((media,index)=>questions.push(makeQuestion(index+1,{
      type:'listen_tick_cross',mediaIds:[media.id],pageNumber:media.pageNumber || rawTask.startPage || 1,
    })));
  }
  if (questions.length === 0 && (taskType === 'listen_and_tick' || taskType === 'writing_paragraph' || taskType === 'speaking')) {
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
            type: 'image_choice',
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
    if (!plain || plain.length > 105) return false;
    // Không nhầm câu hỏi có chữ "listening" hoặc "reading" thành Section header
    if (/^\d+\s*[.):]/.test(plain)) return false;
    if (/^(?:task|question|exercise|bài|câu)\s*\d/i.test(plain)) return false;
    if (TASK_VERB_RE.test(plain)) return false;
    if (SECTION_HEADER_RE.test(plain)) return true;
    // "Part A.", "Section B:", "Phần I – ..."
    if (SECTION_PREFIX_ONLY_RE.test(plain)) return true;
    return false;
  };

  const matchTaskHeader = (ln, hasActiveQuestions) => {
    const plain = cleanText(ln.plainText || ln.text);
    if (!plain) return null;
    const explicit = plain.match(TASK_HEADER_EXPLICIT_RE);
    if (explicit) {
      const keyword = plain.split(/\s+/)[0].toLowerCase();
      const rest = cleanText(explicit[2] || '');
      const hasScoreHint = /\d+(?:[.,]\d+)?\s*(?:điểm|đ|pts?|points?)/i.test(rest);
      const label = plain.split(/[.:\-–)]/)[0].trim();
      // "Task 1", "Exercise 1", "Bài 1" luôn là Task cha, giữ nguyên cách gọi trong tài liệu gốc
      if (['task', 'exercise', 'bài'].includes(keyword)) {
        return {
          title: label,
          instruction: rest || plain,
        };
      }
      // "Question 1" / "Câu 1" chỉ là Task cha khi thực sự mang động từ đề bài hoặc cấu trúc điểm của nhóm câu, không mặc định mọi câu đơn lẻ là Task
      if (['question', 'câu'].includes(keyword)) {
        if ((TASK_VERB_RE.test(rest) || hasScoreHint) && (!hasActiveQuestions || TASK_VERB_RE.test(rest))) {
          return {
            title: label,
            instruction: rest || plain,
          };
        }
        return null;
      }
      // "Part 1" / "Section 1" có động từ hướng dẫn thì coi là Task
      if (TASK_VERB_RE.test(rest)) {
        return {
          title: label,
          instruction: rest,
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

    // Dòng hướng dẫn tiếng Việt hoặc chú thích điểm nối tiếp ngay dưới dòng tiêu đề Task
    if (
      currentTask &&
      !currentTask.lines.length &&
      plain &&
      !isSectionLine(ln) &&
      !matchTaskHeader(ln, false) &&
      !/^\d+\s*[.):]/.test(plain) &&
      (/^(?:nghe|nhìn\s*tranh|đọc|sắp\s*xếp|viết|khoanh|nối|điền|chọn)[,\s]+.{6,}/i.test(plain) ||
        /^\(\s*\d+\s*(?:câu|cặp|questions?|pairs?)\s*[x×*]/i.test(plain) ||
        /^\(\s*\d+(?:[.,]\d+)?\s*(?:điểm|đ|pts?|points?)\s*\)$/i.test(plain)) &&
      !/^(?:nghe|đọc|viết)\s*[-–(]/i.test(plain)
    ) {
      currentTask.instruction = [currentTask.instruction, plain].filter(Boolean).join('\n');
      continue;
    }
    if (ln.studioSection || isSectionLine(ln)) {
      ensureSection(plain, ln.pageNumber);
      continue;
    }

    const hasActiveQs = Boolean(currentTask && currentTask.lines.some((l) => /^\d+\s*[.):\-]/.test(cleanText(l.plainText || l.text))));
    const tMatch = matchTaskHeader(ln, hasActiveQs);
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

  // 3. Xây dựng cấu trúc Exam -> Sections -> Tasks -> Questions & nhận diện chính xác điểm số
  const mediaList = extractedDoc?.mediaList || [];
  const scoreWarnings = [];
  const sections = rawSections
    .filter((s) => s.tasks.length > 0)
    .map((sec, sIdx) => {
      const secScoreSpec = parseScoreSpec(sec.title);
      const builtTasks = sec.tasks.map((rt, tIdx) => {
        const taskMedia = findMediaInRange(mediaList, rt.startPage, rt.startY, rt.endPage, rt.endY);
        const task = buildQuestionsForTask(rt, sIdx, tIdx, taskMedia, defaultPoints);
        const spec = parseScoreSpec(`${rt.title}\n${rt.instruction}`);
        const units = task.questions
          .filter((q) => !q.isExample)
          .flatMap((q) => (Array.isArray(q.pairs) && q.pairs.length ? q.pairs : [q]));

        // Ưu tiên 1: Điểm từng câu được ghi rõ trong tài liệu (VD: "5 câu x 0,5 điểm = 2,5 điểm")
        if (spec.perItemPoints != null && spec.perItemPoints > 0) {
          units.forEach((u) => {
            u.points = spec.perItemPoints;
          });
        } else if (spec.declaredTotal != null && spec.declaredTotal > 0 && units.length > 0) {
          // Ưu tiên 2: Tài liệu chỉ ghi tổng điểm Task -> chia đều theo số đơn vị tính điểm
          const totalCents = Math.round(spec.declaredTotal * 100);
          if (totalCents >= units.length) {
            units.forEach((u, ui) => {
              u.points = (Math.floor(totalCents / units.length) + (ui < totalCents % units.length ? 1 : 0)) / 100;
            });
          }
        }

        const actualTaskPoints = Number(units.reduce((sum, u) => sum + Number(u.points || 0), 0).toFixed(2));
        if (spec.declaredTotal != null) {
          task.declaredPoints = spec.declaredTotal;
          if (Math.abs(actualTaskPoints - spec.declaredTotal) > 0.01) {
            const msg = `${task.title}: tổng điểm nhận diện (${actualTaskPoints}đ) chưa khớp tài liệu (${spec.declaredTotal}đ).`;
            task.scoreWarning = msg;
            scoreWarnings.push(msg);
          }
        }
        if (spec.declaredCount != null && spec.declaredCount !== units.length) {
          const msg = `${task.title}: nhận diện ${units.length} câu/đơn vị, tài liệu ghi ${spec.declaredCount}.`;
          task.scoreWarning = task.scoreWarning ? `${task.scoreWarning} ${msg}` : msg;
          scoreWarnings.push(msg);
        }
        return task;
      });

      const actualSecPoints = Number(
        builtTasks
          .flatMap((t) => t.questions.filter((q) => !q.isExample).flatMap((q) => (Array.isArray(q.pairs) && q.pairs.length ? q.pairs : [q])))
          .reduce((sum, u) => sum + Number(u.points || 0), 0)
          .toFixed(2)
      );

      let secScoreWarning = '';
      if (secScoreSpec.declaredTotal != null && Math.abs(actualSecPoints - secScoreSpec.declaredTotal) > 0.01) {
        secScoreWarning = `${sec.title}: tổng điểm nhận diện (${actualSecPoints}đ) chưa khớp tài liệu (${secScoreSpec.declaredTotal}đ).`;
        scoreWarnings.push(secScoreWarning);
      }

      return {
        id: makeStableId('sec', sIdx + 1),
        title: sec.title,
        skill: sec.skill,
        pageNumber: sec.startPage,
        ...(secScoreSpec.declaredTotal != null ? { declaredPoints: secScoreSpec.declaredTotal } : {}),
        ...(secScoreWarning ? { scoreWarning: secScoreWarning } : {}),
        tasks: builtTasks,
      };
    });

  // Nếu tất cả Section đều khai báo tổng điểm (VD: 2.5 + 2.5 + 2.5 = 7.5), lưu declaredTotalPoints để không tự ép lên 10
  const declaredSections = sections.filter((s) => Number.isFinite(s.declaredPoints));
  const declaredTotalPoints =
    declaredSections.length > 0 && declaredSections.length === sections.length
      ? Number(declaredSections.reduce((sum, s) => sum + s.declaredPoints, 0).toFixed(2))
      : null;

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
    ...(declaredTotalPoints != null ? { declaredTotalPoints } : {}),
    ...(scoreWarnings.length ? { scoreWarnings } : {}),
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
          "taskType": "listen_and_match"|"listen_and_choose"|"listen_and_tick"|"listen_and_circle"|"listen_and_complete"|"listen_and_answer"|"read_and_match"|"read_and_tick"|"true_false"|"look_and_write"|"unscramble_letters"|"reading_passage"|"writing_paragraph"|"speaking"|"needs_review",
          "isListening": boolean,
          "passage": string,
          "example": { "text": string } | null,
          "pageNumber": number,
          "questions": [
            {
              "questionRef": string,
              "type": "matching_pair"|"image_choice"|"true_false"|"single_choice"|"fill_in_blanks"|"look_and_write"|"unscramble_letters"|"short_answer"|"writing_paragraph"|"speaking"|"needs_review",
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
