import React, {useState} from 'react';
import {ArrowLeft, CheckSquare, Clock, Download, Edit3, FileText, Filter, LayoutGrid, List, Search, Share2, Trash2, Trophy, Users} from 'lucide-react';
import { TeacherArt } from './TeacherDesign.jsx';
import {compareSubmissionNames, matchesSubmissionName} from './submissionNames.js';

const control = 'inline-flex items-center gap-2 border border-slate-200 rounded-lg bg-white py-2 px-3 text-xs font-semibold hover:bg-blue-50 disabled:opacity-50';
const menu = 'w-full flex items-center gap-2.5 px-3.5 py-2.5 hover:bg-slate-100 text-slate-800 font-semibold text-sm rounded-xl';
const time = value => value == null ? '—' : Math.floor(value/60)+' phút '+value%60+' giây';
const date = value => value ? new Date(value).toLocaleString('vi-VN') : '—';

function audience(assignment) {
  if (!assignment) return 'Chưa giao bài';
  if (assignment.targetType === 'public') return 'Ai có đường link';
  if (assignment.targetType === 'everyone') return 'Học sinh có tài khoản';
  return assignment.className || 'Học sinh được chỉ định';
}

export default function ExamResults({exam,assignments,submissions,classes,onView,onDelete,onSetup,
  loadExcel,manage,previewButton,gradeButton,editButtons,assignButton,sheetButton,children}) {
  const [page,setPage] = useState('results');
  const [term,setTerm] = useState('');
  const [nameOrder,setNameOrder] = useState('');
  const [group,setGroup] = useState('');
  const [round,setRound] = useState('');
  const [filter,setFilter] = useState('');
  const [filtersOpen,setFiltersOpen] = useState(false);
  const [compact,setCompact] = useState(false);
  const [selected,setSelected] = useState([]);
  const [notice,setNotice] = useState('');
  if(!manage) return <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
    <aside className="lg:col-span-4 bg-white border rounded-2xl p-5 space-y-3">
      <h2 className="font-bold text-lg">{exam.title}</h2>
      {previewButton}{sheetButton}{editButtons}
    </aside>
    {children}
  </div>;
  const rounds = assignments.filter(a=>a.examId===exam.id).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
  const current = rounds.find(a=>a.id===round) || rounds[0];
  const classNames = new Map(classes.map(c=>[c.id,c.name]));
  const counters = new Map();
  const rows = submissions.filter(s=>s.examId===exam.id && (!round || s.assignmentId===round))
    .sort((a,b)=>Date.parse(a.submittedAt)-Date.parse(b.submittedAt)).map(sub=>{
      const key = JSON.stringify([sub.assignmentId, sub.studentId]);
      const number = (counters.get(key)||0)+1;
      const paper = sub.source==='paper';
      if(!paper) counters.set(key,number);
      const className = sub.classId ? classNames.get(sub.classId)||'Lớp cũ' : 'Tự do';
      return {sub,className,attempt:paper?'Phiếu giấy':sub.attempt||number};
    }).reverse();
  const found = rows.filter(({sub,className})=>
    (!group || className===group) && (!filter || sub.status===filter) &&
    matchesSubmissionName(sub,term));
  const ranking = page==='rank';
  const sorted = found.filter(r=>r.sub.finalScore!=null).sort((a,b)=>
    b.sub.finalScore-a.sub.finalScore || (a.sub.durationSeconds??Infinity)-(b.sub.durationSeconds??Infinity));
  const best = new Map();
  for(const row of sorted) if(!best.has(row.sub.studentId)) best.set(row.sub.studentId,row);
  const visible = ranking ? [...best.values()] : nameOrder
    ? [...found].sort((a,b)=>compareSubmissionNames(a.sub,b.sub,nameOrder))
    : found;
  const chosen = visible.filter(r=>selected.includes(r.sub.id));
  const all = visible.length>0 && chosen.length===visible.length;
  function change(setter,value){
    setter(value);
    setSelected([]);
    setNotice('');
  }
  async function exportExcel(){
    try {
      const XLSX = await loadExcel();
      const records = (chosen.length?chosen:visible).map(({sub,className,attempt})=>({
        'Họ và tên':sub.studentName,'Mã học sinh':sub.studentCode||'','Lớp':className,
        'Đề thi':sub.examTitle,'Mã giao bài':sub.assignmentId,'Lần thi':attempt,
        'Điểm':sub.finalScore??'Chờ chấm','Thời gian làm bài':time(sub.durationSeconds),
        'Nộp lúc':date(sub.submittedAt)
      }));
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book,XLSX.utils.json_to_sheet(records),'Kết quả');
      XLSX.writeFile(book,'Bang-diem-'+exam.title.replace(/[\\/:*?"<>|]/g,'-')+'.xlsx');
    } catch {setNotice('Chưa xuất được Excel. Hãy kiểm tra kết nối và thử lại.')}
  }
  async function share(){
    if(!current) return onSetup();
    const url=window.location.origin+'/?exam='+encodeURIComponent(current.shareCode||current.id);
    try {await navigator.clipboard.writeText(url);setNotice('Đã sao chép link làm bài.')}
    catch {window.prompt('Sao chép link làm bài',url)}
  }
  return <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
    <aside className="teacher-panel xl:col-span-5 p-4 sm:p-5 space-y-4">
      <div className="flex gap-3 items-start">
        <span className="teacher-stat-icon violet"><FileText size={30} aria-hidden="true" /></span>
        <div className="space-y-2 min-w-0">
          <h2 className="teacher-panel-title break-words">{exam.title}</h2>
          <div className="teacher-report-meta text-sm">
            <span><List size={15} /> {exam.questions?.length || 0} câu hỏi</span>
            <span><Clock size={15} /> {exam.duration} phút</span>
            <span><Trophy size={15} /> {exam.totalScore} điểm</span>
          </div>
        </div>
      </div>
      <div className="teacher-exam-actions grid grid-cols-2 gap-2">
        <button className="teacher-outline" title="Sao chép link làm bài" onClick={share}><Share2 size={16}/> Link học sinh</button>
        <button className="teacher-outline text-red-700" onClick={onDelete}><Trash2 size={16}/> Xóa đề này</button>
        {previewButton}{gradeButton}
        <button className={menu} onClick={()=>change(setPage,ranking?'results':'rank')}><Trophy size={16}/>{ranking?'Danh sách đã thi':'Bảng xếp hạng'}</button>
        {editButtons}{assignButton}
      </div>
      <div className="border-t pt-3 px-2 text-sm">
        <div className="flex justify-between items-center text-xs font-bold">GIAO CHO
          <button onClick={onSetup} className="flex gap-1 items-center text-blue-700"><Edit3 size={14}/> Sửa</button>
        </div>
        <div className="flex items-center gap-2 pt-2"><Users size={16}/>{audience(current)}</div>
        {rounds.length>1&&<select aria-label="Đợt giao bài" className="mt-2 w-full border rounded-lg p-2" value={round} onChange={e=>change(setRound,e.target.value)}>
          <option value="">Tất cả đợt · Chia sẻ đợt mới nhất</option>
          {rounds.map(a=><option key={a.id} value={a.id}>{date(a.createdAt)} · {audience(a)}</option>)}
        </select>}
      </div>
      <div className="border-t pt-2">
        <button className={menu} onClick={()=>change(setPage,page==='content'?'results':'content')}><FileText size={16}/>{page==='content'?'Danh sách đã thi':'Nội dung đề & Đáp án'}</button>
        <details><summary className="cursor-pointer px-3 py-2 text-sm font-bold text-blue-700">Xuất file</summary>
          {sheetButton}
          <button disabled={!visible.length} className={menu+' disabled:opacity-50'} onClick={exportExcel}><Download size={16}/>Xuất bảng điểm Excel ({chosen.length||visible.length})</button>
        </details>
        {notice&&<p role="status" className="text-sm text-blue-700 p-2">{notice}</p>}
      </div>
    </aside>
    {page==='content'?children:<section className="teacher-panel xl:col-span-7 min-h-[57vh] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="teacher-panel-title w-full flex gap-2 items-center">
          {ranking&&<button aria-label="Trở lại danh sách" onClick={()=>change(setPage,'results')}><ArrowLeft size={18}/></button>}
          {ranking?'Bảng xếp hạng':'Danh sách đã thi'} ({visible.length}/{ranking?new Set(rows.filter(r=>r.sub.finalScore!=null).map(r=>r.sub.studentId)).size:rows.length})
        </h2>
        <label className="flex items-center gap-2 border rounded-lg px-3 text-slate-500 min-w-0">
          <Search size={15}/><input type="search" aria-label="Tìm theo tên hoặc mã học sinh" className="text-sm py-2 min-w-0" placeholder="Tìm tên hoặc mã học sinh" value={term} onChange={e=>change(setTerm,e.target.value)}/>
        </label>
        {!ranking&&<select aria-label="Sắp xếp bài nộp" value={nameOrder} className={control} onChange={e=>setNameOrder(e.target.value)}>
          <option value="">Mới nộp trước</option>
          <option value="az">Họ tên A–Z</option>
          <option value="za">Họ tên Z–A</option>
        </select>}
        <button className={control} aria-expanded={filtersOpen} onClick={()=>setFiltersOpen(!filtersOpen)}><Filter size={15}/>Bộ lọc{filter?' •':''}</button>
        <button className={control} aria-label={compact?'Dạng thẻ':'Dạng danh sách'} onClick={()=>setCompact(!compact)}>{compact?<LayoutGrid size={16}/>:<List size={16}/>}</button>
      </div>
      <div className="flex items-center gap-3 flex-wrap text-xs">
        <button className={control} disabled={!visible.length} onClick={()=>setSelected(all?[]:visible.map(row=>row.sub.id))}><CheckSquare size={15}/>{all?'Bỏ chọn tất cả':'Chọn tất cả'}</button>
        <select aria-label="Lọc theo lớp" value={group} className={control} onChange={e=>change(setGroup,e.target.value)}>
          <option value="">Tất cả lớp</option>
          {[...new Set(rows.map(r=>r.className))].map(name=><option key={name}>{name}</option>)}
        </select>
        {filtersOpen&&<select aria-label="Trạng thái chấm" value={filter} className={control} onChange={e=>change(setFilter,e.target.value)}>
          <option value="">Tất cả trạng thái</option><option value="graded">Đã chấm</option><option value="pending_grading">Chờ chấm</option>
        </select>}
        {chosen.length>0&&<button className="font-bold text-blue-700" onClick={exportExcel}>Xuất Excel ({chosen.length})</button>}
        <span className="ml-auto text-slate-500">{new Set(visible.map(r=>r.sub.studentId)).size} học sinh · {visible.length} lượt{ranking?' tốt nhất':''}</span>
      </div>
      {!visible.length && <div className="teacher-inbox">
        {!rows.length && <TeacherArt name="inbox" />}
        <p>{rows.length ? 'Không có bài phù hợp.' : 'Chưa có học sinh nộp bài.'}</p>
      </div>}
      <div className={compact?'space-y-2':'grid gap-3'} style={compact?undefined:{gridTemplateColumns:'repeat(auto-fill,minmax(min(100%, 270px),1fr))'}}>
        {visible.map(({sub,attempt,className},index)=>{
          const checked=selected.includes(sub.id);
          return <article key={sub.id} className={'p-3 rounded-xl border text-sm '+(checked?'border-blue-500 bg-blue-50':'border-slate-100 bg-slate-50')+(compact?' flex flex-wrap items-center gap-3':' space-y-3')}>
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <input type="checkbox" aria-label={'Chọn '+sub.studentName+' '+attempt} checked={checked}
                onChange={()=>setSelected(checked?selected.filter(id=>id!==sub.id):[...selected,sub.id])}/>
              <span className="rounded-full bg-white text-blue-800 font-bold w-9 h-9 grid place-items-center shrink-0">{ranking?'#'+(index+1):sub.studentName?.trim().split(/\s+/).slice(-2).map(n=>n[0]).join('').toUpperCase()}</span>
              <div className="min-w-0"><h3 className="font-bold break-words">{sub.studentName}</h3>
                <p className="text-xs text-slate-600">{className} · {sub.source==='paper'?attempt:'Lần thi '+attempt}</p>
              </div>
              <strong className="ml-auto text-blue-800">{sub.finalScore==null?'Chờ chấm':sub.finalScore+' điểm'}</strong>
            </div>
            <div className="text-xs text-slate-600 space-y-1">
              <p className="flex justify-between gap-2">Thời gian làm bài <span>{time(sub.durationSeconds)}</span></p>
              <p className="flex justify-between gap-2">Nộp lúc <span>{date(sub.submittedAt)}</span></p>
            </div>
            <button className={control+' text-blue-700 justify-center '+(compact?'':'w-full')} onClick={()=>onView(sub)}>Xem bài thi</button>
          </article>;
        })}
      </div>
    </section>}
  </div>;
}
