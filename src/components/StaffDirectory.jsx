import {RoleDialog,ResetStaff} from './StaffRoles';
import React,{useState,useEffect} from 'react';
import {Lock,Search,Trash2,UserCog} from 'lucide-react';
import {staffSession} from '../modules/listening/client';
import {TeacherLimit} from './ExamLimit';
import './staffDirectory.css';

const normalize=s=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replaceAll('đ','d').trim();
export default function StaffDirectory({account,teachers,rootName,rootLogin,onSaved,remove,workspaces=[]}){
  const [editing,edit]=useState(null);
  const [query,search]=useState(''),[role,filter]=useState(''),[page,go]=useState(0);
  const [limits,set]=useState({}),[warning,warn]=useState(''),[busy,lock]=useState('');
  const all=[{id:'admin-root',fullName:rootName,username:rootLogin,staffRole:'admin'},...teachers];
  const matches=all.filter(t=>(!role||(t.staffRole==='admin'?'admin':'teacher')===role)&&normalize([t.fullName,t.username].join(' ')).includes(normalize(query)));
  const index=Math.min(page,Math.max(0,Math.ceil(matches.length/10)-1));
  const rows=matches.slice(index*10,index*10+10);
  const ids=JSON.stringify(rows.map(t=>t.id).filter(id=>id!=='admin-root'));
  useEffect(()=>{
    const keys=JSON.parse(ids);
    if(!keys.length)return;
    let live=true;
    const timer=setTimeout(async()=>{
      try{
        const result=await staffSession(account.id,{action:'staff-audio',ids:keys});
        if(live)set(result.limits||{});
      }catch(e){if(live)warn(e.message)}
    },250);
    return ()=>{live=false;clearTimeout(timer)};
  },[ids,account.id]);
  async function openRole(t){
    lock(t.id);warn('Đang lấy quyền hiện tại…');
    try{
      const current=await staffSession(account.id,{action:'staff-role-read',id:t.id});
      if(current?.id!==t.id||!['teacher','admin'].includes(current.staffRole)||
        typeof current.authRevision!=='string'||!(current.managedCenters===null||Array.isArray(current.managedCenters)))
        throw new Error('Chưa lấy được quyền hiện tại. Vui lòng tải lại trang.');
      onSaved(t,current);
      edit({...t,...current});
      warn('');
    }catch(e){warn(e.message)}finally{lock('')}
  }
  async function update(t,unlimited){
    lock(t.id);warn('');
    try{
      await staffSession(account.id,{action:'grant',id:t.id,unlimited});
      set(prev=>({...prev,[t.id]:unlimited}));
      warn('Đã cập nhật quyền của '+t.username+'.');
    }catch(e){warn(e.message)}finally{lock('')}
  }
  return <section className="staff-box">
    {editing&&<RoleDialog onSaved={onSaved} account={account} teacher={editing} workspaces={workspaces} close={()=>edit(null)} notify={warn}/>}
    <h2>Danh sách nhân sự ({matches.length})</h2>
    <div className="staff-search">
      <label className="relative"><Search size={19} className="absolute left-3 top-3"/>
        <input type="search" aria-label="Tìm tên hoặc tài khoản" placeholder="Tìm tên hoặc tài khoản" value={query} onChange={e=>{search(e.target.value);go(0)}}/>
      </label>
      <select aria-label="Lọc vai trò" value={role} onChange={e=>{filter(e.target.value);go(0)}}>
        <option value="">Tất cả vai trò</option><option value="teacher">Giáo viên</option><option value="admin">Quản trị viên</option>
      </select>
    </div>
    {warning&&<p role="status" className="my-3 text-sm">{warning}</p>}
    {!rows.length&&<p className="py-8 text-center">Không tìm thấy tài khoản phù hợp.</p>}
    {rows.map(t=>{
      const root=t.id==='admin-root',admin=t.staffRole==='admin';
      const name=t.fullName||t.username||'—',parts=name.trim().split(/\s+/);
      const initials=root?'QT':(parts[0][0]+(parts.length>1?parts.at(-1)[0]:'')).toUpperCase();
      return <article key={t.id} className={'staff-row'+(root?' staff-root':'')}>
        <div className="staff-who">
          <span className="staff-avatar">{initials}</span>
          <div className="break-words min-w-0"><strong>{name}</strong><p className="text-slate-600">Tài khoản: {t.username}</p></div>
          <span className={admin?'bg-purple-100 text-purple-800':'bg-green-100 text-green-800'}>{root?'Quản trị gốc':admin?'Quản trị trung tâm':'Giáo viên'}</span>
          {root&&<span className="ml-auto bg-slate-200 text-slate-700 flex items-center gap-2" title="Tài khoản gốc được bảo vệ"><Lock size={16}/>Đã khóa</span>}
        </div>
        {!root&&<div className="staff-tools">
          {admin&&<div className="staff-centers">{t.managedCenters?.length?workspaces.filter(w=>t.managedCenters.includes(w.id)).map(w=><span key={w.id}>{w.name}</span>):'Chưa phân công'}</div>}
          {account.id==='admin-root'&&<>
            <button type="button" disabled={!!busy} onClick={()=>openRole(t)}><UserCog size={18}/>Phân quyền</button>
            <ResetStaff account={account} teacher={t} notify={warn}/>
          </>}
          {!admin&&<TeacherLimit key={t.examDailyLimit} account={account} teacher={t}/>}
          <label className="staff-audio">Âm thanh
            <select aria-label={'Âm thanh '+t.username} disabled={!!busy} value={limits[t.id]??''} onChange={e=>update(t,e.target.value==='true')}>
              <option disabled value="">Chọn hạn mức</option><option value="true">Không giới hạn</option><option value="false">15 lượt/ngày</option>
            </select>
          </label>
          <button type="button" className="staff-delete" aria-label={'Xóa '+t.username} title="Xóa tài khoản" disabled={!!busy}
            onClick={async()=>{if(window.confirm('Xóa tài khoản '+t.username+'?')){try{await remove(t.id)}catch(e){warn(e.message)}}}}><Trash2 size={19}/></button>
        </div>}
      </article>
    })}
    {matches.length>10&&<div className="flex justify-between mt-4"><button disabled={!index} onClick={()=>go(index-1)}>← Trước</button>{index+1} / {Math.ceil(matches.length/10)}<button disabled={(index+1)*10>=matches.length} onClick={()=>go(index+1)}>Sau →</button></div>}
  </section>
}
