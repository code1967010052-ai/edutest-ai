import React,{useEffect,useState} from 'react';
import {projectStudio,studioIssues} from './studioModel.js';

export function IssueBar({doc,validation,dismiss,expand,external}){
  const [state,setState]=useState(validation);
  const [jump,setJump]=useState(null);
  const current=validation?.doc===doc?validation:state;
  useEffect(()=>{if(external)go(external);},[external]);
  useEffect(()=>{
    if(!validation||validation.doc===doc)return;
    if(!doc.sections.some(s=>s.tasks.some(t=>t.questions.some(q=>!q.isExample)))){
      setState({doc,issues:[]});return;
    }
    let cancelled=false;
    const timer=setTimeout(async()=>{
      try{
        const issues=studioIssues(await projectStudio(doc));
        if(!cancelled)setState({doc,issues});
      }catch(e){if(!cancelled)setState({doc,error:e.message,issues:[]});}
    },120);
    return ()=>{cancelled=true;clearTimeout(timer);};
  },[doc,validation]);
  useEffect(()=>{
    if(!jump)return;
    const card=document.getElementById(jump.taskId?'studio-task-'+jump.taskId:'studio-q-'+jump.id);
    if(!card)return;
    const part=jump.part&&Array.from(card.querySelectorAll('[data-part]')).find(x=>x.dataset.part===jump.part);
    const target=part||card;
    const field=jump.field?'[data-field="'+jump.field+'"]':
      '[data-answer],input[name^="rev_ans_"],input[name^="rev_tf_"],[aria-label="Đáp án sắp xếp"]';
    const side=jump.side?target.querySelectorAll('.match-edit > div')[jump.side-1]:null;
    const control=part?.matches('select')?part:side?.querySelector('textarea,select')||
      target.querySelector(field)||target.querySelector('[data-prompt],input:not([type=hidden]),select');
    target.classList.add('studio-highlight');
    control?.focus({preventScroll:true});
    (control||target).scrollIntoView({behavior:'smooth',block:'center'});
    const timer=setTimeout(()=>target.classList.remove('studio-highlight'),3200);
    return ()=>{clearTimeout(timer);target.classList.remove('studio-highlight');};
  },[jump]);
  function go(issue){
    if(issue.taskId){expand(issue.taskId);setJump({...issue});return;}
    const task=doc.sections.flatMap(s=>s.tasks).find(t=>t.questions.some(q=>q.id===issue.id));
    if(task){expand(task.id,issue.id);setJump({...issue});}
  }
  if(!validation||!current||(!current.issues.length&&!current.error))return null;
  return <div role="alert" className="shrink-0 max-h-[15dvh] overflow-y-auto bg-amber-50 text-amber-950 text-sm p-2">
    <button type="button" className="float-right px-2" onClick={dismiss} aria-label="Đóng cảnh báo">×</button>
    {current.error||'Kiểm tra đáp án hoặc nội dung trước khi xuất bản'}
    {current.issues.map(issue=><button type="button" key={JSON.stringify([issue.id,issue.part])}
      className="m-1 bg-white text-blue-800 underline border rounded-lg px-2 py-1 font-semibold"
      onClick={()=>go(issue)}>Câu {issue.ref}{issue.label?' · '+issue.label:''}</button>)}
  </div>;
}
