const FIRST_PAGE_BODY_MM = 218;
const CONTINUATION_BODY_MM = 247;
const CHOICES_PER_LINE = 10;

export function choiceLabel(index) {
  let label = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    label = String.fromCharCode(65 + (n - 1) % 26) + label;
  }
  return label;
}

export function buildAnswerSheet(exam) {
  const questions = exam.questions || [];
  const groups = new Map();
  const seenGroups = new Set();
  const groupKey = q => q.listeningPictureKind && q.groupId
    ? JSON.stringify([q.groupId, q.listeningPictureKind]) : '';
  for (const q of questions) {
    const key = groupKey(q);
    if (!key || q.isExample) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(q);
  }

  const pages = [[]];
  let used = 0;
  function append(row) {
    const capacity = pages.length === 1 ? FIRST_PAGE_BODY_MM : CONTINUATION_BODY_MM;
    if (used + row.height > capacity) {
      pages.push([]);
      used = 0;
    }
    pages.at(-1).push(row);
    used += row.height;
  }
  function choices(q, number, labels, { part, partId, hint = '' } = {}) {
    for (let start = 0; start < labels.length; start += CHOICES_PER_LINE) {
      append({ kind: 'choice', height: 13, number, part: start ? undefined : part,
        questionId: q.id, partId, hint: start ? '' : hint,
        options: labels.slice(start, start + CHOICES_PER_LINE).map((text, i) => ({ text, index: start + i })) });
    }
  }

  let number = 0;
  for (const q of questions) {
    const key = groupKey(q);
    if (key && (q.isExample || seenGroups.has(key))) continue;
    if (key) seenGroups.add(key);
    number += 1;
    if (q.isExample) continue;
    if (key && q.listeningPictureKind === 'tick') {
      groups.get(key).forEach((item, i) => choices(item, number, item.binaryStyle==='words'?['T','F']:['✓','✗'], { part: i + 1 }));
    } else if (key && q.listeningPictureKind === 'number') {
      groups.get(key).forEach((item, i) => choices(item, number, item.options || [], { part: choiceLabel(i) }));
    } else if (q.type === 'true_false' && q.statements?.length) {
      q.statements.forEach((item, i) =>
        choices(q, number, q.binaryStyle==='tick'?['✓','✗']:['T', 'F'], { part: q.statements.length > 1 ? i + 1 : undefined, partId: item.id }));
    } else if (q.type === 'mcq' && q.options?.length) {
      choices(q, number, q.options.map((_, i) => choiceLabel(i)), { hint: q.multiple ? 'Chọn nhiều' : '' });
    } else if (q.type === 'matching' && q.matching?.left?.length) {
      const { left, right = [] } = q.matching;
      for (let i = 0; i < Math.max(left.length, right.length); i++) {
        // The two columns follow the original exam order. Each answer cell is keyed to a left item.
        append({ kind: 'match', height: 23, number, questionId: q.id,
          left: left[i], right: right[i], leftNumber: i + 1, rightLetter: choiceLabel(i) });
      }
    } else {
      const speaking = q.primarySubType === 'speaking' || q.type === 'speaking';
      append({ kind: 'write', height: speaking ? 12 : q.type === 'essay' ? 43 : 17, number,
        questionId: q.id, lines: speaking ? 0 : q.type === 'essay' ? 4 : 1 });
    }
  }
  return pages;
}

const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

function matchItem(item, label) {
  if (!item) return '<span></span>';
  const image = /^(?:data:image\/(?:png|jpe?g|webp|gif);base64,|https?:\/\/)/i.test(item.imageUrl || '')
    ? `<img src="${escape(item.imageUrl)}" alt="">` : '';
  const text = String(item.text || '').trim();
  return `<span class="match-item"><b>${label}</b>${image}<span>${text === String(label) ? '' : escape(text)}</span></span>`;
}

