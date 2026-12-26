import {transfer,category,fold} from '../materialTransfer';
import React,{useState,useRef,useEffect} from 'react';
import {Check, FileText, Folder, Image as ImageIcon, Music} from 'lucide-react';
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
  const [search,setSearch]=useState(''), [order,setOrder]=useState('new');
  const [selected,setSelected]=useState(new Set());
  const [paused,setPaused]=useState(false), pause=useRef(false);
  const [moving,setMoving]=useState(false);
  const stopped=useRef(false);
  useEffect(()=>{stopped.current=false;return ()=>{stopped.current=true;};},[]);
  const [folder,setFolder]=useState(''), [folderName,setFolderName]=useState(''), [preview,setPreview]=useState(null);
  const folders=files.filter(f=>f.mimeType==='application/vnd.google-apps.folder');
  useEffect(()=>()=>{if(preview?.url) URL.revokeObjectURL(preview.url);},[preview]);
  const activeFolder=folders.find(item=>item.id===folder);
  const visible=files.filter(f=>f.size && (activeFolder ? f.appProperties?.materialFolder===activeFolder.id : !folders.some(item=>item.id===f.appProperties?.materialFolder)) && fold(f.name).includes(fold(search)));
  if(order==='name') visible.sort((a,b)=>a.name.localeCompare(b.name,'vi'));
  if(order==='size') visible.sort((a,b)=>Number(b.size)-Number(a.size));
  const items=activeFolder ? visible : [...folders.filter(item=>fold(item.name).includes(fold(search))).sort((a,b)=>a.name.localeCompare(b.name,'vi')), ...visible];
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
    setSearch('');setOrder('new');
    try { if(folder && folder!=='root' && result.remoteId) await call({action:'move',remoteId:result.remoteId,folderId:folder}); await list(); }
    catch { return 'Đã lưu lên Drive. Hãy làm mới danh sách, không cần tải lên lần nữa.'; }
    return verified ? 'Đã lưu và đối chiếu nội dung với Drive.' : 'Đã lưu. Drive chưa cung cấp mã đối chiếu.';
  }
  function openFolder(id) {
    setFolder(id);setSearch('');setSelected(new Set());setPreview(null);
  }
  function toggleSelected(id) {
    setSelected(previous=>{
      const next=new Set(previous);
      if(next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function trashSelected() {
    const chosen=items.filter(item=>selected.has(item.id));
    if(!chosen.length) {
      status('Bấm vòng tròn cạnh tệp hoặc thư mục cần xóa rồi bấm Xóa.');
      return;
    }
    if(!window.confirm('Chuyển '+chosen.length+' mục đã chọn vào Thùng rác Google Drive?')) return;
    run(async()=>{
      const removed=[];
      const errors=[];
      for(const item of chosen) {
        try {
          const action=item.mimeType==='application/vnd.google-apps.folder'?'trashFolder':'trash';
          await call({action,remoteId:item.id});
          removed.push(item.id);
        } catch(error) {
          errors.push(item.name+' — '+error.message);
        }
      }
      setFiles(previous=>previous.filter(item=>!removed.includes(item.id)));
      setSelected(previous=>new Set([...previous].filter(id=>!removed.includes(id))));
      setPreview(previous=>removed.includes(previous?.id)?null:previous);
      return [removed.length ? 'Đã chuyển '+removed.length+' mục vào Thùng rác.' : '', ...errors].filter(Boolean).join(' ');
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
        setPreview({id:file.id,name:file.name,url:URL.createObjectURL(blob),image:category(file.name)==='Ảnh',audio:category(file.name)==='Âm thanh'});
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
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" className="min-w-40 flex-1 rounded-lg border p-2" aria-label="Tìm học liệu" placeholder="Tìm theo tên" value={search} onChange={e=>{setSearch(e.target.value);setSelected(new Set());}}/>
        <select className="rounded-lg border p-2" aria-label="Sắp xếp" value={order} onChange={e=>setOrder(e.target.value)}>
          <option value="new">Mới nhất</option><option value="name">Tên A–Z</option><option value="size">Lớn nhất</option>
        </select>
        <button type="button" disabled={busy} className="rounded-lg px-3 py-2 font-semibold text-red-700 hover:bg-red-50" onClick={trashSelected}>Xóa{selected.size ? ' ('+selected.size+')' : ''}</button>
        <button type="button" disabled={busy} className="rounded-lg px-3 py-2 hover:bg-slate-100" onClick={()=>run(list)}>Làm mới</button>
        <details className="relative">
          <summary className="cursor-pointer rounded-lg bg-indigo-50 px-3 py-2 font-semibold text-indigo-700">Tạo thư mục</summary>
          <form className="absolute right-0 top-full z-10 mt-1 flex gap-2 rounded-lg border bg-white p-2 shadow-lg" onSubmit={e=>{
            e.preventDefault();
            if(!folderName.trim() || busy) return;
            const details=e.currentTarget.closest('details');
            run(async()=>{
              const created=await call({action:'folder',name:folderName});
              setFolderName('');await list();openFolder(created.id);details.open=false;
            });
          }}>
            <input aria-label="Tên thư mục mới" className="w-36 rounded-lg border p-2" placeholder="Tên thư mục mới" maxLength={80} value={folderName} onChange={e=>setFolderName(e.target.value)}/>
            <button disabled={busy || !folderName.trim()} className="rounded-lg bg-indigo-700 px-3 text-white disabled:opacity-50">Tạo</button>
          </form>
        </details>
      </div>
      <nav aria-label="Vị trí thư mục" className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" disabled={busy || !activeFolder} className="font-semibold text-indigo-700" onClick={()=>openFolder('')}>Học liệu</button>
        {activeFolder && <span> / {activeFolder.name}</span>}
      </nav>
      <div className="space-y-2 rounded-lg border-2 border-dashed border-indigo-200 p-4 text-center"
        onDragOver={event=>{event.preventDefault();event.dataTransfer.dropEffect=busy?'none':'copy';}}
        onDrop={event=>{event.preventDefault();if(!busy)chooseUpload(event.dataTransfer.files);}}>
        <p>Kéo thả Word, PDF, ảnh hoặc MP3 vào đây · Tối đa 50 MiB</p>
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
      {moving && <button type="button" className="ml-3 rounded-lg bg-indigo-50 px-3 py-2 text-indigo-800" onClick={()=>{
        pause.current=!pause.current;setPaused(pause.current);
      }}>{paused?'Tiếp tục':'Tạm dừng'}</button>}
      {moving && <p className="text-xs">Giữ trang này mở để tự tiếp tục khi có mạng. Tạm dừng có hiệu lực sau phần đang truyền.</p>}
      {preview && <section aria-label="Xem trước học liệu" className="rounded-xl border bg-white p-3">
        <div className="flex flex-wrap justify-between gap-2"><strong>{preview.name}</strong><button type="button" onClick={()=>setPreview(null)}>Đóng xem trước</button></div>
        {preview.text!==undefined ? <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap">{preview.text || 'Tệp Word không có văn bản.'}</pre> :
         preview.image ? <img src={preview.url} alt={preview.name} className="mx-auto max-h-96 max-w-full object-contain"/> :
         preview.audio ? <audio aria-label={preview.name} src={preview.url} controls className="mt-2 w-full"/> :
         <iframe title={preview.name} src={preview.url} className="h-96 w-full" />}
      </section>}
      <p role="status">{message || (!items.length && 'Thư mục này chưa có tệp phù hợp.')}</p>
      <div className="grid min-h-44 grid-cols-2 content-start gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {items.map(item=>{
          const isFolder=item.mimeType==='application/vnd.google-apps.folder';
          const type=category(item.name);
          const checked=selected.has(item.id);
          const Icon=isFolder?Folder:type==='Âm thanh'?Music:type==='Ảnh'?ImageIcon:FileText;
          const label=<><Icon aria-hidden="true" className={isFolder?'h-10 w-10 fill-amber-100 text-amber-600':'h-10 w-10 text-indigo-600'}/><span className="break-all text-center font-medium">{item.name}</span></>;
          const openClass='flex w-full flex-col items-center gap-2 rounded-lg px-2 pb-2 pt-6 hover:bg-indigo-50';
          return <article key={item.id} className={'relative min-w-0 rounded-xl border p-2 '+(checked?'border-indigo-500 bg-indigo-50':'border-slate-200 bg-white')}>
            <button type="button" aria-label={'Chọn '+item.name} aria-pressed={checked} disabled={busy}
              className={'absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border '+(checked?'border-indigo-600 bg-indigo-600 text-white':'border-slate-400 bg-white')}
              onClick={()=>toggleSelected(item.id)}>{checked && <Check aria-hidden="true" size={14}/>}</button>
            {isFolder ? <button type="button" disabled={busy} className={openClass} onClick={()=>openFolder(item.id)}>{label}</button> :
              <a className={openClass} href={'https://drive.google.com/file/d/'+encodeURIComponent(item.id)+'/view'} target="_blank" rel="noopener noreferrer" title="Mở trên Google Drive trong tab mới">{label}</a>}
            {!isFolder && <details className="px-2 text-xs">
              <summary className="cursor-pointer text-slate-600">Tùy chọn</summary>
              <div className="mt-2 flex flex-col items-start gap-2">
                <button type="button" disabled={busy} onClick={()=>run(()=>download(item,'preview'))}>Xem trong EduTestAI</button>
                {onUse && type!=='Âm thanh' && <button type="button" disabled={busy} className="font-semibold text-indigo-700" onClick={()=>run(()=>download(item,'use'))}>Dùng khi soạn đề</button>}
                <button type="button" disabled={busy} onClick={()=>run(()=>download(item))}>Tải về</button>
                <select disabled={busy} className="w-full rounded border" aria-label={'Chuyển '+item.name+' sang thư mục'} value={item.appProperties?.materialFolder || ''} onChange={e=>{
                  const folderId=e.target.value;
                  run(async()=>{await call({action:'move',remoteId:item.id,folderId});await list();return 'Đã chuyển tệp.';});
                }}>
                  <option value="">Học liệu</option>{folders.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              </div>
            </details>}
          </article>;
        })}
      </div>
      <p className="border-t border-slate-200 pt-3 text-sm text-slate-600">Học liệu lưu tệp nguồn để dùng lại khi soạn đề, như Word, PDF, ảnh và MP3. Đề đã xuất bản để giao cho học sinh nằm trong Kho đề. Nếu Google yêu cầu quyền truy cập, chọn <strong>Tùy chọn → Xem trong EduTestAI</strong>.</p>
    </div>}
  </section>;
}
