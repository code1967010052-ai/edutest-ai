import {transfer,category,fold} from '../materialTransfer';
import React,{useState,useRef,useEffect} from 'react';
import {ensureAuth} from '../firebase';

async function verifyFile(blob,checksum) {
  if (!checksum) return false;
  const digest = await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
  const actual = Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  if (actual !== checksum.toLowerCase()) throw Error('Nội dung không khớp với Drive. Hãy làm mới và kiểm tra lại tệp.');
  return true;
}

export default function Materials({account}) {
  const [open,show]=useState(false), [files,setFiles]=useState([]);
  const [busy,setBusy]=useState(false), [message,status]=useState('');
  const [search,setSearch]=useState(''), [kind,setKind]=useState(''), [order,setOrder]=useState('new');
  const [paused,setPaused]=useState(false), pause=useRef(false);
  const [moving,setMoving]=useState(false);
  const stopped=useRef(false);
  useEffect(()=>{stopped.current=false;return ()=>{stopped.current=true;};},[]);
  const visible=files.filter(f=>(!kind || category(f.name)===kind) && fold(f.name).includes(fold(search)));
  if(order==='name') visible.sort((a,b)=>a.name.localeCompare(b.name,'vi'));
  if(order==='size') visible.sort((a,b)=>Number(b.size)-Number(a.size));
  async function ready(){
    while(!stopped.current && (pause.current || !navigator.onLine)){
      status(pause.current?'Đang tạm dừng.':'Mất mạng. Giữ trang mở, tệp sẽ tự tải tiếp khi có mạng.');
      await new Promise(resolve=>setTimeout(resolve,500));
    }
    if(stopped.current) throw Error('Đã dừng.');
  }
  async function recover(error,attempt){
    if(stopped.current || !error.retry || attempt>5) throw error;
    status('Kết nối gián đoạn. Đang thử lại lần '+attempt+'…');
    await new Promise(resolve=>setTimeout(resolve,Math.min(8000,500*2**attempt)));
    await ready();
  }
  async function call(body) {
    await ready();
    let r;
    try {
      const token=await (await ensureAuth()).getIdToken();
      r=await fetch('/api/storage/materials',{method:'POST',redirect:'error',
        signal:AbortSignal.timeout(60000),
        headers:{authorization:'Bearer '+token,'x-edutest-account':account,'content-type':'application/json'},
        body:JSON.stringify(body)});
    } catch {
      throw Object.assign(Error('Gián đoạn kết nối. Hãy làm mới kho để kiểm tra.'),{retry:true});
    }
    const result=await r.json().catch(()=>null);
    if(!r.ok || !result) throw Object.assign(Error(result?.error || 'Chưa kết nối được kho. Hãy đăng nhập lại.'),{retry:r.status>=500 || !result || r.status===429});
    return result;
  }
  async function run(task) {
    setBusy(true); status('Đang kết nối…');
    try {status((await task()) || '');}
    catch(e){status(e.message);}
    finally {setBusy(false);setMoving(false);pause.current=false;setPaused(false);}
  }
  async function list() {
    let cursor,items=[];
    do {
      const result=await call({action:'list',page:cursor});
      items.push(...(result.files||[]));
      cursor=result.nextPageToken;
    } while(cursor);
    setFiles(items);
  }
  async function upload(file) {
    if(!file.size || file.size>50*1024*1024) throw Error('Chọn tệp có nội dung và không vượt quá 50 MiB.');
    setMoving(true);
    const {session,step}=await call({action:'start',name:file.name,size:file.size});
    const result=await transfer({file,session,step,call,recover,
      progress:offset=>status('Đang tải lên '+Math.floor(offset/file.size*100)+'%'),
      encode:blob=>new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result.split(',')[1]);
        reader.onerror=()=>reject(reader.error);
        reader.readAsDataURL(blob);
      })
    });
    const verified=await verifyFile(file,result.checksum);
    setMoving(false);pause.current=false;setPaused(false);
    setKind('');setSearch('');setOrder('new');
    try { await list(); }
    catch { return 'Đã lưu lên Drive. Hãy làm mới danh sách, không cần tải lên lần nữa.'; }
    return verified ? 'Đã lưu và đối chiếu nội dung với Drive.' : 'Đã lưu. Drive chưa cung cấp mã đối chiếu.';
  }
  async function download(file){
    setMoving(true);
    const parts=[];
    for(let offset=0;offset<Number(file.size);){
      status('Đang tải về '+Math.floor(offset/file.size*100)+'%');
      let data;
      for(let i=1;;i++){
        try { ({data}=await call({action:'read',remoteId:file.id,offset})); break; }
        catch(error){ await recover(error,i); }
      }
      const part=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
      if(!part.length || offset+part.length>Number(file.size)) throw Error('Tệp đã thay đổi. Hãy làm mới danh sách.');
      parts.push(part); offset+=part.length;
    }
    const blob=new Blob(parts,{type:'application/octet-stream'});
    const verified=await verifyFile(blob,file.sha256Checksum);
    const a=document.createElement('a');
    a.download=file.name; a.href=URL.createObjectURL(blob);
    a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    return verified ? 'Đã đối chiếu nội dung và gửi tệp cho trình duyệt.' : 'Đã gửi tệp cho trình duyệt. Drive chưa cung cấp mã đối chiếu.';
  }
  return <section className="border-b p-4 text-sm text-slate-700">
    <button type="button" className="font-bold text-indigo-700" aria-expanded={open} disabled={busy}
      onClick={()=>{show(!open);if(!open)run(()=>list())}}>Kho học liệu Google Drive {open?'▴':'▾'}</button>
    {open && <div className="mt-3 space-y-3">
      <p>Kho cá nhân trên Drive của hệ thống · PDF, DOCX, PNG, JPG, MP3 · Tối đa 50 MiB/tệp</p>
      <input type="file" aria-label="Tải học liệu lên" disabled={busy} accept=".pdf,.docx,.png,.jpg,.jpeg,.mp3"
        onChange={e=>{const file=e.target.files[0];e.target.value='';if(file)run(()=>upload(file));}}/>
      <button type="button" disabled={busy} onClick={()=>run(()=>list())}>Làm mới</button>
      {moving && <button type="button" className="ml-3 rounded-lg bg-indigo-50 px-3 py-2 text-indigo-800" onClick={()=>{
        pause.current=!pause.current;setPaused(pause.current);
      }}>{paused?'Tiếp tục':'Tạm dừng'}</button>}
      {moving && <p className="text-xs">Giữ trang này mở để tự tiếp tục khi có mạng. Tạm dừng có hiệu lực sau phần đang truyền.</p>}
      <div className="flex flex-wrap gap-2">
        <input type="search" className="min-w-0 flex-1 border rounded-lg p-2" aria-label="Tìm học liệu" placeholder="Tìm theo tên, có hoặc không dấu" value={search} onChange={e=>setSearch(e.target.value)}/>
        <select className="border rounded-lg p-2" aria-label="Loại học liệu" value={kind} onChange={e=>setKind(e.target.value)}>
          <option value="">Tất cả loại</option>
          {['Word','PDF','Ảnh','Âm thanh'].map(x=><option key={x}>{x}</option>)}
        </select>
        <select className="border rounded-lg p-2" aria-label="Sắp xếp" value={order} onChange={e=>setOrder(e.target.value)}>
          <option value="new">Mới nhất</option><option value="name">Tên A–Z</option><option value="size">Lớn nhất</option>
        </select>
      </div>
      <p>{visible.length} / {files.length} tệp · {(visible.reduce((n,f)=>n+Number(f.size),0)/1048576).toFixed(2)} MiB</p>
      <p role="status">{message || (!visible.length && (files.length?'Không tìm thấy học liệu phù hợp.':'Chưa có học liệu.'))}</p>
      {visible.map(f=><div key={f.id} className="flex justify-between gap-3 border-t pt-2">
        <span className="break-all">{f.name} · {category(f.name)} · {f.size>=1048576?(f.size/1048576).toFixed(1)+" MiB":Math.ceil(f.size/1024)+" KiB"}</span>
        <button type="button" disabled={busy} className="shrink-0 text-indigo-700" onClick={()=>run(()=>download(f))}>Tải về</button>
      </div>)}

    </div>}
  </section>;
}