function renderRow(row, showParts) {
  const open = `<div class="row ${row.kind}${showParts ? ' with-parts' : ''}" style="height:${row.height}mm">`;
  if (row.kind === 'choice') {
    const part = showParts ? `<b class="part-number">${row.part ?? ''}</b>` : '';
    return `${open}${part}<div class="options">${row.options.map(({ text }) =>
      `<span>${escape(text)}</span>`).join('')}</div>${row.hint ? `<small>${row.hint}</small>` : ''}</div>`;
  }
  if (row.kind === 'match') {
    const left = row.left?.text && row.left.imageUrl === row.right?.imageUrl
      ? { ...row.left, imageUrl: '' } : row.left;
    return `${open}${matchItem(left, row.leftNumber)}${matchItem(row.right, row.rightLetter)}
      ${row.left ? '<span class="match-answer" aria-label="Viết chữ cái"></span>' : '<span></span>'}</div>`;
  }
  return `${open}${row.lines
    ? `<div class="lines">${'<div></div>'.repeat(row.lines)}</div>`
    : '<span>Phần nói · thực hiện theo hướng dẫn</span>'}</div>`;
}

function questionBlocks(rows) {
  const blocks = [];
  for (const row of rows) {
    if (blocks.at(-1)?.number !== row.number) blocks.push({ number: row.number, rows: [] });
    blocks.at(-1).rows.push(row);
  }
  return blocks;
}

export function answerSheetPrefix(exam) {
  return /(?:tiếng\s*anh|english|ielts)/i.test(exam.subject || exam.title || '') ? 'Q' : 'C';
}

// Coordinates in millimeters on the printed A4 page, including the CSS borders.
function pageRowPositions(rows, pageIndex) {
  const border = 25.4 / 96;
  let y = pageIndex ? 32 : 61;
  return questionBlocks(rows).flatMap(block => {
    const hasParts = block.rows.some(row => row.part !== undefined);
    y += border;
    return block.rows.map((row, index) => {
      const centerY = y + (row.height + (index ? border : 0)) / 2;
      y += row.height;
      return { row, centerY, hasParts };
    });
  });
}

export function answerSheetLocations(rows, pageIndex) {
  return pageRowPositions(rows, pageIndex).flatMap(({ row, centerY, hasParts }) =>
    row.kind === 'choice' ? [{ ...row, options: row.options.map((option, i) => ({
      ...option, x: 35 + (hasParts ? 9 : 0) + i * 14, y: centerY,
    })) }] : []);
}

export function handwrittenLocations(rows, pageIndex) {
  return pageRowPositions(rows, pageIndex).flatMap(({ row, centerY }) => {
    if (row.kind === 'match' && row.left) {
      return [{ id: JSON.stringify([row.questionId, row.left.id]), questionId: row.questionId,
        kind: 'match', part: row.leftNumber, label: row.number, box: [181.5, centerY - 4.5, 15, 9] }];
    }
    if (row.kind === 'write' && row.lines) {
      return [{ id: row.questionId, questionId: row.questionId, kind: 'write', label: row.number,
        box: [29, centerY - row.height / 2 + .5, 166, row.lines * 10] }];
    }
    return [];
  });
}

function renderQuestions(rows, prefix) {
  return questionBlocks(rows).map(block => {
    const grouped = block.rows.length > 1 || block.rows.some(row => row.kind === 'match' || row.part !== undefined);
    const showParts = block.rows.some(row => row.part !== undefined);
    return `<div class="question${grouped ? ' grouped' : ''}">
      <b class="question-number">${prefix}${block.number}</b>
      <div class="question-rows">${block.rows.map(row => renderRow(row, showParts)).join('')}</div>
    </div>`;
  }).join('');
}

