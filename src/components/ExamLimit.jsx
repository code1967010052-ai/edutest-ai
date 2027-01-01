import React,{useState} from 'react';
import {staffSession} from '../modules/listening/client';

export function ExamLimit({value,onChange}){
  return <div className="flex flex-wrap gap-2 items-center text-sm">
    <label className="flex gap-2 items-center">
      <input type="checkbox" checked={value===0} onChange={e=>onChange(e.target.checked?0:15)}/>
      Tải đề không giới hạn
    </label>
    {value!==0 && <label><input className="border rounded p-1 w-20" type="number" min="1" max="9999" required
      aria-label="Số đề mỗi ngày" value={value} onChange={e=>onChange(e.target.value)}/> đề/ngày</label>}
  </div>;
}

export function TeacherLimit({account,teacher}){
  const initial=teacher.examDailyLimit??(teacher.staffRole==='teacher'?0:15);
  const [value,setValue]=useState(initial);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  async function save(e){
    e.preventDefault();
    setBusy(true);
    try{
      await staffSession(account.id,{action:'exam-limit',id:teacher.id,limit:Number(value)});
      setMessage('Đã lưu hạn mức tải đề.');
    }catch(error){setMessage(error.message);}
    finally{setBusy(false);}
  }
  return <form className="w-full border-t pt-2" onSubmit={save}>
    <fieldset disabled={busy} className="flex flex-wrap items-center gap-2">
      <ExamLimit value={value} onChange={v=>{setValue(v);setMessage('');}}/>
      <button className="border rounded p-1 text-blue-700" disabled={Number(value)===initial}>Lưu hạn mức</button>
    </fieldset>
    <span role="status">{message}</span>
  </form>;
}

export async function countExamImport(account){
  if(account?.id==='admin-root')return true;
  try{
    const {remaining}=await staffSession(account.id,{action:'exam-import'});
    if(remaining===0)window.alert('Đề này đã dùng lượt cuối hôm nay. Bạn có thể tải thêm đề từ 0 giờ Việt Nam.');
    return true;
  }catch(error){
    window.alert(error.message);
    return false;
  }
}
