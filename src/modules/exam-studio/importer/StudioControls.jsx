import React from 'react';
import {OrderTools} from './OrderTools.jsx';

export function StudioMeta({doc,change,folders}) {
  const edit=(field,value)=>change({...doc,[field]:value});
  return <div className="studio-meta grid grid-cols-2 gap-2 text-xs rounded-xl bg-white border p-3">
    {[['grade','Khối lớp'],['subject','Môn học'],['duration','Thời gian (phút)'],['description','Mô tả']].map(([k,l])=>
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

export function PromptTools({q,patch,change,media}) {
  const format=(e,tag)=>{
    const input=e.currentTarget.closest('[data-question]').querySelector('[data-prompt]');
    const {selectionStart:a,selectionEnd:b,value:s}=input;
    if(!tag) patch({prompt:s.replace(/<\/?(?:u|b|i)>/gi,'')});
    else if(b>a) patch({prompt:s.slice(0,a)+'<'+tag+'>'+s.slice(a,b)+'</'+tag+'>'+s.slice(b)});
    input.focus();
  };
  return <div className="text-xs space-y-2">
    <div className="flex items-center flex-wrap gap-2 text-blue-700">
      {[['b','Đậm'],['i','Nghiêng'],['u','Gạch chân'],['','Xóa định dạng']].map(([tag,label])=>
        <button type="button" key={label} onMouseDown={e=>e.preventDefault()} onClick={e=>format(e,tag)}>{label}</button>)}
    </div>
    {q.mediaIds?.map((id,index)=><OrderTools key={id} kind="mediaIds" parent={q.id} items={q.mediaIds} index={index} change={change}>
      <img src={media[id]?.dataUrl} alt={'Hình '+(index+1)} className="h-9"/>
      <button type="button" onClick={()=>patch({mediaIds:q.mediaIds.filter(x=>x!==id)})}>Gỡ ảnh</button>
    </OrderTools>)}
    {!q.mediaIds?.length && <OrderTools kind="mediaIds" parent={q.id} items={[]} change={change}>Ảnh</OrderTools>}
    {q.type==='true_false' && q.statements?.map((st,index)=>{
      const edit=data=>patch({statements:q.statements.map(s=>s.id===st.id?{...s,...data}:s)});
      return <OrderTools key={st.id} kind="statements" parent={q.id} items={q.statements} index={index} change={change}>
        <input className="flex-1 border rounded p-1" value={st.text} onChange={e=>edit({text:e.target.value})}/>
        {st.imageUrl && <img className="h-12" src={st.imageUrl} alt="Nhận định"/>}
        <select data-part={st.id} value={st.answer || ''} onChange={e=>edit({answer:e.target.value})}><option value="">Đáp án</option><option>T</option><option>F</option></select>
        <button type="button" onClick={()=>patch({statements:q.statements.filter(s=>s!==st)})}>Xóa ý</button>
      </OrderTools>;
    })}
    {q.type==='true_false' && <button type="button" onClick={()=>patch({statements:[...(q.statements?.length?q.statements:[{id:crypto.randomUUID(),text:q.prompt,answer:q.answer || ''}]),{id:crypto.randomUUID(),text:'',answer:''}],prompt:q.statements?.length?q.prompt:''})}>+ Nhận định</button>}
    {q.type==='error_correction' && <input data-field="fix" placeholder="Sửa thành" value={q.correctionText || ''} onChange={e=>patch({correctionText:e.target.value})}/>}
    <details><summary className="cursor-pointer">Lời giải và nội dung bổ sung</summary>
      <textarea className="w-full p-2 border rounded" placeholder="Giải thích" value={q.explanation || ''} onChange={e=>patch({explanation:e.target.value})}/>
      {q.explanationImageUrl && <img className="max-h-40" src={q.explanationImageUrl} alt="Lời giải"/>}
      <textarea className="w-full p-2 border rounded" placeholder="Ngữ liệu riêng" value={q.passage || ''} onChange={e=>patch({passage:e.target.value})}/>
    </details>
  </div>;
}
