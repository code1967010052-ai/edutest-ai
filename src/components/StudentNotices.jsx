import React,{useEffect,useState} from 'react';
import {Bell,ChevronRight,X} from 'lucide-react';
import {studentRows,stored,pendingReminders,reminderSpeech} from '../studentAccess.js';

function noticesFor(rows,pending,released,now){
  const list=[];
  for(const {a,due,resume} of pending){
      const near=due-now<=86400000;
      const label=near?'Sắp hết hạn':resume?'Bài đang làm':'Bài được giao';
      list.push({a,label,id:[a.id,label,a.endTime,a.createdAt].join('|'),
        detail:due===Infinity?'': 'Hạn nộp '+new Date(due).toLocaleString('vi-VN')});
  }
  for(const {a,latest} of rows){
    if(!latest)continue;
    if(latest.finalScore!=null && released(a,a.showScoreMode||'after_submit')){
      const label=latest.answerRevision?'Điểm theo đáp án cập nhật':'Đã có điểm';
      list.push({a,label,id:[latest.id,latest.answerRevision,latest.gradedAt,latest.finalScore].join('|'),
        detail:latest.finalScore+' / '+a.totalScore+' điểm',result:true});
    }
    if(latest.teacherComment && released(a,a.showAnswerMode||'none')){
      list.push({a,label:'Giáo viên đã nhận xét',id:[latest.id,'comment',latest.gradedAt].join('|'),result:true});
    }
  }
  return list;
}

function readIds(key){
  try{
    const ids=JSON.parse(stored(key));
    return Array.isArray(ids)?ids:[];
  }catch{return []}
}

export default function StudentNotices({user,assignments,submissions,released,onSelect,announce,open,toggle,welcomed}){
  const key='edutest_read_notices_'+user.id;
  const [seen,setSeen]=useState(()=>readIds(key));
  const [now,setNow]=useState(Date.now);
  const rows=studentRows(assignments,submissions,user,now);
  const pending=pendingReminders(rows,now);
  const list=noticesFor(rows,pending,released,now);
  const reminder=reminderSpeech(pending,now);
  const unread=list.filter(item=>!seen.includes(item.id));
  const count=unread.length;
  useEffect(()=>{
    const timer=setInterval(()=>setNow(Date.now()),60000);
    return ()=>clearInterval(timer);
  },[]);
  useEffect(()=>{
    if(welcomed.current===user.id)return;
    const speak=()=>{
      if(welcomed.current===user.id)return;
      welcomed.current=user.id;
      if(reminder)announce(reminder);
      else if(count)announce('Em có thông báo mới về bài đã nộp. Hãy nhấn vào biểu tượng chuông để xem nhé.');
    };
    if(window.navigator?.userActivation?.hasBeenActive||window.navigator?.userActivation?.isActive){
      speak();
      return;
    }
    window.addEventListener('click',speak);
    window.addEventListener('keydown',speak);
    return ()=>{
      window.removeEventListener('click',speak);
      window.removeEventListener('keydown',speak);
    };
  },[reminder,count,announce,user.id,welcomed]);
  function mark(items){
    const ids=[...new Set([...seen,...items.map(item=>item.id)])].slice(-500);
    setSeen(ids);
    try{localStorage.setItem(key,JSON.stringify(ids))}catch{}
  }
  return <div className="relative mr-3">
    <button type="button" className="relative w-10 h-10 rounded-full bg-white text-blue-800 shadow-sm grid place-items-center"
      aria-label={'Thông báo học sinh, '+count+' chưa đọc'} aria-expanded={open} onClick={()=>toggle(!open)}>
      <Bell size={20}/>{count>0&&<span className="absolute -right-1 -top-1 bg-red-500 text-white text-xs font-bold rounded-full px-1.5">{count}</span>}
    </button>
    {open&&<div className="fixed right-3 top-20 sm:absolute sm:top-12 sm:right-0 w-[min(23rem,92vw)] max-h-[70vh] overflow-auto bg-white rounded-2xl border shadow-xl z-50">
      <div className="flex items-center gap-2 p-3 border-b">
        <strong className="mr-auto">Thông báo</strong>
        {count>0&&<button className="text-xs text-blue-700" onClick={()=>mark(list)}>Đánh dấu đã đọc</button>}
        <button aria-label="Đóng thông báo" onClick={()=>toggle(false)}><X size={18}/></button>
      </div>
      {!list.length&&<p className="p-4 text-sm text-slate-600">Em chưa có thông báo.</p>}
      {list.map(item=>
        <button key={item.id} className={'w-full text-left p-3 border-b flex items-center gap-2 hover:bg-blue-100 '+(seen.includes(item.id)?'':'bg-blue-50')}
          onClick={()=>{mark([item]);toggle(false);onSelect(item)}}>
          <span className="flex-1 text-sm"><span className="block text-blue-700 text-xs font-bold">{item.label}</span>
            {item.a.examTitle}<span className="block text-xs text-slate-600">{item.detail}</span></span>
          <ChevronRight size={16}/>
        </button>)}
    </div>}
  </div>;
}
