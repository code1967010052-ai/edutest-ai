import React,{useRef,useState} from 'react';
import {staffSession} from '../modules/listening/client';

export default function StaffCreateForm({account,payload,teachers,notify,onCreated,children}){
  const [busy,setBusy]=useState(false);
  const [verify,setVerify]=useState(false);
  const [error,setError]=useState('');
  const locked=useRef(false);
  const role=payload.staffRole==='admin'?'quản trị viên':'giáo viên';
  async function submit(event,renew=false){
    event.preventDefault();
    if(locked.current)return;
    const username=payload.username.toLowerCase();
    if(!username||!payload.fullName||payload.password.length<6)
      return notify('Lỗi: Nhập họ tên, tên đăng nhập và mật khẩu từ 6 ký tự.');
    if(username==='admin'||teachers.some(t=>t.username?.toLowerCase()===username)){
      setVerify(false);
      return notify('Lỗi: Tên đăng nhập này đã tồn tại.');
    }
    locked.current=true;
    setBusy(true);notify('');setError('');
    try{
      if(renew){
        const input=event.currentTarget.elements.namedItem('adminPassword');
        const password=input.value.trim();
        input.value='';
        const user=await staffSession(account.id,{action:'login',id:account.id,username:account.username,password});
        if(user.uid!==account.id||!user.manager)throw Error('Tài khoản không có quyền tạo nhân sự.');
      }
      // Only an explicit session rejection before creation prompts re-authentication.
      try{
        await staffSession(account.id,payload);
      }catch(e){
        if(e.status===401&&!renew){setVerify(true);return}
        setVerify(false);
        notify('Lỗi: '+(e.status===401?'Không duy trì được phiên. Hãy kiểm tra cookie và đăng nhập lại.':e.message));
        return;
      }
      setVerify(false);
      onCreated();
    }catch(e){
      setError(e.status===401?'Không xác thực được. Kiểm tra mật khẩu quản trị viên.':e.message);
    }finally{locked.current=false;setBusy(false)}
  }
  return <>
    <form onSubmit={e=>submit(e)}>
      <fieldset disabled={busy||verify} className="min-w-0 space-y-3.5">
        {children}
        <button type="submit" className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm rounded-xl shadow-sm disabled:opacity-60">
          {busy?'Đang xử lý…':'+ Tạo tài khoản '+role}
        </button>
      </fieldset>
    </form>
    {verify&&<dialog ref={el=>{if(el&&!el.open)el.showModal()}} aria-labelledby="staff-verify-heading"
      className="m-auto w-[min(92vw,26rem)] rounded-2xl p-6 text-slate-900 backdrop:bg-slate-950/50"
      onCancel={e=>{e.preventDefault();if(!busy)setVerify(false)}}>
      <form className="space-y-4" onSubmit={e=>submit(e,true)}>
        <h3 id="staff-verify-heading" className="text-lg font-bold">Xác thực lại quản trị viên</h3>
        <p className="text-sm">Phiên đăng nhập không còn hợp lệ. Thông tin tạo tài khoản {role} <b>{payload.username}</b> vẫn được giữ.</p>
        <label className="block font-semibold text-sm">Mật khẩu của bạn ({account.username})
          <input autoFocus required type="password" name="adminPassword" disabled={busy} autoComplete="current-password"
            className="mt-2 block w-full rounded-xl border p-3"/>
        </label>
        {error&&<p role="alert" className="text-red-700 text-sm">{error}</p>}
        <div className="flex gap-4 justify-end">
          <button type="button" disabled={busy} onClick={()=>setVerify(false)}>Quay lại</button>
          <button type="submit" disabled={busy} className="rounded-xl bg-blue-700 p-3 text-white font-bold text-sm">{busy?'Đang xử lý…':'Xác thực và tạo '+role}</button>
        </div>
      </form>
    </dialog>}
  </>;
}