export function renderAnswerSheet(exam, examCode = '') {
  const pages = buildAnswerSheet(exam);
  const title = escape(exam.title || 'Đề kiểm tra');
  const code = escape(examCode.trim() || '—');
  const prefix = answerSheetPrefix(exam);
  return `<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Phiếu trả lời – ${title}</title>
<style>
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; color: #111; font: 11pt Arial, sans-serif; background: #e2e8f0; }
  .page { position: relative; width: 210mm; height: 297mm; padding: 12mm 13mm; margin: 0 auto 12px; background: white; }
  .mark { position: absolute; width: 4mm; height: 4mm; background: #000; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  .tl { top: 5mm; left: 5mm; } .tr { top: 5mm; right: 5mm; }
  .bl { bottom: 5mm; left: 5mm; } .br { bottom: 5mm; right: 5mm; }
  header { height: 49mm; }
  header.continuation { height: 20mm; }
  .continuation h2 { height: 10mm; margin-bottom: 1mm; }
  h1 { font-size: 18pt; letter-spacing: .5pt; margin: 0 0 1mm; }
  h2 { font-size: 12pt; margin: 0 0 3mm; height: 10mm; line-height: 5mm; overflow: hidden; overflow-wrap: anywhere; }
  .identity { display: grid; grid-template-columns: 1fr 36mm 52mm; gap: 4mm; }
  .identity span { display: flex; align-items: baseline; gap: 2mm; white-space: nowrap; }
  .identity i { border-bottom: 1px dotted; flex: 1; height: 6mm; }
  .guide { margin: 2mm 0 0; font-size: 9pt; line-height: 1.35; }
  .meta { display: flex; justify-content: space-between; gap: 4mm; margin-bottom: 2mm; font-size: 10pt; }
  .meta span:first-child { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .question { display: grid; grid-template-columns: 14mm minmax(0, 1fr); border-top: 1px solid #999; }
  .question-number { display: flex; align-items: center; padding: 0 2mm; }
  .grouped .question-number { justify-content: center; border-right: 1px solid #777; }
  .question-rows { min-width: 0; }
  .row { display: grid; align-items: center; padding-left: 2mm; }
  .row + .row { border-top: 1px solid #bbb; }
  .options { display: flex; gap: 2mm; }
  .options span { display: grid; place-items: center; width: 12mm; height: 10mm; font-size: 13pt; font-weight: bold; }
  .choice { grid-template-columns: minmax(0, 1fr) auto; }
  .choice.with-parts { grid-template-columns: 9mm minmax(0, 1fr) auto; }
  .row small { font-size: 8pt; }
  .match { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 16mm; gap: 2mm; }
  .match-item { display: flex; align-items: center; gap: 2mm; min-width: 0; }
  .match-item img { width: 25mm; height: 20mm; object-fit: contain; }
  .match-item:nth-child(2) { border-left: 1px solid #aaa; padding-left: 3mm; }
  .match-item span { font-size: 9pt; max-height: 19mm; overflow: hidden; overflow-wrap: anywhere; }
  .match-answer { height: 10mm; border: 1px solid; }
  .lines { align-self: start; padding-right: 2mm; }
  .lines div { height: 10mm; border-bottom: 1px dotted #555; }
  .question:has(.write) .question-number { align-items: start; padding-top: 3mm; }
  @media print {
    body { background: white; }
    .page { margin: 0; break-after: page; }
    .page:last-child { break-after: auto; }
  }
</style></head><body>
${pages.map((rows, i) => `<section class="page">
  <i class="mark tl"></i><i class="mark tr"></i><i class="mark bl"></i><i class="mark br"></i>
  <header${i ? ' class="continuation"' : ''}>${i ? '' : '<h1>PHIẾU TRẢ LỜI</h1>'}<h2>${title}</h2>
    <div class="meta"><span>Mã đề: ${code}</span><span>Trang ${i + 1}/${pages.length}</span></div>
    ${i ? '' : `<div class="identity"><span>Họ và tên<i></i></span><span>Lớp<i></i></span><span>Số báo danh<i></i></span></div>
    <p class="guide">Khoanh tròn ký hiệu em chọn. Với câu nối cặp, viết chữ cái tương ứng vào ô bên phải mỗi số. Viết câu trả lời trên dòng chấm.</p>`}
  </header>
  <main>${renderQuestions(rows, prefix)}</main>
</section>`).join('')}
</body></html>`;
}
