import React,{useState} from 'react';
import {Scale, Target} from 'lucide-react';
import {scoreGroups,distributeGroups,cents,scoringPairs,splitScore} from './scores.js';

export function ScoreInput({value,label,field,onChange}){
  const [editing,setEditing]=useState(null);
  return <input aria-label={label} title={label} data-field={field} className="rounded border p-1 w-20 text-blue-900 bg-white"
    inputMode="decimal" value={editing??value} onBlur={()=>setEditing(null)}
    onChange={e=>{
      const raw=e.target.value;
      if(!/^\d*(?:[.,]\d{0,2})?$/.test(raw))return;
      setEditing(raw);
      if(cents(raw)!=null)onChange(cents(raw)/100);
    }}/>;
}
export function QuestionScore({q,patch}){
  const [warning,warn]=useState('');
  if(q.isExample)return null;
  return <><label>Điểm <ScoreInput field="points" label={'Điểm câu '+q.questionRef} value={q.points} onChange={points=>{
    const pairs = scoringPairs(q);
    if (!pairs) return patch({ points });
    try {
      const scores = splitScore(points, pairs.length);
      warn('');
      let index=0;
      patch({ points, pairs: q.pairs.map(pair => pair.isExample ? pair : { ...pair, points: scores[index++] }) });
    } catch (error) {
      warn(error.message);
    }
  }}/>{warning&&<span className="text-amber-800">{warning}</span>}</label><label className="text-xs"><input type="checkbox" checked={!!q.scoreLocked} onChange={e=>patch({scoreLocked:e.target.checked})}/> Khóa điểm</label></>;
}
export function Scores({doc,change,summary}){
  const [open,setOpen]=useState(false);
  const [allocated,setAllocated]=useState(false);
  const target=doc.targetScore??doc.declaredTotalPoints??10;
  const diff=(Math.round(target*100)-Math.round(summary.totalPoints*100))/100;
  const scoreWarnings=Array.isArray(doc.scoreWarnings)?doc.scoreWarnings:[];
  function divide(){setOpen(true);}
  return <div className="studio-scores">
    <label><Target size={18} aria-hidden="true"/> Tổng điểm
      <ScoreInput label="Tổng điểm mong muốn" value={target} onChange={targetScore=>{setAllocated(false);change({...doc,targetScore});}}/>
    </label>
    <button type="button" onClick={divide} title="Chia lại điểm cho toàn bộ câu hỏi. Có thể hoàn tác." className="teacher-outline studio-divide">
      <Scale size={16} aria-hidden="true"/> Chia điểm
    </button>
    {open&&<ScoreDialog doc={doc} target={target} close={()=>setOpen(false)} apply={next=>{change(next);setAllocated(true);setOpen(false)}}/>}
    {allocated&&!diff&&<span role="status" className="text-emerald-800">Đã chia điểm cho {summary.questionCount} thành phần.</span>}
    {!!diff&&<span className="text-amber-800">Thực tế {summary.totalPoints} · {diff>0?'Thiếu':'Thừa'} {Math.abs(diff)} điểm</span>}
    {scoreWarnings.length>0&&<span className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded" title={scoreWarnings.join('\n')}>⚠ Chênh điểm so với tài liệu ({scoreWarnings.length})</span>}

  </div>;
}

function ScoreDialog({doc,target,close,apply}){
  const original=scoreGroups(doc,'original');
  const available=original.length>0&&original.every(g=>g.original>0);
  const [mode,setMode]=useState(available?'original':'equal');
  const [total,setTotal]=useState(target);
  const [custom,setCustom]=useState({});
  const [tf,setTf]=useState('keep');
  const groups=scoreGroups(doc,mode);
  const values=Object.fromEntries(groups.map(g=>[g.key,mode==='original'?g.original:
    mode==='equal'?total:custom[g.key]??g.sum/100]));
  const questions=doc.sections.flatMap(s=>s.tasks.flatMap(t=>t.questions)).filter(q=>!q.isExample);
  const math=doc.mathPdf&&doc.sections.map(s=>s.tasks.flatMap(t=>t.questions).filter(q=>!q.isExample).length).join()==='12,4,6';
  let next,error;
  try{next=distributeGroups(doc,groups,values,total,tf)}catch(e){error=e.message}
  return <dialog ref={el=>{if(el&&!el.open)el.showModal?.()}} onCancel={close}
    className="m-auto rounded-2xl p-5 shadow-xl text-slate-900 backdrop:bg-slate-900/40" style={{width:'min(600px,94vw)',maxHeight:'90dvh'}}>
    <div className="space-y-4 text-sm">
      <h2 className="text-xl font-bold">Phân bổ điểm</h2>
      <label>Tổng điểm mong muốn <input className="w-20 border rounded p-2" inputMode="decimal" value={total} onChange={e=>setTotal(e.target.value)}/></label>
      <select className="block w-full border p-2 rounded-lg" aria-label="Cách chia điểm" value={mode} onChange={e=>{setMode(e.target.value);setCustom({})}}>
        <option disabled={!available} value="original">Theo đề gốc{!available?' (thiếu điểm từng phần)':''}</option>
        <option value="equal">Chia đều</option><option value="section">Theo từng phần</option><option value="category">Trắc nghiệm / Tự luận</option><option value="type">Theo dạng câu hỏi</option>
      </select>
      {mode==='original'&&<button type="button" className="text-blue-700 font-bold" onClick={()=>setTotal(original.reduce((n,g)=>n+cents(g.original),0)/100)}>Dùng tổng điểm gốc · {original.reduce((n,g)=>n+cents(g.original),0)/100} điểm</button>}
      {mode==='category'&&<p>Viết và nói thuộc nhóm tự luận. Các câu chấm tự động, gồm trả lời ngắn, thuộc nhóm trắc nghiệm.</p>}
      {math&&<button type="button" className="text-blue-700 font-bold" onClick={()=>{setMode('section');setCustom({0:3,1:4,2:3});setTotal(10)}}>Dùng thang 10 điểm · 3 + 4 + 3</button>}
      {groups.map(g=>{
        const free=cents(values[g.key])-g.locked;
        const n=g.units.length;
        return <div className="flex items-center justify-between gap-2 rounded-lg bg-blue-50 p-3" key={g.key}>
          <div><b>{g.label}</b><div>{n} mục chia điểm · Đã khóa {g.locked/100} điểm</div>
            {n>0&&free>=n&&<div>{Math.floor(free/n)/100}{free%n?' – '+Math.ceil(free/n)/100:''} điểm/mục</div>}</div>
          <input className="w-20 rounded border p-2" aria-label={'Điểm '+g.label} inputMode="decimal" readOnly={['original','equal'].includes(mode)}
            value={values[g.key]} onChange={e=>setCustom({...custom,[g.key]:e.target.value})}/>
        </div>
      })}
      {questions.some(q=>q.type==='true_false'&&q.statements?.filter(s=>!s.isExample).length===4)&&<label>Đúng/Sai
        <select className="rounded border p-2 max-w-full" value={tf} onChange={e=>setTf(e.target.value)}>
          <option value="keep">Giữ cách chấm hiện tại</option><option value="no">Chia đều từng ý</option>
          <option value="yes">Lũy tiến · 10%, 25%, 50%, 100%</option>
        </select></label>}
      {error&&<p role="alert" className="text-amber-800">{error}</p>}
      <div className="flex justify-end gap-3"><button type="button" onClick={close}>Hủy</button>
        <button type="button" disabled={!next} className="rounded-lg bg-blue-700 px-4 py-2 text-white disabled:opacity-40" onClick={()=>apply(next)}>Áp dụng</button></div>
    </div>
  </dialog>
}
