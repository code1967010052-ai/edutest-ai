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

export default function Materials({account,onUse,embedded=false}) {
  const [open,show]=useState(embedded), [files,setFiles]=useState([]);
  const [busy,setBusy]=useState(false), [message,status]=useState('');
  const [pendingUpload,setPendingUpload]=useState(null), uploadInput=useRef(null);
  const [search,setSearch]=useState(''), [kind,setKind]=useState(''), [order,setOrder]=useState('new');
  const [paused,setPaused]=useState(false), pause=useRef(false);
  const [moving,setMoving]=useState(false);
  const stopped=useRef(false);
  useEffect(()=>{stopped.current=false;return ()=>{stopped.current=true;};},[]);
  const [folder,setFolder]=useState(''), [folderName,setFolderName]=useState(''), [preview,setPreview]=useState(null);
  const folders=files.filter(f=>f.mimeType==='application/vnd.google-apps.folder');
  useEffect(()=>()=>{if(preview?.url) URL.revokeObjectURL(preview.url);},[preview]);
  const visible=files.filter(f=>f.size && (!folder || (f.appProperties?.materialFolder || 'root')===folder) && (!kind || category(f.name)===kind) && fold(f.name).includes(fold(search)));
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
  function chooseUpload(selection) {
    if (!selection.length) return;
    if (selection.length !== 1) {
      status('Vui lòng chọn một tệp mỗi lần.');
      return;
    }
    const file=selection[0];
    if (!/\.(pdf|docx|png|jpe?g|mp3)$/i.test(file.name)) {
      status('Chỉ hỗ trợ PDF, DOCX, PNG, JPG và MP3.');
      return;
    }
    setPendingUpload(file);
    status('');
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
    try { if(folder && folder!=='root' && result.remoteId) await call({action:'move',remoteId:result.remoteId,folderId:folder}); await list(); }
    catch { return 'Đã lưu lên Drive. Hãy làm mới danh sách, không cần tải lên lần nữa.'; }
    return verified ? 'Đã lưu và đối chiếu nội dung với Drive.' : 'Đã lưu. Drive chưa cung cấp mã đối chiếu.';
  }
  function trash(file) {
    if (!window.confirm('Chuyển “'+file.name+'” vào Thùng rác Google Drive?')) return;
    run(async () => {
      await call({action:'trash',remoteId:file.id});
      setFiles(previous=>previous.filter(item=>item.id!==file.id));
      setPreview(previous=>previous?.id===file.id ? null : previous);
      return 'Đã chuyển tệp vào Thùng rác Google Drive.';
    });
  }
  async function download(file,action){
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
    const blob=new Blob(parts,{type:file.mimeType || 'application/octet-stream'});
    const verified=await verifyFile(blob,file.sha256Checksum);
    if(action==='use') {
      await onUse(new File([blob],file.name,{type:blob.type}));
      return 'Đã chuyển học liệu sang trình soạn đề.';
    }
    if(action==='preview') {
      if(category(file.name)==='Word') {
        const mammoth=await import('mammoth');
        const text=await mammoth.extractRawText({arrayBuffer:await blob.arrayBuffer()});
        setPreview({id:file.id,name:file.name,text:text.value});
      } else {
        setPreview({id:file.id,name:file.name,url:URL.createObjectURL(blob),image:category(file.name)==='Ảnh'});
      }
      return '';
    }
    const a=document.createElement('a');
    a.download=file.name; a.href=URL.createObjectURL(blob);
    a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    return verified ? 'Đã đối chiếu nội dung và gửi tệp cho trình duyệt.' : 'Đã gửi tệp cho trình duyệt. Drive chưa cung cấp mã đối chiếu.';
  }
  useEffect(() => {
    if (embedded) run(list);
  }, [embedded]);
  return <section className={embedded ? 'text-sm text-slate-700' : 'm-3 rounded-2xl border border-indigo-100 bg-slate-50 p-4 text-sm text-slate-700'}>
    {embedded ? <h3 className="font-bold text-slate-900">Học liệu Google Drive</h3> : <button type="button" className="font-bold text-indigo-700" aria-expanded={open} disabled={busy}
      onClick={()=>{show(!open);if(!open)run(()=>list())}}>{onUse?'Chọn học liệu từ Google Drive':'Kho học liệu Google Drive'} {open?'▴':'▾'}</button>}
    {open && <div className="mt-3 space-y-3">
      <p>Kho cá nhân trên Drive của hệ thống · PDF, DOCX, PNG, JPG, MP3 · Tối đa 50 MiB/tệp</p>
      <div className="space-y-2 rounded-lg border-2 border-dashed border-indigo-200 p-4 text-center"
        onDragOver={event=>{event.preventDefault();event.dataTransfer.dropEffect=busy?'none':'copy';}}
        onDrop={event=>{event.preventDefault();if(!busy)chooseUpload(event.dataTransfer.files);}}>
        <p>Kéo thả tệp đề hoặc học liệu vào đây</p>
        <input ref={uploadInput} type="file" hidden accept=".pdf,.docx,.png,.jpg,.jpeg,.mp3"
          onChange={event=>{chooseUpload(event.target.files);event.target.value='';}}/>
        <button type="button" disabled={busy} className="font-medium text-indigo-700 underline"
          onClick={()=>uploadInput.current.click()}>Chọn tệp từ máy</button>
        {pendingUpload && <div className="flex flex-wrap items-center justify-center gap-3">
          <span className="break-all">{pendingUpload.name}</span>
          <button type="button" disabled={busy} className="rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white disabled:opacity-50"
            onClick={()=>run(async()=>{const result=await upload(pendingUpload);setPendingUpload(null);return result;})}>Lưu</button>
          <button type="button" disabled={busy} onClick={()=>setPendingUpload(null)}>Bỏ chọn</button>
        </div>}
      </div>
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
      <div className="flex flex-wrap gap-2">
        <select aria-label="Thư mục" className="rounded-lg border bg-white p-2" value={folder} onChange={e=>setFolder(e.target.value)}>
          <option value="">Tất cả thư mục</option><option value="root">Chưa phân thư mục</option>
          {folders.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        <form className="flex gap-2" onSubmit={e=>{e.preventDefault();if(!folderName.trim() || busy)return;run(async()=>{
          const created=await call({action:'folder',name:folderName});
          setFolderName('');await list();setFolder(created.id);
        });}}>
          <input aria-label="Tên thư mục mới" className="rounded-lg border bg-white p-2" placeholder="Tên thư mục mới" maxLength={80} value={folderName} onChange={e=>setFolderName(e.target.value)}/>
          <button disabled={busy || !folderName.trim()} className="rounded-lg bg-indigo-700 px-3 text-white disabled:opacity-50">Tạo thư mục</button>
        </form>
      </div>
      {preview && <section aria-label="Xem trước học liệu" className="rounded-xl border bg-white p-3">
        <div className="flex flex-wrap justify-between gap-2"><strong>{preview.name}</strong><button type="button" onClick={()=>setPreview(null)}>Đóng xem trước</button></div>
        {preview.text!==undefined ? <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap">{preview.text || 'Tệp Word không có văn bản.'}</pre> :
         preview.image ? <img src={preview.url} alt={preview.name} className="mx-auto max-h-96 max-w-full object-contain"/> :
         <iframe title={preview.name} src={preview.url} className="h-96 w-full" />}
      </section>}
      <p>{visible.length} / {files.length-folders.length} tệp · {(visible.reduce((n,f)=>n+Number(f.size),0)/1048576).toFixed(2)} MiB</p>
      <p role="status">{message || (!visible.length && (files.length?'Không tìm thấy học liệu phù hợp.':'Chưa có học liệu.'))}</p>
      {visible.map(f=><div key={f.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <span className="break-all">{f.name} · {category(f.name)} · {f.size>=1048576?(f.size/1048576).toFixed(1)+" MiB":Math.ceil(f.size/1024)+" KiB"}</span>
        <div className="flex flex-wrap items-center gap-3">
        {category(f.name)!=='Âm thanh' && <>
          <button type="button" disabled={busy} onClick={()=>run(()=>download(f,'preview'))}>Xem trước</button>
          {onUse && <button type="button" disabled={busy} className="font-bold text-indigo-700" onClick={()=>run(()=>download(f,'use'))}>Dùng khi soạn đề</button>}
        </>}
        <select disabled={busy} aria-label={'Thư mục của '+f.name} value={f.appProperties?.materialFolder || ''} onChange={e=>{
          const folderId=e.target.value;
          run(async()=>{await call({action:'move',remoteId:f.id,folderId});await list();return 'Đã chuyển tệp.';});
        }}>
          <option value="">Chưa phân thư mục</option>{folders.map(folder=><option key={folder.id} value={folder.id}>{folder.name}</option>)}
        </select>
        <button type="button" disabled={busy} className="shrink-0 text-indigo-700" onClick={()=>run(()=>download(f))}>Tải về</button>
        <button type="button" disabled={busy} aria-label={'Xóa '+f.name} className="rounded-lg px-2 py-1 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50" onClick={()=>trash(f)}>Xóa</button>
        </div>
      </div>)}

    </div>}
  </section>;
}
