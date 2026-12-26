import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Printer, X } from 'lucide-react';
import { renderAnswerSheet } from './answerSheet.js';

export default function AnswerSheetDialog({ exam, onClose }) {
  const dialog = useRef(null);
  const preview = useRef(null);
  const [code, setCode] = useState('');
  const [loadedHtml, setLoadedHtml] = useState(null);
  const html = useMemo(() => renderAnswerSheet(exam, code), [exam, code]);

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  function print() {
    const frame = preview.current?.contentWindow;
    if (!frame) return;
    frame.focus();
    frame.print();
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="answer-sheet-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      className="m-auto max-h-[95dvh] w-[min(96vw,56rem)] overflow-hidden rounded-2xl border border-slate-200 p-0 shadow-xl backdrop:bg-slate-900/60"
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-4">
        <h2 id="answer-sheet-title" className="mr-auto font-bold text-slate-900">Phiếu trả lời học sinh</h2>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          Mã đề
          <input value={code} maxLength={24} onChange={event => setCode(event.target.value)}
            className="w-24 rounded-lg border border-slate-300 px-2 py-1.5" placeholder="Tùy chọn" />
        </label>
        <button type="button" disabled={loadedHtml !== html} onClick={print}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">
          <Printer className="size-4" /> In / Lưu PDF
        </button>
        <button type="button" aria-label="Đóng phiếu trả lời" onClick={onClose}
          className="rounded-lg p-2 hover:bg-slate-100">
          <X className="size-5" />
        </button>
      </div>
      <p className="px-4 py-2 text-xs text-slate-600">Dùng cùng thứ tự câu và lựa chọn của đề trong Kho đề. Khi in, chọn khổ A4 và tắt đầu trang, chân trang của trình duyệt.</p>
      <iframe ref={preview} title="Xem trước phiếu trả lời A4" srcDoc={html}
        sandbox="allow-same-origin allow-modals" onLoad={() => setLoadedHtml(html)}
        className="block h-[min(65dvh,46rem)] w-full bg-slate-200" />
    </dialog>
  );
}
