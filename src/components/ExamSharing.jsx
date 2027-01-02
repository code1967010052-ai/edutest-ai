import React,{useEffect,useState,useRef} from 'react';
import {staffSession} from '../modules/listening/client';

const button='rounded-xl bg-blue-600 text-white px-4 py-2 font-bold disabled:opacity-50';
const field='block mt-1 p-2 border rounded-xl w-full';
const link=id=>location.origin+'/?teacherShare='+encodeURIComponent(id);
function nextMonth(start=Date.now()){
  const d=new Date(start),day=d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth()+1);
  d.setDate(Math.min(day,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));
  return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
function CopyLink({id}){
  const [copied,set]=useState(false);
  return <button type="button" className="text-blue-700 font-bold" onClick={async()=>{
    try{await navigator.clipboard.writeText(link(id));set(true)}catch{window.prompt('Sao chép liên kết',link(id))}
  }}>{copied?'Đã sao chép':'Sao chép liên kết'}</button>
}

export function SendExam({exam,account,teachers}){
  const [visible,show]=useState(false);
  const dialog=useRef(null);
  useEffect(()=>{if(visible)dialog.current?.showModal()},[visible]);
  const [kind,mode]=useState('use'),[name,search]=useState(''),[until,date]=useState(nextMonth);
  const [busy,setBusy]=useState(false),[error,notify]=useState(''),[sent,done]=useState(null);
  const people=visible?[{id:'admin-root',username:'Admin',fullName:'Quản trị viên hệ thống'},...teachers]
    .filter(t=>t.id!==account.id&&t.username&&!t.archived&&!t.banned&&!t.disabled):[];
  const target=people.find(t=>t.username.toLowerCase()===name.trim().toLowerCase());
  async function send(e){
    e.preventDefault();
    if(!target||busy)return;
    if(kind==='copy'&&!window.confirm('Gửi bản sao độc lập cho '+target.fullName+' (@'+target.username+')? Không thể thu hồi bản sao.'))return;
    setBusy(true);notify('');
    try{
      const result=await staffSession(account.id,{action:'share-send',kind,recipient:target.id,examId:exam.id,expires:+new Date(until)});
      if(!result.id)throw Error('Chưa gửi được đề.');
      done(result);
    }catch(err){notify(err.message)}finally{setBusy(false)}
  }
  return <>
    <button type="button" className="p-3 font-bold text-blue-700 bg-blue-50 rounded-xl w-full text-left" onClick={()=>{done(null);notify('');search('');date(nextMonth());mode('use');show(true)}}>Chia sẻ cho giáo viên</button>
    {visible&&<dialog onClose={()=>show(false)} ref={dialog} className="m-auto rounded-2xl p-6 w-[min(94vw,480px)] backdrop:bg-slate-900/40" onCancel={e=>{if(busy)e.preventDefault()}}>
      <div className="flex justify-between items-center"><strong className="text-xl">Chia sẻ cho giáo viên</strong><button disabled={busy} aria-label="Đóng" onClick={()=>dialog.current.close()} type="button" className="p-2 text-xl">×</button></div>
      <p className="my-3 font-semibold">{exam.title}</p>
      {sent?<div role="status">Đã gửi {sent.kind==='copy'?'bản sao':'quyền sử dụng'} cho {sent.toName}.<br/>{sent.kind==='use'&&<CopyLink id={sent.id}/>}</div>:
      <form onSubmit={send}><fieldset disabled={busy} className="space-y-4 text-sm">
        <label className="block">Tên đăng nhập người nhận<input required className={field} value={name} autoComplete="off" list="share-teachers" onChange={e=>search(e.target.value)}/></label>
        <datalist id="share-teachers">{people.map(t=><option key={t.id} value={t.username}>{t.fullName}</option>)}</datalist>
        {name&&<p>{target?.fullName||'Chưa tìm thấy giáo viên.'}</p>}
        <label className="block">Hình thức<select className={field} value={kind} onChange={e=>mode(e.target.value)}>
          <option value="use">Chia sẻ quyền sử dụng</option><option value="copy">Gửi bản sao</option>
        </select></label>
        {kind==='use'?<>
          <label className="block">Hết hạn (mặc định 1 tháng)<input required className={field} type="datetime-local" value={until} onChange={e=>date(e.target.value)}/></label>
          <p>Chỉ tài khoản đã chọn được giao bài. Bạn có thể thu hồi liên kết bất cứ lúc nào. Các lượt đang làm vẫn được nộp.</p>
        </>:<p>Người nhận có thể sửa, xuất và chia sẻ bản riêng vĩnh viễn. Bạn giữ nguyên đề gốc. Không gửi kèm lớp, học sinh hay kết quả.</p>}
        <p className="text-red-700" role="alert">{error}</p>
        <button disabled={!target||busy} className={button}>{busy?'Đang gửi…':'Xác nhận gửi'}</button>
      </fieldset></form>}
    </dialog>}
  </>
}

