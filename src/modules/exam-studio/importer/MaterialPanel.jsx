import React,{useState} from 'react';
import {mergeMaterial} from './teacherMaterial.js';

export function MaterialFields({node,patch,explanation=true}){
  const fields=explanation?['audioScript','workedSolution','explanation']:['audioScript'];
  return <details className="text-sm text-slate-700">
    <summary className="cursor-pointer text-blue-800">{fields.some(k=>node[k])?'Đã có':'+'} Audio Script{explanation?' / Lời giải':''}</summary>
    {fields.map(k=><label key={k} className="block">{{audioScript:'Kịch bản nghe',workedSolution:'Lời giải / Hướng dẫn chấm',explanation:'Giải thích đáp án'}[k]}
      <textarea rows={3} className="w-full rounded-lg border p-2" value={node[k]||''} onChange={e=>patch({[k]:e.target.value})}/>
    </label>)}
  </details>;
}

export function materialReport(doc){
  const stats={answer:0,audioScript:0,explanation:0,workedSolution:0};
  const missing=[],warnings=[];
  function count(node,k,value=node[k]){
    if(value&&node.autoFields?.[k]===value)stats[k]++;
  }
  const targets=new Map();
  for(const s of doc.sections)for(const t of s.tasks){
    count(t,'audioScript');count(t,'explanation');count(t,'workedSolution');
    for(const q of t.questions){
      if(q.isExample)continue;
      count(q,'audioScript');count(q,'explanation');count(q,'workedSolution');
      if(q.pdfQuestion&&q.explanationImageUrl&&!q.autoFields?.workedSolution)stats.workedSolution++;
      for(const [i,unit] of (q.pairs||[q]).entries()){
        const ref={id:q.id,ref:q.questionRef,part:q.pairs?unit.id:undefined,label:q.pairs?'cặp '+(i+1):''};
        targets.set(unit.id,ref);
        const value=q.pairs?q.links[unit.left.id]:q.type==='true_false'&&q.statements?.length?
          (q.statements.every(st=>st.answer)?q.statements.map(st=>st.answer).join(''):''):String(q.answer??'').trim();
        if(q.pairs){count(unit,'audioScript');count(unit,'explanation');count(unit,'workedSolution');}
        count(unit,'answer',value);
        if(!value&&!['speaking','writing_paragraph'].includes(q.type))missing.push(ref);
      }
    }
  }
  for(const w of doc.materialWarnings||[]){
    const matches=(w.targets?.length?w.targets:[w]).map(x=>targets.get(x.part||x.id)).filter(Boolean);
    warnings.push({...w,matches});
  }
  return {stats,missing,warnings};
}

export function AnswerKeyTemplate(){
  return <details className="my-2">
    <summary className="cursor-pointer text-blue-800">Mẫu ghi đáp án cuối đề</summary>
    <pre className="whitespace-pre-wrap rounded-lg bg-slate-50 p-2">{'ĐÁP ÁN\nTask 1: 1. B; 2. Sai\nTask 2: 1. notebook | a notebook\n\nLỜI GIẢI\nTask 2: 1. Đọc cụm từ sau chỗ trống.\n\nGIẢI THÍCH\nTask 2: 1. Có thể dùng cả hai cách viết.'}</pre>
  </details>;
}

export function MaterialPanel({doc,change,jump,summary}){
  const [raw,setRaw]=useState(null);
  const {stats,missing,warnings}=materialReport(doc);
  const link=x=><button type="button" key={x.part||x.id} className="mx-1 underline text-blue-800" onClick={()=>jump(x)}>Câu {x.ref} {x.label}</button>;
  return <details className="rounded-xl border bg-white p-3 text-sm">
    <summary className="cursor-pointer font-semibold text-indigo-900">
      Ghép đáp án{doc.mathPdf && (' · '+stats.answer+' tự ghép · '+stats.workedSolution+' lời giải')}{missing.length > 0 ? ` · ${missing.length} thiếu` : ''}
    </summary>
    <p className="mt-2 text-xs text-slate-600">{summary.cardCount} thẻ · {summary.questionCount} thành phần · {stats.answer} tự ghép · {warnings.length} cần xem · {stats.audioScript} kịch bản · {stats.workedSolution} lời giải · {stats.explanation} giải thích</p>
    <AnswerKeyTemplate/>
    {!!missing.length&&<div className="my-2">Thiếu đáp án {missing.map(link)}</div>}
    {warnings.map((w,i)=><div key={i} className="bg-amber-50 rounded p-2 my-1">
      {w.reason} · {w.task&&'Task '+w.task+' · '}{w.ref} {w.text}
      {w.matches.length?w.matches.map(link):w.taskId?<button className="underline" type="button" onClick={()=>jump({taskId:w.taskId})}>Mở Task</button>:
        <button type="button" className="underline" onClick={e=>e.currentTarget.closest('details').querySelector('textarea').focus()}>Kiểm tra nguồn</button>}
    </div>)}
    <label className="block mt-2">Đáp án, kịch bản nghe, lời giải và giải thích · chỉ giáo viên
      <textarea className="w-full p-2 border rounded-lg" rows={7} value={raw??doc.teacherRaw??''} onChange={e=>setRaw(e.target.value)}/>
    </label>
    <button type="button" className="rounded-lg bg-indigo-700 text-white p-2" onClick={()=>{
      if(!window.confirm('Phân tích lại và thay thế đáp án, kịch bản, lời giải tại các vị trí khớp, kể cả nội dung sửa tay?'))return;
      change(mergeMaterial(doc,raw??doc.teacherRaw??'',true));setRaw(null);
    }}>Phân tích và ghép lại đáp án</button>
    {doc.sourceText&&<details><summary>Xem nội dung nguồn</summary><pre className="whitespace-pre-wrap max-h-64 overflow-auto">{doc.sourceText}</pre></details>}
  </details>;
}
