import React from 'react';
import { Check, Eye, Info, Save, Send, User } from 'lucide-react';
import { useCardDrag } from './DragSupport.jsx';
import { handleFormatKeyDown, hasInlineFormatting, sanitizeFormattedHtml } from './richText.js';

export function StudioMeta({doc,change,folders}) {
  const edit=(field,value)=>change({...doc,[field]:value});
  return <>
    <details className="rounded-lg bg-white">
      <summary><Info size={15} aria-hidden="true"/> Mô tả</summary>
      <textarea aria-label="Mô tả đề" rows={2} className="mt-2 w-full rounded-lg border border-slate-200 p-2"
        value={doc.description || ''} onChange={e=>edit('description',e.target.value)}/>
    </details>
    <label className="studio-folder-control teacher-outline">
      <User size={15} aria-hidden="true"/>
      <select aria-label="Thư mục lưu đề" value={doc.folderId || ''} onChange={e=>edit('folderId',e.target.value)}>
        <option value="">Đề cá nhân</option>
        {folders.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
    </label>
  </>;
}

export function StudioActions({busy,save,preview,publish,editingLive}) {
  return <div className="studio-actions flex flex-wrap items-center gap-2 text-xs font-bold">
    {!editingLive&&<button type="button" disabled={busy} onClick={save}><Save size={15} aria-hidden="true"/>Lưu bản nháp</button>}
    <button type="button" disabled={busy} onClick={preview}><Eye size={15} aria-hidden="true"/>Xem trước</button>
    <button type="button" disabled={busy} onClick={publish}><Send size={15} aria-hidden="true"/> {editingLive?'Lưu thay đổi':'Lưu và Xuất bản'}</button>
  </div>;
}

export function ExitDialog({stay,save,discard,busy,error}) {
  return <div className="fixed inset-0 z-[130] bg-slate-950/50 grid place-items-center p-4">
    <div role="dialog" aria-modal="true" aria-labelledby="studio-exit-title" onKeyDown={e => { if (e.key === "Escape" && !busy) stay(); }} className="rounded-xl p-5 bg-white shadow-xl space-y-4">
      <h2 id="studio-exit-title" className="font-bold">Đề chưa thiết kế xong. Bạn có muốn lưu không?</h2>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="studio-actions flex flex-wrap gap-2 text-sm">
        <button type="button" autoFocus disabled={busy} onClick={save}>Có, lưu bản nháp</button>
        <button type="button" disabled={busy} onClick={discard}>Không, thoát</button>
      </div>
    </div>
  </div>;
}

function DraggableStatementRow({ q, st, index, patch, change, mediaList }) {
  const { props, dragClass } = useCardDrag({
    kind: 'statements',
    parent: q.id,
    id: st.id,
    change,
  });
  const edit = (data) => patch({ statements: q.statements.map((s) => (s.id === st.id ? { ...s, ...data } : s)) });
  const remaining = q.statements.filter(s => s.id !== st.id);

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
          onClick={() => patch({statements:remaining, ...(remaining.length && remaining.every(s=>s.isExample)
            ? {isExample:true,showBinaryExample:true} : {})})}
          className="text-xs font-semibold text-red-600 hover:underline shrink-0"
        >
          Xóa ý
        </button>
      </div>
      {st.imageUrl && (
        <img className="max-h-28 w-auto object-contain rounded-lg border bg-white p-1" src={st.imageUrl} alt={`Nhận định ${index + 1}`} />
      )}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {!q.isExample && q.statements.length > 1 && <label className="inline-flex items-center gap-1 font-semibold">
          <input type="checkbox" checked={Boolean(st.isExample)}
            disabled={!st.isExample && !remaining.some(s=>!s.isExample)}
            onChange={event => edit({isExample:event.target.checked})}/> Ý mẫu (0 điểm)
        </label>}
        {mediaList.length > 0 && <select aria-label={'Chọn ảnh từ tài liệu gốc cho nhận định ' + (index + 1)}
          value={mediaList.find(image => image.dataUrl === st.imageUrl)?.id || ''}
          onChange={event => edit({imageUrl:mediaList.find(image => image.id === event.target.value)?.dataUrl || ''})}
          className="max-w-full rounded border border-slate-200 bg-white px-2 py-1">
          <option value="">Ảnh từ tài liệu gốc…</option>
          {mediaList.map((image, position) => <option key={image.id} value={image.id}>{position+1}. {image.name}</option>)}
        </select>}
        {st.imageUrl && <button type="button" className="font-semibold text-red-700" onClick={() => edit({imageUrl:''})}>Gỡ ảnh</button>}
      </div>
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
              <span>{q.binaryStyle === 'tick' ? (val === 'T' ? '✓' : '✗') : (val === 'T' ? 'True' : 'False')}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Khối câu hỏi True/False nhiều nhận định & sửa lỗi sai (không còn thanh công cụ Đậm/Nghiêng/Gạch chân hay khung ảnh trùng lặp)
export function QuestionTypeExtras({ q, patch, change, mediaList = [] }) {
  return (
    <div className="space-y-2">
      {q.type === 'true_false' && (q.statements || []).length > 0 && (
        <div className="space-y-2">
          {q.statements.map((st, index) => (
            <DraggableStatementRow key={st.id} q={q} st={st} index={index} patch={patch} change={change} mediaList={mediaList} />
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
        <AnswerVariants
          primaryField={{'data-field':'fix'}}
          placeholder="Sửa thành..."
          label="Cách sửa đúng"
          value={String(q.correctionText ?? '')}
          onChange={correctionText => patch({ correctionText })}
        />
      )}
    </div>
  );
}

export function AnswerVariants({value, onChange, label, placeholder, primaryField}) {
  const answers = value.split('|');
  return <div className="space-y-2 text-xs">
    {answers.map((answer, index) => {
      const name = index === 0 ? label : 'Đáp án khác ' + index;
      const edit = text => onChange(answers.map((item, position) => position === index ? text : item).join('|'));
      return <div key={index} className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-slate-600">{name}</span>
        <input type="text" aria-label={name} {...(index === 0 ? primaryField : {})}
          value={answer} placeholder={index === 0 ? placeholder : 'Nhập một đáp án cũng được chấp nhận'}
          onChange={event => edit(event.target.value)}
          onKeyDown={event => handleFormatKeyDown(event, answer, edit)}
          className="min-w-[150px] flex-1 rounded-lg border border-emerald-300 bg-emerald-50/30 px-2.5 py-1.5 font-semibold" />
        {index > 0 && <button type="button" aria-label={'Bỏ đáp án khác ' + index}
          onClick={() => onChange(answers.filter((_, position) => position !== index).join('|'))}
          className="rounded-lg border border-red-200 bg-white px-2 py-1.5 font-semibold text-red-700">Bỏ</button>}
      </div>;
    })}
    <button type="button" className="font-semibold text-blue-700 hover:underline"
      onClick={() => onChange(value + '|')}>+ Thêm đáp án khác</button>
  </div>;
}

// Phần cuối khung câu hỏi (mặc định thu gọn): CHỈ giữ Lời giải/Giải thích và Audio Script
// Dữ liệu ngữ liệu (q.passage) của các đề cũ vẫn được bảo toàn trong dữ liệu, không hiển thị thừa trên giao diện chính
export function QuestionSupplementary({ q, patch }) {
  const hasExtra = Boolean(q.workedSolution || q.explanation || q.explanationImageUrl || q.audioScript);
  return (
    <details className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-xs text-slate-700">
      <summary className="cursor-pointer font-semibold text-slate-700 select-none flex items-center justify-between gap-2">
        <span>
          Lời giải{q.pdfQuestion&&q.explanationImageUrl?' · Xem ảnh từ PDF':''}
          {hasExtra && <span className="ml-1.5 inline-block w-2 h-2 rounded-full bg-blue-500 align-middle" title="Đã có nội dung bổ sung" />}
        </span>
      </summary>
      <div className="mt-2.5 space-y-2.5">
        <label className="block space-y-1">
          <span className="font-semibold text-slate-600">Lời giải</span>
          <textarea rows={2} className="w-full p-2 border border-slate-200 rounded-lg bg-white text-xs"
            placeholder="Nhập các bước làm bài..."
            value={q.workedSolution || ''} onChange={e=>patch({workedSolution:e.target.value})}/>
        </label>
        <label className="block space-y-1">
          <span className="font-semibold text-slate-600">Giải thích đáp án (Ctrl+B / Ctrl+I / Ctrl+U)</span>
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
          <div>
            <img className={q.pdfQuestion?'w-full rounded border bg-white':'max-h-36 rounded border bg-white'} src={q.explanationImageUrl} alt="Ảnh lời giải" />
            {q.pdfQuestion&&<button type="button" className="text-red-700" onClick={()=>patch({explanationImageUrl:''})}>Xóa ảnh lời giải</button>}
          </div>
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
      </div>
    </details>
  );
}
