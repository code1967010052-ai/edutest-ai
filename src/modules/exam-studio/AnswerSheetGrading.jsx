import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, FileUp, X } from 'lucide-react';
import { answerSheetPrefix, buildAnswerSheet } from './answerSheet.js';
import { scanAnswerSheetPage, scoreScannedParts } from './answerSheetScan.js';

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

export default function AnswerSheetGrading({ exam, onClose }) {
  const dialog = useRef(null);
  const pages = useMemo(() => buildAnswerSheet(exam), [exam]);
  const scannable = pages.flatMap((rows, index) => rows.some(row => row.kind === 'choice') ? [index] : []);
  const [pageIndex, setPageIndex] = useState(scannable[0]);
  const [scans, setScans] = useState({});
  const [edits, setEdits] = useState({});
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const prefix = answerSheetPrefix(exam);
  const parts = mergeScannedPages(scans).map(part => {
    const edit = edits[JSON.stringify([part.questionId, part.partId ?? null])];
    return edit ? { ...part, selected: edit, unclear: false } : part;
  });
  const result = scoreScannedParts(exam, parts);
  const reviews = result.scored.filter(part => part.review || part.missingKey).length;
  const scannedCount = Object.keys(scans).length;

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  async function scan(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busy || pageIndex === undefined) return;
    setBusy(true);
    setStatus('');
    try {
      let pixels;
      try { pixels = await imagePixels(file); }
      catch { throw new Error('Không đọc được ảnh này. Hãy thử ảnh JPG hoặc PNG.'); }
      if (Math.min(pixels.width, pixels.height) < 450) throw new Error('Ảnh quá nhỏ. Hãy chụp rõ toàn bộ trang.');
      const detected = scanAnswerSheetPage(pixels, pages[pageIndex], pageIndex);
      setScans(previous => ({ ...previous, [pageIndex]: detected }));
      setEdits(previous => {
        const next = { ...previous };
        for (const part of detected) delete next[JSON.stringify([part.questionId, part.partId ?? null])];
        return next;
      });
      setStatus(`Đã đọc ảnh trang ${pageIndex + 1}.`);
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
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
              <select disabled={busy} value={pageIndex} onChange={event => setPageIndex(Number(event.target.value))}
                className="rounded-lg border border-slate-300 p-2">
                {scannable.map(index => <option key={index} value={index}>{index + 1}/{pages.length}{scans[index] ? ' · Đã đọc' : ''}</option>)}
              </select>
            </label>
            <label className="relative inline-flex cursor-pointer items-center gap-2 rounded-lg bg-blue-700 px-3 py-2 text-sm font-bold text-white focus-within:ring-2 focus-within:ring-blue-500">
              <FileUp className="size-4" /> Tải ảnh phiếu
              <input type="file" accept="image/*" disabled={busy} onChange={scan} className="sr-only" />
            </label>
            <label className="relative inline-flex cursor-pointer items-center gap-2 rounded-lg border border-blue-200 px-3 py-2 text-sm font-bold text-blue-800 focus-within:ring-2 focus-within:ring-blue-500">
              <Camera className="size-4" /> Chụp phiếu
              <input type="file" accept="image/*" capture="environment" disabled={busy} onChange={scan} className="sr-only" />
            </label>
          </div>
          <p role="status" className="text-sm text-slate-700">{busy ? 'Đang đọc các lựa chọn khoanh…' : status}</p>
        </> : <p className="text-sm text-slate-700">Đề này chưa có câu khoanh để chấm từ ảnh.</p>}
        {scannedCount > 0 && <>
          <div className="rounded-xl bg-blue-50 p-3">
            <p className="font-bold text-blue-950">Điểm câu khoanh đã đọc: {result.points.toLocaleString('vi-VN')} / {result.max.toLocaleString('vi-VN')}</p>
            <p className="text-sm text-blue-900">{scannedCount}/{scannable.length} trang có câu khoanh{reviews ? ` · ${reviews} ý cần xem lại` : ''}</p>
          </div>
          <p className="text-xs text-slate-600">Bấm vào ký hiệu để sửa kết quả nhận diện. Nối cặp và câu viết được chấm riêng. Kết quả ở đây chưa ghi vào bảng điểm.</p>
          <ul className="divide-y divide-slate-200">
            {result.scored.map(part => <li key={JSON.stringify([part.questionId, part.partId ?? null])} className="flex flex-wrap items-center gap-2 py-2">
              <strong className="min-w-20 text-sm">{questionLabel(prefix, part)}</strong>
              {part.options.map(option => <button key={option.index} type="button" aria-pressed={part.selected.includes(option.index)}
                onClick={() => editPart(part, option.index)}
                className={`min-w-8 rounded-md border px-2 py-1 text-sm ${part.selected.includes(option.index) ? 'border-blue-700 bg-blue-100 font-bold' : 'border-slate-200'}`}>
                {option.text}
              </button>)}
              {(part.selected.length > 0 || part.unclear) && <button type="button" onClick={() => editPart(part, null)}
                className="text-xs font-semibold text-slate-600 underline">Bỏ trống</button>}
              <span className={`ml-auto text-xs font-semibold ${part.review || part.missingKey ? 'text-amber-800' : part.correct ? 'text-emerald-800' : 'text-slate-600'}`}>
                {part.missingKey ? 'Thiếu đáp án' : part.review ? 'Cần xem lại' : part.correct ? 'Đúng' : part.selected.length ? 'Sai' : 'Bỏ trống'}
              </span>
            </li>)}
          </ul>
          <button type="button" onClick={() => {
            setScans({}); setEdits({}); setPageIndex(scannable[0]); setStatus('');
          }} disabled={busy} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">Chấm phiếu khác</button>
        </>}
      </div>
    </dialog>
  );
}
