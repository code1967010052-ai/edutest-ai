import React,{useState,useEffect} from 'react';
import {BookOpen,Search,Clock,ArrowRight,ExternalLink,Copy,X} from 'lucide-react';
import {matchesAssignment,studentRows} from '../studentAccess.js';

const colors={
  'Cần làm':'bg-blue-50 text-blue-700','Đang làm':'bg-amber-50 text-amber-800',
  'Đã nộp':'bg-emerald-50 text-emerald-800','Quá hạn':'bg-rose-50 text-rose-700',
  'Chưa mở':'bg-slate-100 text-slate-600'
};
const date=value=>new Date(value).toLocaleString('vi-VN',{hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit',year:'numeric'});

export default function StudentDesk({home,user,assignments,submissions,onOpen,onAll,onHistory,released}) {
  const [term,setTerm]=useState('');
  const [filter,setFilter]=useState('Tất cả');
  const [now,tick]=useState(Date.now);
  useEffect(()=>{const timer=setInterval(()=>tick(Date.now()),30000);return ()=>clearInterval(timer)},[]);
  const rows=studentRows(assignments,submissions,user,now);
  const pending=rows.filter(row=>row.canStart&&(row.resume||!row.latest));
  const found=rows.filter(({a})=>matchesAssignment(a,term));
  const groups={
    'Tất cả':found,'Cần làm':found.filter(r=>r.canStart&&(r.resume||!r.latest)),
    'Luyện tập':found.filter(({a})=>a.mode==='practice'),
    'Kiểm tra':found.filter(({a})=>a.mode!=='practice'),
    'Đã nộp':found.filter(r=>r.latest),'Quá hạn':found.filter(r=>r.status==='Quá hạn')
  };
  const summary=home&&!term.trim();
  const list=summary ? (pending.length?pending:rows).slice(0,5) : groups[home?'Tất cả':filter];
  return <section className="space-y-4 text-slate-900">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold">{home?'Chào '+user.name+'!':'Bài được giao'}</h1>
        <p className="text-sm mt-1 text-slate-600">{pending.length?'Em còn '+pending.length+' bài cần làm.':'Hiện em không có bài cần làm.'}</p>
      </div>
      <div className="relative w-full sm:max-w-sm">
        <Search size={18} className="absolute top-3.5 left-3 text-slate-500"/>
        <input type="search" aria-label="Tìm tên đề hoặc tên thầy cô" placeholder="Tìm tên đề hoặc tên thầy cô"
          value={term} onChange={e=>setTerm(e.target.value)} className="w-full bg-white border border-slate-200 text-sm pl-10 pr-4 py-3 rounded-2xl focus:ring-2 focus:ring-blue-500 outline-none"/>
      </div>
    </header>
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
      <div className="flex flex-wrap items-center gap-2 p-4 border-b border-slate-100">
        {home?<><h2 className="font-bold">{summary?(pending.length?'Ưu tiên làm trước':'Bài được giao'):'Kết quả tìm kiếm ('+list.length+')'}</h2>
          <button onClick={onAll} className="ml-auto text-blue-700 text-sm font-bold inline-flex items-center gap-1">Tất cả bài <ArrowRight size={16}/></button></>:
          Object.entries(groups).map(([label,items])=><button key={label} aria-pressed={filter===label} onClick={()=>setFilter(label)}
            className={'px-3 py-2 text-sm font-semibold rounded-xl '+(filter===label?'bg-blue-600 text-white':'text-slate-600 hover:bg-blue-50')}>
            {label} · {items.length}</button>)}
      </div>
      {!list.length&&<div className="text-center py-12 px-4 text-slate-500">
        <BookOpen className="mx-auto mb-3 text-blue-500"/>
        {term?'Không tìm thấy đề hoặc thầy cô phù hợp.':!rows.length?'Chưa có bài nào được giao.':'Chưa có bài trong mục này.'}
        {term&&<button className="block mx-auto mt-2 text-blue-700 font-bold" onClick={()=>setTerm('')}>Xóa tìm kiếm</button>}
      </div>}
      {list.map(({a,status,latest,canStart,resume,count})=><article key={a.id} className="flex flex-wrap gap-3 items-center p-4 md:p-5 border-b border-slate-100 last:border-0">
        <div className="hidden sm:block p-3 bg-blue-50 text-blue-700 rounded-2xl"><BookOpen size={22}/></div>
        <div className="min-w-0 flex-1 basis-56">
          <h3 className="font-bold break-words">{a.examTitle}</h3>
          <p className="text-sm text-slate-600 mt-1">{[a.mode==='practice'?'Luyện tập':'Kiểm tra',a.createdBy,a.subject,a.duration+' phút'].filter(Boolean).join(' · ')}</p>
          {(a.endTime||status==='Chưa mở')&&<p className="mt-1 flex items-center gap-1 text-xs text-slate-600"><Clock size={14}/>
            {status==='Chưa mở'?'Mở lúc '+date(a.startTime):'Hạn nộp '+date(a.endTime)}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className={'rounded-full text-xs font-bold px-3 py-1.5 '+colors[status]}>{status}</span>
          {latest&&<div>
            <div className="font-bold">{!released(a,a.showScoreMode||'after_submit')?'Chưa công bố':latest.finalScore==null?'Chờ chấm':latest.finalScore+' / '+a.totalScore+' điểm'}</div>
            <button className="text-blue-700 text-xs font-semibold" onClick={()=>onHistory(a.id)}>Lịch sử ({count})</button>
          </div>}
          {canStart&&<button className="px-4 py-2.5 bg-blue-600 text-white font-semibold rounded-xl hover:bg-blue-700" onClick={()=>onOpen(a)}>
            {resume?'Tiếp tục':latest?'Làm lại':'Làm bài'}</button>}
        </div>
      </article>)}
    </div>
    {!home&&<button onClick={()=>onHistory('')} className="text-sm text-blue-700 font-bold">Xem tất cả kết quả đã nộp</button>}
  </section>;
}

export function BrowserGuide({app,onContinue}) {
  const [hint,setHint]=useState(false);
  const [copied,setCopied]=useState(false);
  const url=window.location.href;
  async function copy(){
    try {await navigator.clipboard.writeText(url);setCopied(true)}
    catch {window.prompt('Sao chép đường link này để mở trong trình duyệt',url)}
  }
  function open(){
    setHint(true);
    if(/Android/i.test(navigator.userAgent)){
      const {host,pathname,search}=window.location;
      window.location.href='intent://'+host+pathname+search+'#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end';
    } else if(navigator.share){
      navigator.share({url}).catch(()=>{});
    }
  }
  return <main className="min-h-screen bg-blue-50 flex justify-center items-center p-4">
    <section className="bg-white max-w-md rounded-3xl p-6 shadow-lg space-y-4">
      <div className="flex items-center justify-between text-blue-700 font-bold">EduTest AI
        <button aria-label="Tiếp tục tại đây" onClick={onContinue}><X size={20}/></button></div>
      <h1 className="text-xl font-extrabold">Em đang mở bài trong {app}</h1>
      <p className="text-slate-600">Nên mở bằng trình duyệt trước khi bắt đầu để dễ quay lại bài đang làm.</p>
      <button onClick={open} className="flex items-center justify-center gap-2 w-full bg-blue-600 text-white py-3 rounded-xl font-bold"><ExternalLink size={18}/> Mở bằng trình duyệt</button>
      <div role="status" className={hint?'p-3 rounded-xl bg-blue-50 text-blue-900':'text-sm text-slate-700'}>
        {hint?'Nếu vẫn ở đây, hãy nhấn ':'Hoặc nhấn '}<strong>•••</strong> góc trên bên phải rồi chọn <strong>Mở bằng trình duyệt</strong>.
      </div>
      <button onClick={copy} className="flex items-center justify-center gap-2 w-full bg-slate-100 py-3 rounded-xl font-bold"><Copy size={16}/>{copied?'Đã sao chép link':'Sao chép link'}</button>
      <button onClick={onContinue} className="w-full py-2 text-blue-700 font-semibold">Tiếp tục tại đây</button>
    </section>
  </main>;
}
