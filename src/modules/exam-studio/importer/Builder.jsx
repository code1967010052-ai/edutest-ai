import React,{useState} from 'react';
import {GripVertical, RotateCcw} from 'lucide-react';
import {WORD,builderKey,repunctuate,tile,generate,shuffle,projectBuilder,size,place,assembled,correctBuilder} from './builder.js';
import './builder.css';

export function BuilderBoard({q,value,onChange,practice=false}){
  const b=q.builder,ids=Array.isArray(value)?value.filter(id=>b.cards.some(t=>t.id===id)):[];
  const full=ids.length===size(b);
  function move(id,index){
    if(!b.cards.some(t=>t.id===id)||(!ids.includes(id)&&full))return;
    onChange(place(ids,id,index));
  }
  function drag(id){
    return {draggable:true,onDragStart:e=>e.dataTransfer.setData('application/x-edutest-tile',id)};
  }
  let i=0;
  return <div className="tile-board">
    <p className="text-xs text-slate-600">Chọn thẻ để điền. Bấm lại để trả thẻ hoặc kéo để đổi vị trí.</p>
    <div className="tile-row tile-bank" aria-label="Thẻ nguồn" onDragOver={e=>e.preventDefault()}
      onDrop={e=>{e.preventDefault();onChange(ids.filter(id=>id!==e.dataTransfer.getData('application/x-edutest-tile')));}}>
      {b.cards.filter(t=>!ids.includes(t.id)).map(t=><button type="button" key={t.id} {...drag(t.id)}
        disabled={full} onClick={()=>move(t.id,ids.length)}><GripVertical size={16} aria-hidden="true"/>{t.text}</button>)}
    </div>
    <div className="tile-row tile-answer" aria-label="Hàng đáp án">
      {b.groups.map((n,g)=><div className="tile-row tile-group" key={g}>
        {Array.from({length:n},()=>{
          const index=i++,id=ids[index],card=b.cards.find(t=>t.id===id);
          return <button type="button" key={id||'empty'+index} className={card?'placed':'empty'}
            aria-label={card?'Trả thẻ '+card.text:'Ô '+(index+1)}
            {...(card?drag(id):{})} onDragOver={e=>e.preventDefault()}
            onDrop={e=>{e.preventDefault();move(e.dataTransfer.getData('application/x-edutest-tile'),index);}}
            onKeyDown={e=>{if(card&&['ArrowLeft','ArrowRight'].includes(e.key)){
              e.preventDefault();move(id,Math.max(0,index+(e.key==='ArrowLeft'?-1:1)));
            }}}
            onClick={()=>card&&onChange(ids.filter(x=>x!==id))}>{card?.text||'·'}</button>;
        })}
      </div>)}
    </div>
    <div className="tile-row">
      <span aria-live="polite">{ids.length}/{size(b)} {practice&&full&&q.answer&&(correctBuilder(q,ids)?'✓ Chính xác':'Hãy thử lại')}</span>
      <button type="button" onClick={()=>onChange([])}><RotateCcw size={16} aria-hidden="true"/> Làm lại</button>
    </div>
  </div>;
}

