import React,{useEffect,useRef,useState} from 'react';
import {summary} from './publishing.js';
import { ExamSteps, TeacherHeading } from '../../components/TeacherDesign.jsx';

const field='block w-full min-w-0 mt-1 rounded-xl border border-slate-300 px-3 py-2 bg-white text-slate-900';
const button='rounded-xl bg-blue-50 text-blue-800 px-4 py-3 font-bold';
function Group({title,children}){
  return <section className="teacher-panel p-4 space-y-3">
    <h3 className="font-bold text-blue-900">{title}</h3>{children}
  </section>;
}
function Limit({label,value,change}){
  const [custom,setCustom]=useState(value>3);
  return <label className="block">{label}
    <select className={field} value={custom?'custom':value} onChange={e=>{
      const other=e.target.value==='custom';setCustom(other);change(other?4:Number(e.target.value));
    }}>
      {[1,2,3,0].map(n=><option key={n} value={n}>{n?n+' lần':'Không giới hạn'}</option>)}
      <option value="custom">Tùy chỉnh</option>
    </select>
    {custom&&<input className={field} type="number" min={1} required value={value||''} onChange={e=>change(Number(e.target.value))}/>}
  </label>;
}

export default function Publishing({exam,classes,students,change,save,back,close,done}){
  const [search,find]=useState('');
  const [allowList,allow]=useState(false);
  const [message,notify]=useState('');
  const [busy,setBusy]=useState(false);
  const [selectAgain,setSelectAgain]=useState(false);
  const modeDialog=useRef(null);
  const c=exam.settings;
  const practice=c.mode==='practice';
  const card=c.audience==='roster'&&c.rosterMode==='card';
  const draft=exam.status!=='published' && !exam.liveOnly && !done;
  const freshCenter=exam.liveOnly&&exam.deliveryWorkspace!==exam.workspaceId&&!exam.deliveryId&&!done;
  const chooseMode=(draft||freshCenter)&&(!c.mode||selectAgain);
  useEffect(()=>{
    if(chooseMode&&!modeDialog.current?.open)modeDialog.current?.showModal?.();
  },[chooseMode]);
  const set=(key,value)=>{notify('');change({...exam,settings:{...c,[key]:value}})};
  const {cards,parts,files}=summary(exam);
  const url=window.location.origin+'/?exam='+encodeURIComponent(exam.deliveryId||exam.id);
  const byClass=c.audience==='class';
  const key=byClass?'classes':'students';
  const choices=(byClass?classes:students).filter(x=>!x.archived&&
    (byClass||[x.fullName||x.name,x.studentCode].join(' ').toLowerCase().includes(search.toLowerCase())));
  const toggle=(k,label)=><label className="flex items-center gap-3 py-1 cursor-pointer">
    <input className="w-5 h-5 shrink-0" type="checkbox" checked={!!c[k]} onChange={e=>set(k,e.target.checked)}/>{label}</label>;
  const input=(k,label,type='text')=><label>{label}<input className={field} type={type}
    required={k!=='classLabel'} min={1} value={c[k]??''} onChange={e=>set(k,type==='number'?Number(e.target.value):e.target.value)}/></label>;
  async function persist(publish){
    if(busy)return;
    if(publish&&!card&&c.audience==='roster'&&!exam.password&&!c.passwordRef&&!allowList){
      notify('Hãy đặt mật khẩu đề hoặc xác nhận cho phép người có liên kết xem danh sách lớp.');return;
    }
    setBusy(true);notify('');
    try{await save(publish);notify(publish?'':'Đã lưu bản nháp trong kho đề.')}
    catch(e){notify('Không lưu được. '+e.message)}
    finally{setBusy(false)}
  }
  return <div className="w-full max-w-4xl mx-auto min-w-0 text-slate-800 space-y-4 break-words">
    <TeacherHeading>{done ? c.title : practice?'Thiết lập bài luyện tập':'Thiết lập bài thi'}</TeacherHeading>
    <ExamSteps current={done ? 4 : 3} />
    {chooseMode&&<dialog ref={modeDialog} aria-labelledby="publish-mode-heading" onCancel={e=>{e.preventDefault();back();}}
      className="w-[min(92vw,32rem)] rounded-2xl border border-blue-200 bg-white p-6 text-slate-900 shadow-xl backdrop:bg-slate-900/50">
      <h2 id="publish-mode-heading" className="text-xl font-bold mb-4">Bạn muốn dùng đề này để làm gì?</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <button type="button" className={button} onClick={()=>{
          change({...exam,settings:{...c,...(card?{lab:false,rosterMode:'code'}:{}),...(!c.mode?{maxAttempts:0,review:true}:{}),mode:'practice'}});
          setSelectAgain(false);
        }}>Giao bài luyện tập</button>
        <button type="button" className={button} onClick={()=>{set('mode','exam');setSelectAgain(false);}}>Tổ chức kiểm tra</button>
      </div>
      <button type="button" className="mt-4 underline" onClick={back}>{exam.loanId?'Về kho đề':'Quay lại chỉnh sửa đề'}</button>
    </dialog>}
    {exam.liveOnly&&!done&&<p>Thiết lập giao bài chỉ áp dụng tại đơn vị đang chọn. Nội dung đề được dùng chung giữa các đơn vị.</p>}
    <p>{cards} câu · {parts} thành phần tính điểm · {exam.totalScore} điểm · {files} tệp âm thanh</p>
    {done?<Group title="Xuất bản thành công">
      <p>{c.duration} phút · {exam.targetLabel}</p>
      <input className={field} readOnly value={url} onFocus={e=>e.target.select()}/>
      <div className="flex flex-wrap gap-2">
        <button className={button} onClick={async()=>{try{await navigator.clipboard.writeText(url);notify('Đã sao chép')}catch{notify('Hãy chọn và sao chép đường link ở trên.')}}}>Sao chép đường link</button>
        <a className={button} href={url} target="_blank" rel="noreferrer">{practice?'Mở bài luyện tập':'Mở bài thi'}</a>
        <button className={button} onClick={close}>Về kho đề</button>
        {!exam.loanId&&<button className={button} onClick={()=>{notify('');change(exam)}}>Chỉnh sửa thiết lập</button>}
      </div>
    </Group>:<form onSubmit={e=>{e.preventDefault();persist(true)}}>
      <fieldset disabled={busy||chooseMode} className="min-w-0 space-y-4">
        <Group title="Thông tin chung">
          {input('title',practice?'Tên bài luyện tập':'Tên bài thi')}
          <div className="grid gap-3 sm:grid-cols-2">
            <label>Khối lớp<select className={field} value={c.grade} onChange={e=>set('grade',e.target.value)}>
              {Array.from({length:12},(_,i)=><option key={i}>Lớp {i+1}</option>)}
            </select></label>
            {input('subject','Môn học')}{input('classLabel','Lớp')}{input('duration','Thời gian (phút)','number')}
          </div>
          {practice&&<div className="grid gap-3 sm:grid-cols-2">
            <label>Mở bài từ<input type="datetime-local" className={field} value={c.startTime||''} onChange={e=>set('startTime',e.target.value)}/></label>
            <label>Đóng bài lúc<input type="datetime-local" className={field} value={c.endTime||''} onChange={e=>set('endTime',e.target.value)}/></label>
          </div>}
        </Group>
        <Group title={practice?'Đối tượng luyện tập':'Đối tượng dự thi'}>
          <select className={field} aria-label="Đối tượng dự thi" value={card?'card':c.audience} onChange={e=>{
            const audience=e.target.value;allow(false);
            if(audience==='card'||audience==='roster'){
              change({...exam,settings:{...c,audience:'roster',classes:c.classes.slice(0,1),
                rosterMode:audience==='card'?'card':'code',lab:audience==='card'}});
            }else change({...exam,settings:{...c,audience,...(card?{lab:false,rosterMode:'code'}:{})}});
          }}>
            <option value="public">Ai có đường link đều có thể làm (không cần đăng nhập)</option>
            <option value="everyone">Học sinh có đường link và tài khoản (cần đăng nhập)</option>
            <option value="roster">Giao theo lớp – Chọn tên học sinh</option>
            {!practice&&<option value="card">Thi phòng máy – Mã học sinh và PIN</option>}
            <option value="class">Giao theo lớp học (có tài khoản)</option><option value="students">Giao theo học sinh</option>
          </select>
          {c.audience==='roster'&&<div className="rounded-xl bg-blue-50 p-4 space-y-3">
            <label className="block">Lớp nhận bài
              <select required className={field} value={c.classes[0]||''} onChange={e=>{allow(false);set('classes',[e.target.value])}}>
                <option value="">Chọn lớp</option>
                {classes.filter(x=>!x.archived).map(x=><option key={x.id} value={x.id}>{x.name} · {students.filter(s=>s.classId===x.id&&!s.archived&&!s.banned).length} học sinh</option>)}
              </select>
            </label>
            {card?<div className="space-y-2 text-blue-900">
              <strong>Vào thi bằng thẻ phòng máy</strong>
              <p>Vào Lớp học → Thẻ phòng máy để in và cắt thẻ. Học sinh nhập mã học sinh và PIN trên thẻ, không cần chọn tên.</p>
              <p>Sau khi nộp bài thành công, máy tự đăng xuất để đón học sinh tiếp theo.</p>
            </div>:<>
            <strong className="block">Xác nhận danh tính</strong>
            {[['name','Chỉ chọn tên'],['code','Chọn tên và nhập mã học sinh']].map(([id,label])=>
              <label className="flex gap-2 items-center" key={id}><input type="radio" name="rosterMode" checked={c.rosterMode===id} onChange={()=>set('rosterMode',id)}/>{label}</label>)}
            {c.rosterMode==='pin'&&<p>Đề cũ vẫn dùng PIN. Chọn một cách xác nhận ở trên để thay đổi.</p>}
            {c.rosterMode==='name'&&<p className="text-amber-800">Học sinh có thể chọn nhầm hoặc chọn tên bạn khác. Nên dùng mã học sinh khi kiểm tra.</p>}
            {!exam.password&&!c.passwordRef&&<div className="rounded-xl bg-white p-3 space-y-2 text-amber-900">
              <p>Nên đặt mật khẩu đề bên dưới để bảo vệ danh sách lớp.</p>
              <label className="flex items-start gap-2"><input className="mt-1" type="checkbox" checked={allowList} onChange={e=>allow(e.target.checked)}/>Cho phép người có liên kết xem tên học sinh mà không cần mật khẩu lớp</label>
            </div>}
            </>}
          </div>}
          {c.audience==='public'&&<p className="text-sm text-blue-800">Học sinh chỉ cần nhập họ tên. Lượt của khách được tính theo tên trên từng trình duyệt. Để giới hạn theo tài khoản, hãy chọn chế độ cần đăng nhập.</p>}
          {(byClass||c.audience==='students')&&<>
            {!byClass&&<input className={field} placeholder="Tìm tên hoặc mã học sinh" value={search} onChange={e=>find(e.target.value)}/>}
            <div className="max-h-56 overflow-auto">{choices.map(x=><label key={x.id} className="flex gap-2 p-2">
              <input type="checkbox" checked={c[key].includes(x.id)} onChange={e=>set(key,e.target.checked?[...c[key],x.id]:c[key].filter(id=>id!==x.id))}/>
              {x.fullName||x.name} {x.studentCode}</label>)}</div>
            <button type="button" className={button} onClick={()=>set(key,[])}>Bỏ chọn ({c[key].length})</button>
          </>}
          {!practice&&!card&&toggle('lab','Thi tại phòng máy · Đăng xuất học sinh sau khi nộp thành công')}
        </Group>
        <Group title="Quy định làm bài">
          <Limit label="Số lần làm bài" value={c.maxAttempts} change={n=>set('maxAttempts',n)}/>
          <label className="block">{c.audience==='roster'&&!card?'Mật khẩu đề để xem danh sách lớp':'Mật khẩu đề thi (tùy chọn)'}
            <input type="password" autoComplete="new-password" className={field} value={exam.password||''}
              placeholder={c.passwordRef?'Đã đặt · Nhập để thay thế':'Không yêu cầu'}
              onChange={e=>change({...exam,password:e.target.value})}/>
          </label>
          {c.passwordRef&&<button type="button" className={button} onClick={()=>set('passwordRef','')}>Gỡ mật khẩu</button>}
          {!practice&&toggle('monitor','Giám sát màn hình · Chỉ ghi sự kiện trình duyệt phát hiện được')}
          {toggle('shuffleQuestions','Đảo thứ tự câu hỏi độc lập trong cùng Task')}
          {toggle('shuffleOptions','Đảo thứ tự đáp án lựa chọn')}
          {!!files&&<Limit label="Số lượt phát tối đa cho mỗi tệp nghe" value={c.plays} change={n=>set('plays',n)}/>}
          {practice&&toggle('practiceAnswers','Hiện đáp án đúng sau khi học sinh kiểm tra từng câu')}
        </Group>
        <Group title="Sau khi nộp bài">
          {toggle('score','Cho học sinh xem điểm')}
          {toggle('review','Cho học sinh xem lại đề thi và đáp án đúng')}
        </Group>
        <div className="flex flex-wrap gap-2">
          {(draft||freshCenter)&&<button type="button" className={button} onClick={()=>setSelectAgain(true)}>Đổi hình thức xuất bản</button>}
          {!exam.loanId&&!exam.liveOnly&&<button type="button" className={button} onClick={back}>Quay lại chỉnh sửa đề</button>}
          {!exam.loanId&&!exam.liveOnly&&<button type="button" className={button} onClick={()=>persist(false)}>Lưu bản nháp</button>}
          <button type="button" className={button} onClick={close}>Về kho đề</button>
          <button className="rounded-xl px-5 py-3 bg-blue-600 text-white font-bold" type="submit">{exam.liveOnly?'Lưu thiết lập':practice?'Xuất bản bài luyện tập':'Xuất bản bài thi'}</button>
        </div>
      </fieldset>
    </form>}
    <p role="status">{busy?'Đang lưu…':message}</p>
  </div>;
}
