import {pinSheet} from './pinSheet.js';
import React,{useEffect,useState,useRef,useMemo} from 'react';
import {Clock,GraduationCap,LockKeyhole,Search,ArrowRight,Printer} from 'lucide-react';
import {staffSession} from '../listening/client';
import {hasProgress} from '../../studentAccess.js';

const field='w-full rounded-xl border border-blue-200 bg-white px-4 py-3 text-lg text-slate-950 focus:ring-4 focus:ring-blue-100';
const primary='inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 font-bold text-white hover:bg-blue-800 disabled:opacity-50';
const plain=s=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/g,'d').trim();

export function ClassAccess({assignment:a,identify,participant,owner,count,begin}){
  const [rows,setRows]=useState(null);
  const [selected,select]=useState(null);
  const [password,setPassword]=useState('');
  const [value,setValue]=useState('');
  const [search,find]=useState('');
  const [error,notice]=useState('');
  const [busy,setBusy]=useState(false);
  const [now,tick]=useState(Date.now);
  const closed=now>=Date.parse(a.endTime),early=now<Date.parse(a.startTime);
  const mode=a.rosterMode;
  const card=mode==='card';
  const [code,setCode]=useState('');
  const ready=participant&&owner===participant.id;
  const done=ready&&a.maxAttempts>0&&count>=a.maxAttempts;
  const resume=ready&&hasProgress(a,participant.id,count);
  const practice=a.mode==='practice';
  const call=(action,data)=>staffSession('',{action,assignment:a.id,...data});
  async function run(fn){
    if(busy)return;
    setBusy(true);notice('');
    try{await fn()}catch(e){notice(e.message)}finally{setBusy(false)}
  }
  function load(){
    return run(async()=>{
      const result=await call('roster-list',{password});
      setRows(result.rows);setPassword('');
    });
  }
  useEffect(()=>{
    const timer=setInterval(()=>tick(Date.now()),15000);
    return ()=>clearInterval(timer);
  },[]);
  useEffect(()=>{if(!card&&!a.passwordRef&&!early&&!closed)load()},[early,closed]);
  function reset(){select(null);identify(null);setValue('');notice('')}
  async function confirm(){
    await run(async()=>{
      const user=await call('roster-verify',card?{code:code.trim(),value,password}:{token:selected.token,value});
      if(card){select({name:user.name});setCode('');setPassword('')}
      setValue('');
      identify({...user,role:'student',studentCode:'',guest:true,roster:mode,assignmentId:a.id,workspaceId:a.workspaceId,classId:a.classId});
    });
  }
  const filtered=rows?.filter(s=>plain(s.name).includes(plain(search)));
  return <main className="min-h-screen bg-gradient-to-b from-blue-100 via-blue-50 to-white text-slate-900 py-6 px-4">
    <section className="max-w-4xl mx-auto">
      <header className="flex items-center gap-4 pb-5">
        <img alt="" className="w-16 sm:w-24" src="/teacher-art/mascot.webp"/>
        <div><strong className="text-blue-700">EduTest AI</strong>
          <h1 className="font-extrabold text-xl sm:text-3xl break-words">{a.examTitle}</h1>
          <p className="flex flex-wrap items-center gap-2 mt-2 text-blue-900"><GraduationCap/>{a.className} · <Clock size={17}/>{a.duration} phút · {a.questionCount} câu</p>
        </div>
      </header>
      <div className="rounded-3xl bg-white border border-blue-100 shadow-lg p-5 sm:p-8 space-y-4">
        {closed||early?<h2 className="text-xl font-bold">{closed?'Đã đóng bài':'Chưa đến giờ làm bài'}</h2>:
        card&&!participant?<form className="max-w-md mx-auto space-y-5" autoComplete="off" onSubmit={e=>{e.preventDefault();confirm()}}>
          <h2 className="text-2xl font-bold">Thi phòng máy</h2>
          <p>Nhập hai mã trên thẻ giáo viên phát cho em.</p>
          <label className="block font-bold">Mã học sinh
            <input required className={field+' mt-2'} autoComplete="off" maxLength={64} value={code} onChange={e=>setCode(e.target.value)}/>
          </label>
          <label className="block font-bold">PIN trên thẻ
            <input required type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} placeholder="6 chữ số" autoComplete="off" className={field+' mt-2'} value={value} onChange={e=>setValue(e.target.value)}/>
          </label>
          {a.passwordRef&&<label className="block font-bold">Mật khẩu đề thi
            <input required type="password" autoComplete="off" className={field+' mt-2'} value={password} onChange={e=>setPassword(e.target.value)}/>
          </label>}
          <button className={primary+' w-full'} disabled={busy}>Xác nhận <ArrowRight size={18}/></button>
        </form>:!card&&!rows?<form className="max-w-md mx-auto space-y-4" onSubmit={e=>{e.preventDefault();load()}}>
          {a.passwordRef&&<label className="block text-xl font-bold">Mật khẩu vào lớp
            <input required className={field+' mt-3'} type="password" autoComplete="off" value={password} onChange={e=>setPassword(e.target.value)}/>
          </label>}
          <button className={primary} disabled={busy}>{busy?'Đang mở lớp…':'Xem danh sách lớp'}</button>
        </form>:selected?<div className="mx-auto max-w-md text-center space-y-5">
          {!card&&<div className="mx-auto grid place-items-center rounded-full bg-blue-100 text-3xl text-blue-800 font-bold w-20 h-20">{selected.number}</div>}
          <h2 className="text-3xl font-bold">{selected.name}</h2>
          <p>{a.className} · {participant?'Đã xác nhận':'Đây có phải là em không?'}</p>
          {!participant?<form className="space-y-4" onSubmit={e=>{e.preventDefault();confirm()}}>
            {mode!=='name'&&<label className="block font-bold">{mode==='pin'?'PIN cá nhân gồm 6 chữ số':'Mã học sinh'}
              <input autoFocus required type="password" className={field+' mt-2 text-center tracking-widest'} autoComplete="off" inputMode={mode==='pin'?'numeric':'text'}
                maxLength={mode==='pin'?6:64} value={value} onChange={e=>setValue(e.target.value)}/>
            </label>}
            <button disabled={busy} className={primary}>Xác nhận <ArrowRight size={18}/></button>
          </form>:done?<strong className="block text-emerald-800">Đã hoàn thành · Em đã dùng hết lượt</strong>:
            <button disabled={busy||!ready} className={primary} onClick={()=>run(()=>begin(participant,count+1))}>
              {owner==='error'?'Không tải được lượt làm bài':!ready?'Đang kiểm tra lượt…':resume?'Tiếp tục làm bài':count?'Làm lại bài':practice?'Bắt đầu luyện tập':'Bắt đầu thi'}
            </button>}
          <button type="button" disabled={busy} className="block mx-auto text-blue-700 font-semibold" onClick={reset}>{card?'Nhập lại thẻ':'Chọn lại tên'}</button>
        </div>:<>
          <h2 className="text-2xl font-extrabold">Xin chào! Em tên là gì?</h2>
          <label className="flex items-center gap-2 border border-blue-200 rounded-xl px-4 focus-within:ring-2 ring-blue-300">
            <Search className="text-blue-700"/><input aria-label="Tìm tên của em" className="py-3 w-full text-lg outline-none" type="search" placeholder="Tìm tên của em…" value={search} onChange={e=>find(e.target.value)}/>
          </label>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map(row=><button key={row.token} className="flex gap-3 items-center rounded-2xl p-4 border border-blue-200 text-left hover:bg-blue-50 focus:ring-2 ring-blue-500"
              onClick={()=>{select(row);notice('')}}>
              <b className="grid place-items-center rounded-xl bg-blue-100 text-blue-800 w-11 h-11 shrink-0">{row.number}</b>
              <span className="font-bold text-lg break-words">{row.name}<small className="block text-slate-500 font-normal">{a.className}</small></span>
            </button>)}
          </div>
          {!filtered.length&&<p>Chưa tìm thấy tên. Em hãy kiểm tra lại lớp hoặc hỏi giáo viên.</p>}
        </>}
        {error&&<p role="alert" className="text-red-700 font-semibold text-center">{error}</p>}
      </div>
    </section>
  </main>
}

