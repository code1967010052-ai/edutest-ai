import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, FileUp, X } from 'lucide-react';
import { answerSheetPrefix, buildAnswerSheet } from './answerSheet.js';
import { readAnswerSheetPage, scoreScannedParts } from './answerSheetScan.js';
import { paperManualQuestions, paperStudentMatches } from './paperResults.js';
import { canonical } from './importer/choices.js';
import { groupPaperFiles } from './paperHandwriting.js';
import PaperWrittenReview from './PaperWrittenReview.jsx';

async function imagePixels(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 1500 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function cropImage(crop) {
  const canvas = document.createElement('canvas');
  canvas.width = crop.width;
  canvas.height = crop.height;
  canvas.getContext('2d').putImageData(new ImageData(crop.data, crop.width, crop.height), 0, 0);
  return canvas.toDataURL('image/jpeg', .88);
}

async function readFile(file, rows, pageIndex) {
  let pixels;
  try { pixels = await imagePixels(file); }
  catch { throw new Error('Không đọc được ảnh này. Hãy thử ảnh JPG hoặc PNG.'); }
  if (Math.min(pixels.width, pixels.height) < 450) throw new Error('Ảnh quá nhỏ. Hãy chụp rõ toàn bộ trang.');
  const { parts, identity, handwriting } = readAnswerSheetPage(pixels, rows, pageIndex);
  return { parts, identity: identity ? cropImage(identity) : '',
    handwriting: handwriting.map(({ crop, ...field }) => ({ ...field, image: cropImage(crop) })) };
}

function mergeScannedPages(pageScans) {
  const parts = new Map();
  for (const page of Object.values(pageScans)) for (const part of page) {
    const key = JSON.stringify([part.questionId, part.partId ?? null]);
    const previous = parts.get(key);
    parts.set(key, previous ? { ...previous, options: [...previous.options, ...part.options],
      selected: [...previous.selected, ...part.selected], unclear: previous.unclear || part.unclear } : part);
  }
  return [...parts.values()];
}

function questionLabel(prefix, part) {
  return part.part === undefined ? `${prefix}${part.number}` : `${prefix}${part.number} · Ý ${part.part}`;
}

export default function AnswerSheetGrading({ exam, assignments, students, onSave, readIdentity, askGemini, onClose, onReport }) {
  const dialog = useRef(null);
  const pages = useMemo(() => buildAnswerSheet(exam), [exam]);
  const choicePages = pages.flatMap((rows, index) => rows.some(row => row.kind === 'choice') ? [index] : []);
  const scannable = pages.flatMap((rows, index) => !index || rows.some(row =>
    row.kind === 'choice' || row.kind === 'match' || row.lines) ? [index] : []);
  const [pageIndex, setPageIndex] = useState(scannable[0]);
  const [scans, setScans] = useState({});
  const [edits, setEdits] = useState({});
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [assignmentId, setAssignmentId] = useState(assignments[0]?.id || '');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [manual, setManual] = useState({});
  const [identityImage, setIdentityImage] = useState('');
  const [writtenPages, setWrittenPages] = useState({});
  const [writtenRevision, setWrittenRevision] = useState(0);
  const [batch, setBatch] = useState([]);
  const [batchIndex, setBatchIndex] = useState(0);
  const [identityBusy, setIdentityBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState('');
  const guestId = useRef('');
  const submittedAt = useRef('');
  const prefix = answerSheetPrefix(exam);
  const parts = mergeScannedPages(scans).map(part => {
    const edit = edits[JSON.stringify([part.questionId, part.partId ?? null])];
    return edit ? { ...part, selected: edit, unclear: false } : part;
  });
  const result = scoreScannedParts(exam, parts);
  const reviews = result.scored.filter(part => part.review || part.missingKey).length;
  const scannedCount = Object.keys(scans).length;
  const assignment = assignments.find(item => item.id === assignmentId);
  const matches = paperStudentMatches(assignment, students, code);
  const manualQuestions = paperManualQuestions(exam);
  const manualComplete = manualQuestions.every(q => String(manual[q.id] ?? '').trim() !== '' &&
    Number(manual[q.id]) >= 0 && Number(manual[q.id]) <= q.points);
  const canSave = assignment && name.trim() && matches.length <= 1 && scannedCount > 0 && choicePages.every(i => scans[i]) &&
    !reviews && manualComplete && !busy && !identityBusy && !saving && !saved;

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  function loadBatchEntry(entry) {
    setPageIndex(scannable.find(i => !entry.results[i]) ?? scannable[0]);
    setScans(Object.fromEntries(Object.entries(entry.results).map(([i, data]) => [i, data.parts])));
    setWrittenPages(Object.fromEntries(Object.entries(entry.results).map(([i, data]) => [i, data.handwriting])));
    setIdentityImage(entry.results[0]?.identity || '');
    setWrittenRevision(value => value + 1);
    setEdits({}); setName(''); setCode(''); setManual({}); setSaved(false); setSaveError('');
    setStatus(entry.errors.length ? entry.errors.join(' ') : `Đã đọc ${Object.keys(entry.results).length} trang.`);
    guestId.current = ''; submittedAt.current = '';
  }

  async function scanBatch(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length || busy || saving) return;
    if (scannedCount && !saved && !window.confirm('Mở lượt mới sẽ bỏ phiếu hiện tại chưa lưu. Tiếp tục?')) return;
    try {
      const groups = groupPaperFiles(files, pages.length);
      setBusy(true);
      const entries = [];
      for (const [groupIndex, group] of groups.entries()) {
        const results = {}, errors = [];
        for (const index of scannable) {
          setStatus(`Đang đọc phiếu ${groupIndex + 1}/${groups.length}, trang ${index + 1}.`);
          try { results[index] = await readFile(group[index], pages[index], index); }
          catch (error) { errors.push(`Trang ${index + 1} (${group[index].name}): ${error.message}`); }
        }
        entries.push({ results, errors, name: group[0].name });
      }
      setBatch(entries);
      setBatchIndex(0);
      loadBatchEntry(entries[0]);
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
    }
  }

  function nextSheet() {
    if (batchIndex + 1 < batch.length) {
      if (!saved && !window.confirm('Bỏ qua phiếu này và chuyển sang phiếu tiếp theo?')) return;
      setBatchIndex(batchIndex + 1);
      loadBatchEntry(batch[batchIndex + 1]);
      return;
    }
    setBatch([]);
    loadBatchEntry({ results: {}, errors: [] });
    setStatus('');
  }

  async function scan(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busy || saving || saved || pageIndex === undefined) return;
    setBusy(true);
    setStatus('');
    try {
      const data = await readFile(file, pages[pageIndex], pageIndex);
      if (scans[pageIndex]) {
        setWrittenRevision(value => value + 1);
        setManual(previous => {
          const next = { ...previous };
          for (const field of data.handwriting) delete next[field.questionId];
          return next;
        });
      }
      if (pageIndex === 0) setIdentityImage(data.identity);
      setWrittenPages(previous => ({ ...previous, [pageIndex]: data.handwriting }));
      setScans(previous => ({ ...previous, [pageIndex]: data.parts }));
      setEdits(previous => {
        const next = { ...previous };
        for (const part of data.parts) delete next[JSON.stringify([part.questionId, part.partId ?? null])];
        return next;
      });
      setStatus(`Đã đọc ảnh trang ${pageIndex + 1}.`);
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function suggestIdentity() {
    setIdentityBusy(true);
    setSaveError('');
    try {
      const fields = await readIdentity(identityImage);
      if (fields.name) setName(value => value || fields.name);
      if (fields.code) setCode(value => value || fields.code);
      if (!fields.name && !fields.code) setSaveError('Không đọc rõ họ tên và số báo danh. Thầy cô có thể nhập tay.');
    } catch {
      setSaveError('Không đọc được thông tin bằng Gemini. Thầy cô có thể nhập tay.');
    } finally {
      setIdentityBusy(false);
    }
  }

  async function save() {
    if (!canSave) return;
    setSaving(true);
    setSaveError('');
    guestId.current ||= `guest-${crypto.randomUUID()}`;
    submittedAt.current ||= new Date().toISOString();
    try {
      const answers = {};
      for (const part of parts) {
        if (part.partId == null) answers[part.questionId] = canonical(part.selected);
        else (answers[part.questionId] ||= {})[part.partId] = ['T', 'F'][part.selected[0]] || '';
      }
      await onSave(assignment.id, matches[0]?.id, {
        name, code, answers, manual, guestId: guestId.current, submittedAt: submittedAt.current,
      });
      setSaved(true);
    } catch (error) {
      setSaveError(error.message || 'Không lưu được điểm.');
    } finally {
      setSaving(false);
    }
  }

  function editPart(part, index) {
    const key = JSON.stringify([part.questionId, part.partId ?? null]);
    const multiple = exam.questions.find(q => q.id === part.questionId)?.multiple;
    const next = index === null ? [] : multiple
      ? (part.selected.includes(index) ? part.selected.filter(value => value !== index) : [...part.selected, index])
      : [index];
    setEdits(previous => ({ ...previous, [key]: next }));
  }

  return (
    <dialog ref={dialog} aria-labelledby="paper-grading-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      className="m-auto max-h-[92dvh] w-[min(95vw,48rem)] rounded-2xl border border-slate-200 p-0 shadow-xl backdrop:bg-slate-900/60">
      <div className="space-y-4 p-5">
        <header className="flex items-start justify-between gap-3">
          <div>
            <h2 id="paper-grading-title" className="text-lg font-bold">Chấm bài từ phiếu</h2>
            <p className="text-sm text-slate-600">{exam.title}</p>
          </div>
          <button type="button" aria-label="Đóng chấm bài" onClick={onClose} className="rounded-lg p-2 hover:bg-slate-100"><X className="size-5" /></button>
        </header>
        {scannable.length ? <>
          <p className="text-sm text-slate-700">Dùng phiếu của đề này. Chọn đúng số trang trên phiếu, chụp thẳng và lấy đủ bốn dấu vuông ở góc. Ảnh được xử lý trên thiết bị.</p>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm font-semibold">
              Trang trên phiếu
              <select disabled={busy || saving || saved} value={pageIndex} onChange={event => setPageIndex(Number(event.target.value))}
                className="rounded-lg border border-slate-300 p-2">
                {scannable.map(index => <option key={index} value={index}>{index + 1}/{pages.length}{scans[index] ? ' · Đã đọc' : ''}</option>)}
              </select>
            </label>
            <label className="relative inline-flex cursor-pointer items-center gap-2 rounded-lg bg-blue-700 px-3 py-2 text-sm font-bold text-white focus-within:ring-2 focus-within:ring-blue-500">
              <FileUp className="size-4" /> Tải ảnh phiếu
              <input type="file" accept="image/*" disabled={busy || saving || saved} onChange={scan} className="sr-only" />
            </label>
            <label className="relative inline-flex cursor-pointer items-center gap-2 rounded-lg border border-blue-200 px-3 py-2 text-sm font-bold text-blue-800 focus-within:ring-2 focus-within:ring-blue-500">
              <Camera className="size-4" /> Chụp phiếu
              <input type="file" accept="image/*" capture="environment" disabled={busy || saving || saved} onChange={scan} className="sr-only" />
            </label>
          </div>
          <div className="space-y-1">
            <label className="relative inline-flex cursor-pointer items-center gap-2 rounded-lg border border-blue-200 px-3 py-2 text-sm font-bold text-blue-800 focus-within:ring-2 focus-within:ring-blue-500">
              <FileUp className="size-4" /> Quét nhiều phiếu
              <input type="file" accept="image/*" multiple disabled={busy || saving || identityBusy} onChange={scanBatch} className="sr-only" />
            </label>
            <p className="text-xs text-slate-600">Chọn {pages.length} ảnh cho mỗi phiếu. Ảnh được ghép theo tên tệp, chẳng hạn 01-1.jpg, 01-2.jpg rồi 02-1.jpg. Duyệt và lưu từng phiếu sau khi đọc.</p>
          </div>
          {batch.length > 0 && <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold">Phiếu {batchIndex + 1}/{batch.length} · {batch[batchIndex].name}</p>
            {!scannedCount && <button type="button" onClick={nextSheet} className="text-sm text-blue-800 underline">Bỏ qua phiếu lỗi</button>}
          </div>}
          <p role="status" className="text-sm text-slate-700">{status || (busy ? 'Đang đọc ảnh phiếu…' : '')}</p>
        </> : <p className="text-sm text-slate-700">Đề này chưa có câu khoanh để chấm từ ảnh.</p>}
        {scannedCount > 0 && <>
          <div className="rounded-xl bg-blue-50 p-3">
            <p className="font-bold text-blue-950">Điểm câu khoanh đã đọc: {result.points.toLocaleString('vi-VN')} / {result.max.toLocaleString('vi-VN')}</p>
            <p className="text-sm text-blue-900">{choicePages.filter(i => scans[i]).length}/{choicePages.length} trang có câu khoanh{reviews ? ` · ${reviews} ý cần xem lại` : ''}</p>
          </div>
          <p className="text-xs text-slate-600">Bấm vào ký hiệu để sửa kết quả nhận diện.</p>
          <ul className="divide-y divide-slate-200">
            {result.scored.map(part => <li key={JSON.stringify([part.questionId, part.partId ?? null])} className="flex flex-wrap items-center gap-2 py-2">
              <strong className="min-w-20 text-sm">{questionLabel(prefix, part)}</strong>
              {part.options.map(option => <button key={option.index} type="button" aria-pressed={part.selected.includes(option.index)}
                disabled={saving || saved}
                onClick={() => editPart(part, option.index)}
                className={`min-w-8 rounded-md border px-2 py-1 text-sm ${part.selected.includes(option.index) ? 'border-blue-700 bg-blue-100 font-bold' : 'border-slate-200'}`}>
                {option.text}
              </button>)}
              {(part.selected.length > 0 || part.unclear) && <button type="button" disabled={saving || saved} onClick={() => editPart(part, null)}
                className="text-xs font-semibold text-slate-600 underline">Bỏ trống</button>}
              <span className={`ml-auto text-xs font-semibold ${part.review || part.missingKey ? 'text-amber-800' : part.correct ? 'text-emerald-800' : 'text-slate-600'}`}>
                {part.missingKey ? 'Thiếu đáp án' : part.review ? 'Cần xem lại' : part.correct ? 'Đúng' : part.selected.length ? 'Sai' : 'Bỏ trống'}
              </span>
            </li>)}
          </ul>
          <PaperWrittenReview key={writtenRevision} exam={exam} fields={Object.values(writtenPages).flat()}
            prefix={prefix} askGemini={askGemini} disabled={busy || saving || saved}
            onApprove={(id, value) => setManual(previous => ({ ...previous, [id]: value }))}
            onEdit={id => setManual(previous => ({ ...previous, [id]: '' }))} />
          <fieldset disabled={saving || saved} className="space-y-3 rounded-xl border border-slate-200 p-3">
            <legend className="px-1 font-bold">Ghi vào bảng điểm</legend>
            {assignments.length ? <label className="block text-sm font-semibold">Đợt giao bài
              <select value={assignmentId} onChange={e => setAssignmentId(e.target.value)} className="mt-1 block w-full rounded-lg border p-2">
                {assignments.map(item => <option key={item.id} value={item.id}>
                  {item.className || 'Tất cả'} · {(item.createdAt || '').slice(0, 10)} · {item.shareCode || item.id}
                </option>)}
              </select>
            </label> : <p className="text-sm text-amber-800">Hãy giao bài cho đề này để có bảng điểm lưu kết quả.</p>}
            {identityImage && readIdentity && <button type="button" disabled={identityBusy} onClick={suggestIdentity}
              className="rounded-lg border border-blue-200 px-3 py-2 text-sm font-semibold text-blue-800">
              {identityBusy ? 'Đang đọc thông tin…' : 'Đọc tên và số báo danh bằng Gemini'}
            </button>}
            {identityImage && readIdentity && <p className="text-xs text-slate-600">Khi bấm nút, Gemini chỉ nhận vùng thông tin ở đầu phiếu.</p>}
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="text-sm font-semibold">Họ tên trên phiếu
                <input value={name} maxLength={120} onChange={e => setName(e.target.value)} className="mt-1 block w-full rounded-lg border p-2" />
              </label>
              <label className="text-sm font-semibold">Số báo danh / Mã học sinh
                <input value={code} maxLength={48} onChange={e => setCode(e.target.value)} className="mt-1 block w-full rounded-lg border p-2" />
              </label>
            </div>
            {assignment && <p className="text-sm text-slate-700">{matches.length === 1
              ? `Gắn vào tài khoản ${matches[0].fullName} (${matches[0].studentCode}).`
              : matches.length > 1 ? 'Có nhiều tài khoản cùng mã. Hãy kiểm tra số báo danh.'
                : 'Sẽ lưu là học sinh tự do.'}</p>}
            {manualQuestions.length > 0 && <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold">Điểm phần chấm tay</p>
                <button type="button" onClick={() => setManual(previous => Object.fromEntries(
                  manualQuestions.map(q => [q.id, String(previous[q.id] ?? '').trim() ? previous[q.id] : '0'])
                ))} className="text-xs font-semibold text-blue-800 underline">Điền 0 vào ô còn trống</button>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {manualQuestions.map(q => <label key={q.id} className="text-sm">
                  {prefix}{pages.flat().find(row => row.questionId === q.id)?.number} / {q.points}đ
                  <input type="number" min="0" max={q.points} step="0.01" value={manual[q.id] ?? ''}
                    onChange={e => setManual(previous => ({ ...previous, [q.id]: e.target.value }))}
                    className="block w-full rounded-lg border p-1.5" />
                </label>)}
              </div>
            </div>}
            {!saved && <p className="text-xs text-slate-600">Đọc đủ trang có câu khoanh, rà lại những ý được đánh dấu và nhập điểm phần chấm tay trước khi lưu.</p>}
          </fieldset>
          {saveError && <p role="alert" className="text-sm text-red-700">{saveError}</p>}
          {saved ? <div className="flex flex-wrap items-center gap-3">
            <p role="status" className="font-semibold text-emerald-800">Đã lưu vào bảng điểm.</p>
            <button type="button" onClick={() => onReport(assignmentId)} className="rounded-lg border px-3 py-2 text-sm font-semibold">Mở bảng điểm</button>
          </div> : <button type="button" disabled={!canSave} onClick={save}
            className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">
            {saving ? 'Đang lưu…' : 'Lưu vào bảng điểm'}
          </button>}
          <button type="button" onClick={nextSheet} disabled={busy || saving || identityBusy}
            className="ml-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">
            {batchIndex + 1 < batch.length ? 'Phiếu tiếp theo' : 'Chấm phiếu khác'}
          </button>
        </>}
      </div>
    </dialog>
  );
}
