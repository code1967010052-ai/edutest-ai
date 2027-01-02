import React,{useState,useEffect} from 'react';
import {KeyRound,Trash2,UserCog,Info,X} from 'lucide-react';
import {staffSession} from '../modules/listening/client';

function Units({units,ids,set,expanded}){
  if(expanded)return <section aria-label="Trung tâm được phân công">
    <div className="unit-heading"><strong>Trung tâm được phân công</strong><span aria-live="polite">Đã chọn {ids.length}/{units.length}</span></div>
    <div className="unit-list">{units.map(w=><label key={w.id}>
      <input type="checkbox" checked={ids.includes(w.id)} onChange={e=>set(e.target.checked?[...ids,w.id]:ids.filter(id=>id!==w.id))}/>
      <span><strong>{w.name}</strong>{w.type&&<small>{w.type}</small>}</span>
    </label>)}{!units.length&&'Chưa có trung tâm đang hoạt động.'}</div>
  </section>
  return <fieldset className="border rounded-xl p-3 space-y-2 max-h-56 overflow-auto">
    <legend className="font-bold px-1">Trung tâm được phân công</legend>
    {units.map(w=><label className="flex items-center gap-2" key={w.id}>
      <input type="checkbox" checked={ids.includes(w.id)} onChange={e=>set(e.target.checked?[...ids,w.id]:ids.filter(id=>id!==w.id))}/>
      {w.name} {w.type&&'('+w.type+')'}
    </label>)}
    {!units.length&&'Chưa có trung tâm đang hoạt động.'}
  </fieldset>
}

export function RoleDialog({teacher,account,workspaces,close,notify,onSaved}){
  const units=workspaces.filter(w=>!w.archived);
  const [ids,set]=useState(()=>units.filter(w=>(teacher.managedCenters||teacher.workspaceIds||[]).includes(w.id)).map(w=>w.id));
  const [role,choose]=useState(teacher.staffRole==='admin'?'admin':'teacher');
  const [error,warn]=useState(''),[busy,lock]=useState(false);
  async function save(){
    if(busy)return;
    lock(true);warn('');
    try{
      const selected=role==='admin'?ids:[];
      const saved=await staffSession(account.id,{action:'staff-role',id:teacher.id,role,ids:selected,previousRevision:teacher.authRevision||''});
      if(!saved?.ok||saved.id!==teacher.id||saved.staffRole!==role||!saved.authRevision||
         JSON.stringify(saved.managedCenters)!==JSON.stringify(selected))
        throw new Error('Máy chủ chưa xác nhận đúng quyền. Hãy tải lại trang và kiểm tra.');
      onSaved(teacher,{staffRole:saved.staffRole,managedCenters:saved.managedCenters,authRevision:saved.authRevision});
      const names=units.filter(w=>saved.managedCenters.includes(w.id)).map(w=>w.name);
      notify('Đã lưu quyền cho @'+teacher.username+' · '+(role==='admin'?'Quản trị '+names.length+' đơn vị ('+names.join(', ')+')':'Giáo viên')+'. Tài khoản cần đăng nhập lại.');
      close();
    }catch(e){warn(e.message)}finally{lock(false)}
  }
  const parts=(teacher.fullName||teacher.username).trim().split(/\s+/);
  const initials=(parts[0][0]+(parts.length>1?parts.at(-1)[0]:'')).toUpperCase();
  return <dialog aria-label="Phân quyền" className="role-sheet"
    ref={el=>{if(el&&!el.open)el.showModal()}} onCancel={e=>{e.preventDefault();if(!busy)close()}}>
    <fieldset disabled={busy}>
      <header><UserCog/><h2>Phân quyền tài khoản</h2><button type="button" aria-label="Đóng" onClick={close}><X/></button></header>
      <div className="role-content">
      <div className="role-person"><span className="staff-avatar">{initials}</span><div><strong>{teacher.fullName}</strong><p>@{teacher.username}</p></div></div>
      <label className="block font-bold">Vai trò phân quyền
      <select className="w-full font-medium" aria-label="Vai trò" value={role} onChange={e=>choose(e.target.value)}>
        <option value="teacher">Giáo viên</option><option value="admin">Quản trị viên trung tâm</option>
      </select></label>
      {role==='admin'?<>
        <p className="role-info"><Info/>Giữ các chức năng giáo viên và được tạo, xóa, khôi phục mật khẩu tài khoản giáo viên tại trung tâm được giao. Không được sửa lớp, đề hoặc kết quả của giáo viên khác.</p>
        <Units expanded units={units} ids={ids} set={set}/>
        {!ids.length&&<p>Chọn ít nhất một trung tâm để lưu.</p>}
      </>:<p className="role-info"><Info/>Giữ nguyên dữ liệu và các đơn vị giảng dạy của giáo viên. Quyền quản trị trung tâm sẽ bị gỡ.</p>}
      </div><p role="alert" className="text-red-700">{error}</p>
      <div className="role-actions"><button type="button" onClick={close}>Hủy</button>
        <button type="button" className="bg-blue-600 rounded-xl text-white p-3 disabled:opacity-50" disabled={role==='admin'&&!ids.length} onClick={save}>Lưu phân quyền</button>
      </div>
    </fieldset>
  </dialog>
}