export function PinCards({classId,teacher,label}){
  const [cards,set]=useState([]);
  const [busy,wait]=useState(false);
  const [error,notice]=useState('');
  const preview=useRef(null);
  const [showSheet,toggleSheet]=useState(false);
  const [ready,setReady]=useState(null);
  const html=useMemo(()=>pinSheet(cards,label),[cards,label]);
  function close(){set([]);setReady(null);toggleSheet(false);notice('')}
  function print(){
    const frame=preview.current?.contentWindow;
    try{
      frame.focus();
      frame.print();
    }catch{
      notice('Không mở được hộp thoại in. Hãy thử lại bằng Chrome hoặc Edge trên máy tính.');
    }
  }
  async function load(reset){
    wait(true);notice('');
    try{
      const result=await staffSession(teacher,{action:'roster-cards',classId,reset});
      set(result.cards);
      if(!result.cards.length)notice('Lớp chưa có học sinh để in thẻ.');
    }
    catch(e){notice(e.message)}finally{wait(false)}
  }
  return <>
    <button type="button" disabled={busy} onClick={()=>load()} className="flex items-center gap-2 rounded-lg border border-blue-200 bg-white text-blue-800 px-3 py-2 font-bold"><LockKeyhole size={16}/>{busy?'Đang tạo thẻ…':'Thẻ phòng máy'}</button>
    {error&&!cards.length&&<span role="alert" className="text-red-700">{error}</span>}
    {!!cards.length&&<dialog ref={el=>{if(el&&!el.open)el.showModal()}} onCancel={close}
      className="m-auto px-5 pb-5 rounded-2xl backdrop:bg-slate-950/50 w-[min(94vw,850px)] max-h-[90dvh] overflow-y-auto">
      <div className="sticky top-0 bg-white py-4 space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <b className="mr-auto">Thẻ phòng máy · {label} ({cards.length})</b>
          <button type="button" className="text-blue-700 font-bold" onClick={()=>toggleSheet(v=>!v)}>{showSheet?'Danh sách':'Xem trước'}</button>
          <button type="button" className={primary} disabled={busy||ready!==html} onClick={print}>
            <Printer size={17}/>In / Lưu PDF</button>
          <button type="button" disabled={busy} onClick={close}>Đóng</button>
        </div>
        <p className="text-sm text-slate-600">Chọn A4 dọc, tỉ lệ 100%, tắt đầu và chân trang. Cắt theo nét đứt, tối đa 10 thẻ mỗi trang.</p>
        {error&&<p role="alert" className="text-red-700">{error}</p>}
      </div>
      <iframe ref={preview} title="Xem trước thẻ PIN A4" srcDoc={html}
        sandbox="allow-same-origin allow-modals" onLoad={e=>{if(e.currentTarget.contentDocument?.querySelector('article'))setReady(html)}}
        className={showSheet?'w-full h-[60dvh] border rounded-xl':'absolute w-px h-px opacity-0 pointer-events-none'}
        tabIndex={showSheet?0:-1} aria-hidden={!showSheet}/>
      <div className={showSheet?'hidden':'grid sm:grid-cols-2 gap-3'}>{cards.map(s=><div key={s.id} className="rounded-xl bg-blue-50 p-4">
        <article>EduTest AI · {label} · Số {s.number}
          <b className="block text-lg">{s.name}</b>Mã học sinh {s.code}
          <strong className="block text-xl text-blue-800">PIN {s.pin}</strong>
          <small>Em nhớ giữ bí mật mã của mình.</small>
        </article>
        <button type="button" disabled={busy} className="text-blue-700 mt-2" onClick={()=>{if(window.confirm('Đổi PIN của '+s.name+'? Mã cũ sẽ hết hiệu lực.'))load(s.id)}}>Cấp lại PIN</button>
      </div>)}</div>
    </dialog>}
  </>
}

