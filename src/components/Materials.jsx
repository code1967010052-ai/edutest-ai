import React,{useState} from 'react';
import {ensureAuth} from '../firebase';

export default function Materials({account}) {
  const [open,show]=useState(false), [files,setFiles]=useState([]), [page,setPage]=useState('');
  const [busy,setBusy]=useState(false), [message,status]=useState('');
  async function call(body) {
    const token=await (await ensureAuth()).getIdToken();
    const r=await fetch('/api/storage/materials',{method:'POST',redirect:'error',
      headers:{authorization:'Bearer '+token,'x-edutest-account':account,'content-type':'application/json'},
      body:JSON.stringify(body)});
    const result=await r.json().catch(()=>null);
    if(!r.ok || !result) throw Error(result?.error || 'Chưa kết nối được kho. Hãy đăng nhập lại.');
    return result;
  }
  async function run(task) {
    setBusy(true); status('Đang kết nối…');
    try {await task(); status('');}
    catch(e){status(e.message);}
    finally {setBusy(false);}
  }
  async function list(cursor) {
    const result=await call({action:'list',page:cursor});
    setFiles(old=>[...(cursor?old:[]),...(result.files||[])]);
    setPage(result.nextPageToken);
  }
  async function upload(file) {
    const {session,step}=await call({action:'start',name:file.name,size:file.size});
    for(let offset=0;offset<file.size;offset+=step){
      status('Đang tải lên '+Math.floor(offset/file.size*100)+'%');
      const data=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result.split(',')[1]);
        reader.onerror=()=>reject(reader.error);
        reader.readAsDataURL(file.slice(offset,offset+step));
      });
      await call({action:'write',session,offset,data});
    }
    await list();
  }
  async function download(file){
    const parts=[];
    for(let offset=0;offset<Number(file.size);){
      status('Đang tải về '+Math.floor(offset/file.size*100)+'%');
      const {data}=await call({action:'read',remoteId:file.id,offset});
      const part=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
      if(!part.length || offset+part.length>Number(file.size)) throw Error('Tệp đã thay đổi. Hãy làm mới danh sách.');
      parts.push(part); offset+=part.length;
    }
    const a=document.createElement('a');
    a.download=file.name; a.href=URL.createObjectURL(new Blob(parts,{type:'application/octet-stream'}));
    a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  }
  return <section className="border-b p-4 text-sm text-slate-700">
    <button type="button" className="font-bold text-indigo-700" aria-expanded={open} disabled={busy}
      onClick={()=>{show(!open);if(!open)run(()=>list())}}>Kho học liệu Google Drive {open?'▴':'▾'}</button>
    {open && <div className="mt-3 space-y-3">
      <p>Kho cá nhân trên Drive của hệ thống · PDF, DOCX, PNG, JPG, MP3 · Tối đa 50 MB/tệp</p>
      <input type="file" aria-label="Tải học liệu lên" disabled={busy} accept=".pdf,.docx,.png,.jpg,.jpeg,.mp3"
        onChange={e=>{const file=e.target.files[0];e.target.value='';if(file)run(()=>upload(file));}}/>
      <button type="button" disabled={busy} onClick={()=>run(()=>list())}>Làm mới</button>
      <p role="status">{message || (!files.length && 'Chưa có học liệu.')}</p>
      {files.map(f=><div key={f.id} className="flex justify-between gap-3 border-t pt-2">
        <span className="break-all">{f.name} · {Math.ceil(f.size/1024)} KB</span>
        <button type="button" disabled={busy} className="shrink-0 text-indigo-700" onClick={()=>run(()=>download(f))}>Tải về</button>
      </div>)}
      {page && <button type="button" disabled={busy} onClick={()=>run(()=>list(page))}>Xem thêm</button>}
    </div>}
  </section>;
}