export function BuilderEditor({q,patch}){
  const [trial,setTrial]=useState([]);
  const b=q.builder,word=q.type===WORD;
  const preview={...projectBuilder(q),answer:q.answer};
  function update(builder,answer=q.answer){
    setTrial([]);
    const hasAns=Boolean(answer?.trim());
    patch({builder,answer,answerStatus:hasAns?'matched':'missing',needsReview:false});
  }
  function rebuild(answer,punctuation=b.punctuation){
    update(generate(q.type,answer,punctuation,b.extras),answer);
  }
  function replace(parts,extras=b.extras){
    const all=[...parts,...extras];
    const unchanged=all.length===b.order.length&&all.every(t=>b.order.includes(t.id));
    const hasAns=Boolean(q.answer?.trim());
    // Nếu chưa có đáp án đúng, giữ nguyên thứ tự thẻ theo đề gốc (không tự xáo trộn hoặc tự xác nhận đáp án)
    const order=unchanged?b.order:(hasAns?shuffle(all).map(t=>t.id):all.map(t=>t.id));
    const builder={...b,parts,extras,order};
    const next=projectBuilder({...q,builder});
    const answer=word||!hasAns?q.answer:assembled(next,parts.map(t=>t.id));
    update(builder,answer);
  }
  const hasAnswer=Boolean(q.answer?.trim());
  const isAiSuggested=Boolean(q.aiSuggestedAnswer&&!hasAnswer);
  return <div className="tile-editor">
    <label>Đáp án đúng
      <input className="w-full" aria-label="Đáp án sắp xếp" value={q.answer||''} placeholder={word?'quả lê':'This is my book.'}
        onChange={e=>rebuild(e.target.value)}/>
    </label>
    {isAiSuggested&&(
      <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-xs text-amber-900">
        <span>Đề xuất AI (chưa xác nhận): <strong>{q.aiSuggestedAnswer}</strong></span>
        <button type="button" className="font-bold text-blue-700 underline" onClick={()=>rebuild(q.aiSuggestedAnswer)}>
          Xác nhận đáp án này
        </button>
      </div>
    )}
    <div className="tile-row">
      {!word&&<label>Dấu câu <select value={b.punctuation} onChange={e=>update(repunctuate(b,e.target.value))}>
        <option value="attached">Gắn với từ</option><option value="separate">Thẻ riêng</option>
      </select></label>}
      <button type="button" disabled={!hasAnswer} onClick={()=>rebuild(q.answer)}>Tạo lại thẻ</button>
      <button type="button" onClick={()=>update({...b,order:shuffle(preview.builder.cards).map(t=>t.id)})}>Xáo trộn thẻ</button>
      {!word&&<button type="button" onClick={()=>replace([...b.parts,tile('')])}>+ Thêm thẻ</button>}
    </div>
    <p>{!hasAnswer?'Chưa có đáp án. Các thẻ đang giữ đúng thứ tự đề gốc — nhập đáp án đúng khi cần.':word?'Thẻ theo thứ tự hiển thị':'Thẻ theo thứ tự đáp án'}</p>
    <div className="tile-row">{(word?preview.builder.cards:b.parts).map((t,i)=><div key={t.id}>
      <input aria-label={'Thẻ '+(i+1)} size={Math.min(22,Math.max(2,t.text.length+1))} value={t.text}
        onChange={e=>replace(b.parts.map(x=>x===t?{...x,text:e.target.value}:x))}/>
      {!word&&i<b.parts.length-1&&<button type="button" title="Ghép với thẻ kế tiếp" onClick={()=>{
        const parts=[...b.parts];
        parts.splice(i,2,{...t,text:t.text+' '+parts[i+1].text});replace(parts);
      }}>Ghép →</button>}
      {!word&&t.text.includes(' ')&&<button type="button" onClick={()=>{
        const parts=[...b.parts];parts.splice(i,1,...t.text.trim().split(/\s+/).map(tile));replace(parts);
      }}>Tách</button>}
      {!word&&b.parts.length>1&&<button type="button" title="Xóa thẻ này" onClick={()=>replace(b.parts.filter(x=>x!==t))}>×</button>}
    </div>)}</div>
    {word&&q.answer&& !correctBuilder(preview,builderKey(q))&&<p role="alert">Các thẻ chưa khớp đáp án. Hãy sửa thẻ hoặc tạo lại.</p>}
    {!word&&<div className="tile-row">
      {b.extras.map((t,i)=><div key={t.id}><input aria-label={'Thẻ nhiễu '+(i+1)} value={t.text}
        onChange={e=>replace(b.parts,b.extras.map(x=>x===t?{...x,text:e.target.value}:x))}/>
        <button type="button" onClick={()=>replace(b.parts,b.extras.filter(x=>x!==t))}>Bỏ</button></div>)}
      <button type="button" onClick={()=>replace(b.parts,[...b.extras,tile('')])}>+ Thẻ nhiễu</button>
    </div>}
    <details><summary>Thử sắp xếp</summary><BuilderBoard q={preview} value={trial} onChange={setTrial} practice/></details>
  </div>;
}