export function RosterResults({teacher,assignment,students,results}){
  const [activity,set]=useState([]);
  const [error,warn]=useState('');
  async function refresh(){
    try{set((await staffSession(teacher,{action:'roster-status',classId:assignment.classId,assignment:assignment.id})).activity);warn('')}
    catch(e){warn(e.message)}
  }
  useEffect(()=>{refresh()},[assignment.id]);
  return <section className="space-y-2 overflow-auto">
    <div className="flex items-center gap-3"><b>Tiến độ theo học sinh</b><button className="text-blue-700" onClick={refresh}>Kiểm tra lượt đang làm</button></div>
    {error&&<p>{error}</p>}
    <table className="w-full text-left text-sm"><thead><tr><th>Học sinh</th><th>Trạng thái</th><th>Số lần nộp</th><th>Cao nhất</th></tr></thead>
      <tbody>{students.filter(s=>!s.archived&&!s.banned).map(s=>{
        const attempts=results.filter(r=>r.studentId===s.id&&r.source!=='paper');
        const scores=attempts.filter(r=>r.finalScore!=null).map(r=>Number(r.finalScore));
        const active=activity.some(x=>x.id===s.id&&x.attempt>attempts.length&&x.until>Date.now());
        return <tr className="border-t" key={s.id}><td className="py-2"><details><summary className="cursor-pointer">{s.fullName} · {s.studentCode}</summary>
          {attempts.map(r=><div key={r.id}>{new Date(r.submittedAt).toLocaleString('vi-VN')} · {r.finalScore??'Chờ chấm'}</div>)}</details></td>
          <td title={active?'Đã bắt đầu và còn trong thời gian làm bài':''}>{active?'Đang làm':attempts.length?'Đã nộp':'Chưa nộp'}</td><td>{attempts.length}</td><td>{scores.length?Math.max(...scores):'—'}</td></tr>
      })}</tbody></table>
  </section>
}