export function ResetStaff({account,teacher,notify}){
  const [busy,lock]=useState(false),[legacy,show]=useState(false);
  async function reset(password){
    lock(true);
    try{
      await staffSession(account.id,{action:'staff-reset',id:teacher.id,password});
      notify('Đã khôi phục mật khẩu ban đầu cho '+teacher.username+'.');
      show(false);
    }catch(e){
      if(e.status===409&&account.id==='admin-root')show(true);
      else notify(e.message);
    }finally{lock(false)}
  }
  return <>
    <button type="button" disabled={busy} onClick={()=>{if(window.confirm('Khôi phục mật khẩu ban đầu cho '+teacher.username+'?'))reset()}}>
      <KeyRound size={16}/>Khôi phục mật khẩu</button>
    {legacy&&<dialog className="m-auto rounded-xl p-5 w-[min(90vw,430px)] backdrop:bg-slate-900/40"
      ref={el=>{if(el&&!el.open)el.showModal()}} onCancel={()=>show(false)}>
      <form className="space-y-4" onSubmit={e=>{e.preventDefault();reset(e.currentTarget.elements.initial.value)}}>
        <p>Chưa có mật khẩu ban đầu cho {teacher.username}. Đặt mật khẩu mới để đăng nhập và dùng cho các lần khôi phục tiếp theo.</p>
        <input className="w-full" type="password" name="initial" autoComplete="new-password" placeholder="Ít nhất 6 ký tự" minLength={6} required/>
        <div className="flex gap-3"><button type="button" onClick={()=>show(false)}>Hủy</button><button disabled={busy}>Đặt mật khẩu</button></div>
      </form>
    </dialog>}
  </>
}

export function CenterAccounts({account}){
  const [list,load]=useState({units:[],teachers:[]}),[ids,set]=useState([]);
  const [msg,notify]=useState(''),[search,find]=useState(''),[busy,lock]=useState(false);
  async function refresh(){
    try{load(await staffSession(account.id,{action:'staff-directory'}))}
    catch(e){load({units:[],teachers:[]});notify(e.message)}
  }
  useEffect(()=>{refresh()},[account.id]);
  async function run(body,success,form){
    lock(true);
    try{
      await staffSession(account.id,body);
      form?.reset();notify(success);await refresh();
    }catch(e){notify(e.message)}finally{lock(false)}
  }
  const rows=list.teachers.filter(t=>(t.fullName+' '+t.username).toLowerCase().includes(search.trim().toLowerCase()));
  return <div className="space-y-5">
    <p className="font-bold">{account.name} · Quản trị viên trung tâm</p>
    {msg&&<p role="status" className="rounded-xl bg-white border p-3">{msg}</p>}
    <div className="staff-grid">
      <section className="staff-box"><h2>Giáo viên ({rows.length})</h2>
        <input type="search" placeholder="Tìm tên hoặc tài khoản" className="w-full" value={search} onChange={e=>find(e.target.value)}/>
        {rows.map(t=><article key={t.id} className="staff-row">
          <strong>{t.fullName} · @{t.username}</strong>
          <p>{list.units.filter(w=>t.workspaceIds.includes(w.id)).map(w=>w.name).join(', ')}</p>
          <div className="staff-tools"><ResetStaff account={account} teacher={t} notify={notify}/>
            <button className="staff-delete" disabled={busy} aria-label={'Xóa '+t.username} onClick={()=>{
              if(window.confirm('Xóa tài khoản '+t.username+'? Đề và bài nộp được giữ nguyên.'))run({action:'staff-delete',id:t.id},'Đã xóa tài khoản '+t.username);
            }}><Trash2 size={18}/></button></div>
        </article>)}
        <p className="text-sm text-slate-600 mt-4">Tài khoản thuộc cả trung tâm khác do quản trị gốc quản lý.</p>
      </section>
      <section className="staff-box staff-create"><h2>Tạo tài khoản giáo viên</h2>
        <form onSubmit={e=>{
          e.preventDefault();
          const form=e.currentTarget;
          const values=Object.fromEntries(new FormData(form));
          run({action:'create',staffRole:'teacher',workspaceIds:ids,fullName:values.fullName.trim(),username:values.username.trim(),password:values.password.trim()},'Đã tạo tài khoản giáo viên '+values.username,form);
        }}><fieldset disabled={busy} className="space-y-4">
          <label className="block font-bold">Họ và tên<input name="fullName" className="block w-full" required/></label>
          <label className="block font-bold">Tên đăng nhập<input name="username" className="block w-full" required pattern="[^ ]+"/></label>
          <label className="block font-bold">Mật khẩu ban đầu<input name="password" type="password" autoComplete="new-password" minLength={6} className="block w-full" required/></label>
          <Units units={list.units} ids={ids} set={set}/>
          <button type="submit" disabled={!ids.length} className="bg-blue-600 rounded-xl text-white p-3 w-full disabled:opacity-50">+ Tạo tài khoản giáo viên</button>
        </fieldset></form>
      </section>
    </div>
  </div>
}
