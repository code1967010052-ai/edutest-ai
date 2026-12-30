import React,{useState} from 'react';
import {Scale, Target} from 'lucide-react';
import {allocate,cents,scoringPairs,splitScore} from './scores.js';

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
  return <label>Điểm <ScoreInput field="points" label={'Điểm câu '+q.questionRef} value={q.points} onChange={points=>{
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
  }}/>{warning&&<span className="text-amber-800">{warning}</span>}</label>;
}
export function Scores({doc,change,summary}){
  const [error,setError]=useState('');
  const [allocated,setAllocated]=useState(false);
  const target=doc.targetScore??doc.declaredTotalPoints??10;
  const diff=(Math.round(target*100)-Math.round(summary.totalPoints*100))/100;
  const scoreWarnings=Array.isArray(doc.scoreWarnings)?doc.scoreWarnings:[];
  function divide(){
    try{
      const next=allocate(doc,target);
      setError('');
      change(next);
      setAllocated(true);
    }catch(e){setAllocated(false);setError(e.message);}
  }
  return <div className="studio-scores">
    <label><Target size={18} aria-hidden="true"/> Tổng điểm
      <ScoreInput label="Tổng điểm mong muốn" value={target} onChange={targetScore=>{setAllocated(false);setError('');change({...doc,targetScore});}}/>
    </label>
    <button type="button" onClick={divide} title="Chia lại điểm cho toàn bộ câu hỏi. Có thể hoàn tác." className="teacher-outline studio-divide">
      <Scale size={16} aria-hidden="true"/> Chia điểm
    </button>
    {allocated&&!diff&&<span role="status" className="text-emerald-800">Đã chia điểm cho {summary.questionCount} thành phần.</span>}
    {!!diff&&<span className="text-amber-800">Thực tế {summary.totalPoints} · {diff>0?'Thiếu':'Thừa'} {Math.abs(diff)} điểm</span>}
    {scoreWarnings.length>0&&<span className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded" title={scoreWarnings.join('\n')}>⚠ Chênh điểm so với tài liệu ({scoreWarnings.length})</span>}
    {error&&<span role="alert">{error}</span>}
  </div>;
}
