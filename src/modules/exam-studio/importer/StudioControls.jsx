import React from 'react';
import { Check } from 'lucide-react';
import { BlockSelect } from './ReviewBlocks.jsx';
import { useCardDrag } from './DragSupport.jsx';
import { handleFormatKeyDown, hasInlineFormatting, sanitizeFormattedHtml } from './richText.js';

export function StudioMeta({doc,change,folders}) {
  const edit=(field,value)=>change({...doc,[field]:value});
  return <div className="studio-meta grid grid-cols-2 gap-2 text-xs rounded-xl bg-white border p-3">
    {[['description','Mô tả']].map(([k,l])=>
      <label key={k}>{l}<input type={k==='duration'?'number':'text'} min={1} value={doc[k] ?? ''} onChange={e=>edit(k,e.target.value)}/></label>)}
    <label className="col-span-2">Thư mục lưu đề
      <select value={doc.folderId || ''} onChange={e=>edit('folderId',e.target.value)}>
        <option value="">Đề cá nhân</option>
        {folders.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
    </label>
  </div>;
}

export function StudioActions({busy,save,preview,publish,leave}) {
  return <div className="studio-actions flex flex-wrap items-center gap-2 text-xs font-bold">
    <button type="button" disabled={busy} onClick={leave}>← Quay lại</button>
    <button type="button" disabled={busy} onClick={save}>Lưu bản nháp</button>
    <button type="button" disabled={busy} onClick={preview}>Xác nhận &amp; Xem trước</button>
    <button type="button" disabled={busy} onClick={publish}>Lưu vào kho đề</button>
  </div>;
}

export function ExitDialog({stay,save,discard}) {
  return <div className="fixed inset-0 z-[130] bg-slate-950/50 grid place-items-center p-4">
    <div role="dialog" aria-modal="true" aria-label="Rời Exam Studio" className="rounded-xl p-5 bg-white shadow-xl space-y-4">
      <h2 className="font-bold">Lưu thay đổi trước khi rời Exam Studio?</h2>
      <div className="studio-actions flex flex-wrap gap-2 text-sm">
        <button type="button" onClick={discard}>Rời trang không lưu</button>
        <button type="button" onClick={stay}>Tiếp tục chỉnh sửa</button>
        <button type="button" onClick={save}>Lưu và rời trang</button>
      </div>
    </div>
  </div>;
}

function DraggableStatementRow({ q, st, index, patch, change }) {
  const { props, dragClass } = useCardDrag({
    kind: 'statements',
    parent: q.id,
    id: st.id,
    change,
  });
  const edit = (data) => patch({ statements: q.statements.map((s) => (s.id === st.id ? { ...s, ...data } : s)) });

  return (
    <div {...props} className={`studio-draggable-card rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2 ${dragClass}`}>
      <div className="studio-drag-header flex items-center gap-2">
        <span className="text-[11px] font-bold text-slate-500 select-none">⋮⋮ Ý {index + 1}</span>
        <input
          className="flex-1 border border-slate-200 rounded-lg px-2.5 py-1.5 text-sm bg-white"
          placeholder={`Nội dung nhận định ${index + 1}...`}
          value={st.text || ''}
          onKeyDown={(e) => handleFormatKeyDown(e, st.text || '', (val) => edit({ text: val }))}
          onChange={(e) => edit({ text: e.target.value })}
        />
        <button
          type="button"
          onClick={() => patch({ statements: q.statements.filter((s) => s.id !== st.id) })}
          className="text-xs font-semibold text-red-600 hover:underline shrink-0"
        >
          Xóa ý
        </button>
      </div>
      {st.imageUrl && (
        <img className="max-h-28 w-auto object-contain rounded-lg border bg-white p-1" src={st.imageUrl} alt={`Nhận định ${index + 1}`} />
      )}
      <div className="studio-tf-choices" role="group" aria-label={`Đáp án nhận định ${index + 1}`}>
        {['T', 'F'].map((val) => {
          const active = String(st.answer || '').toUpperCase() === val;
          return (
            <button
              key={val}
              type="button"
              data-part={st.id}
              data-choice={val}
              aria-pressed={active}
              onClick={() => edit({ answer: val })}
              className="studio-tf-btn"
            >
              {active && <Check className="w-4 h-4" aria-hidden="true" />}
              <span>{val === 'T' ? 'True' : 'False'}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Khối câu hỏi True/False nhiều nhận định & sửa lỗi sai (không còn thanh công cụ Đậm/Nghiêng/Gạch chân hay khung ảnh trùng lặp)
export function QuestionTypeExtras({ q, patch, change }) {
  return (
    <div className="space-y-2">
      {q.type === 'true_false' && (q.statements || []).length > 0 && (
        <div className="space-y-2">
          {q.statements.map((st, index) => (
            <DraggableStatementRow key={st.id} q={q} st={st} index={index} patch={patch} change={change} />
          ))}
        </div>
      )}
      {q.type === 'true_false' && (
        <button
          type="button"
          onClick={() =>
            patch({
              statements: [
                ...(q.statements?.length ? q.statements : [{ id: crypto.randomUUID(), text: q.prompt || '', answer: q.answer || '' }]),
                { id: crypto.randomUUID(), text: '', answer: '' },
              ],
              prompt: q.statements?.length ? q.prompt : '',
            })
          }
          className="text-xs font-semibold text-blue-700 hover:underline"
        >
          + Thêm nhận định True/False
        </button>
      )}
      {q.type === 'error_correction' && (
        <input
          data-field="fix"
          placeholder="Sửa thành..."
          value={q.correctionText || ''}
          onChange={(e) => patch({ correctionText: e.target.value })}
          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
        />
      )}
    </div>
  );
}

// Phần cuối khung câu hỏi (mặc định thu gọn): Lời giải, Audio Script, Ngữ liệu riêng
export function QuestionSupplementary({ q, patch, onMoveBlock }) {
  const hasExtra = Boolean(q.explanation || q.explanationImageUrl || q.audioScript || q.passage);
  return (
    <details className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-xs text-slate-700">
      <summary className="cursor-pointer font-semibold text-slate-700 select-none flex items-center justify-between gap-2">
        <span>
          Lời giải và nội dung bổ sung
          {hasExtra && <span className="ml-1.5 inline-block w-2 h-2 rounded-full bg-blue-500 align-middle" title="Đã có nội dung bổ sung" />}
        </span>
      </summary>
      <div className="mt-2.5 space-y-2.5">
        <label className="block space-y-1">
          <span className="font-semibold text-slate-600">Lời giải / Giải thích (Ctrl+B / Ctrl+I / Ctrl+U)</span>
          <textarea
            rows={2}
            className="w-full p-2 border border-slate-200 rounded-lg bg-white text-xs"
            placeholder="Nhập giải thích đáp án..."
            value={q.explanation || ''}
            onKeyDown={(e) => handleFormatKeyDown(e, q.explanation || '', (val) => patch({ explanation: val }))}
            onChange={(e) => patch({ explanation: e.target.value })}
          />
          {hasInlineFormatting(q.explanation) && (
            <div
              className="px-2 py-1 rounded bg-white border border-slate-200 text-xs text-slate-700 whitespace-pre-wrap"
              dangerouslySetInnerHTML={{ __html: sanitizeFormattedHtml(q.explanation) }}
            />
          )}
        </label>
        {q.explanationImageUrl && (
          <img className="max-h-36 rounded border bg-white" src={q.explanationImageUrl} alt="Ảnh lời giải" />
        )}
        <label className="block space-y-1">
          <span className="font-semibold text-slate-600">Audio Script (Kịch bản nghe)</span>
          <textarea
            rows={2}
            className="w-full p-2 border border-slate-200 rounded-lg bg-white text-xs"
            placeholder="Nội dung bài nghe cho câu này (chỉ giáo viên thấy)..."
            value={q.audioScript || ''}
            onChange={(e) => patch({ audioScript: e.target.value })}
          />
        </label>
        <label className="block space-y-1">
          <span className="font-semibold text-slate-600">Ngữ liệu riêng (nếu có)</span>
          <textarea
            rows={2}
            className="w-full p-2 border border-slate-200 rounded-lg bg-white text-xs"
            placeholder="Đoạn văn / ngữ liệu riêng của câu..."
            value={q.passage || ''}
            onChange={(e) => patch({ passage: e.target.value })}
          />
        </label>
        {onMoveBlock && (
          <div className="flex items-center gap-2 pt-1 border-t border-slate-200/70">
            <span className="text-[11px] text-slate-500">Chuyển loại khối:</span>
            <BlockSelect kind="question" change={onMoveBlock} />
          </div>
        )}
      </div>
    </details>
  );
}