export function ShareNotice({uid,open}){
  const [notice,set]=useState('');
  useEffect(()=>{
    let current=true;
    staffSession(uid,{action:'share-list'}).then(({rows=[]})=>{
      if(!current)return;
      const now=Date.now(),days=3*86400000;
      const incoming=rows.filter(r=>r.to===uid&&!r.revokedAt&&(r.kind==='copy'||r.expires>now));
      const soon=incoming.filter(r=>r.expires<=now+days).length;
      const recent=incoming.filter(r=>r.created>=now-days).length;
      set([recent&&recent+' đề được chia sẻ trong 3 ngày qua',soon&&soon+' quyền sử dụng sắp hết hạn trong 3 ngày'].filter(Boolean).join(' · '));
    }).catch(()=>{});
    return ()=>{current=false};
  },[uid]);
  return notice?<button type="button" className="w-full bg-blue-50 border border-blue-200 rounded-xl p-3 font-semibold text-blue-800 text-left" onClick={open}>{notice} · Xem đề →</button>:null;
}

export function Shares({account,outgoing,exams,openCopy,assign}){
  const [rows,set]=useState(null),[error,notify]=useState(''),[now,tick]=useState(Date.now);
  const focus=new URLSearchParams(location.search).get('teacherShare');
  useEffect(()=>{
    let live=true;
    const timer=setInterval(()=>tick(Date.now()),15000);
    staffSession(account.id,{action:'share-list'}).then(r=>{if(live)set(r.rows||[])}).catch(e=>{if(live)notify(e.message)});
    return ()=>{live=false;clearInterval(timer)};
  },[account.id,outgoing]);
  async function extend(row){
    const expires=+new Date(nextMonth(row.expires));
    if(!window.confirm('Gia hạn đến '+new Date(expires).toLocaleString('vi-VN')+'?'))return;
    try{
      await staffSession(account.id,{action:'share-extend',id:row.id,expires});
      set(prev=>prev.map(g=>g.id===row.id?{...g,expires}:g));
    }catch(e){notify(e.message)}
  }
  async function revoke(row){
    if(!window.confirm('Thu hồi quyền sử dụng và chặn lượt làm mới của đề “'+row.title+'”?'))return;
    try{
      await staffSession(account.id,{action:'share-revoke',id:row.id});
      set(prev=>prev.map(g=>g.id===row.id?{...g,revokedAt:Date.now()}:g));
    }catch(e){notify(e.message)}
  }
  const list=rows?.filter(r=>r[outgoing?'from':'to']===account.id).sort((a,b)=>Number(b.id===focus)-Number(a.id===focus));
  return <section className="space-y-3 p-4">
    <h2 className="text-xl font-bold">{outgoing?'Đã chia sẻ':'Được chia sẻ'}</h2>
    <p role="status" className="text-red-700">{error}</p>
    {!list&&!error&&'Đang tải…'}
    {!outgoing&&focus&&list&&!list.some(r=>r.id===focus)&&<p>Liên kết không hợp lệ hoặc dành cho tài khoản khác.</p>}
    {list?.length===0&&'Chưa có đề nào.'}
    {list?.map(row=>{
      const copy=row.kind==='copy';
      const e=exams.find(x=>x.id===(copy?row.copyId:row.examId));
      const blocked=row.revokedAt||row.expires<=now||!e||e.status==='draft';
      return <article key={row.id} className={'p-4 border rounded-2xl flex flex-wrap items-center gap-4 '+(row.id===focus?'bg-blue-50 border-blue-400':'bg-white')}>
        <div className="flex-1 min-w-48 space-y-1"><h3 className="font-bold">{copy?row.title:e?.title||row.title}</h3>
          <div className="text-sm">{outgoing?'Gửi đến '+row.toName:'Từ '+row.fromName}</div>
          <div className={'text-sm font-semibold '+(blocked&&!copy?'text-red-700':row.expires-now<259200000?'text-amber-700':'text-blue-700')}>
            {copy?'Bản sao độc lập · Không hết hạn':row.revokedAt?'Đã thu hồi':row.expires<=now?'Đã hết hạn':blocked?'Đề không còn mở':'Dùng đến '+new Date(row.expires).toLocaleString('vi-VN')}
          </div>
        </div>
        {copy?!outgoing&&e?.ownerId===account.id&&<button className={button} onClick={()=>openCopy(e.id)}>Mở bản sao</button>:
          (!blocked||(outgoing&&!row.revokedAt&&row.expires>now))&&(outgoing?<><CopyLink id={row.id}/><button className="text-blue-700 p-2" onClick={()=>extend(row)}>Gia hạn 1 tháng</button><button className="text-red-700 font-semibold p-2" onClick={()=>revoke(row)}>Thu hồi</button></>:<button className={button} onClick={()=>assign(e,row)}>Giao bài</button>)}
      </article>
    })}
  </section>
}
