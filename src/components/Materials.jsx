import {transfer,category,fold} from '../materialTransfer';
import React,{useState,useRef,useEffect} from 'react';
import {ArrowLeft, Check, ChevronDown, CloudUpload, FileText, Folder, FolderPlus, Image as ImageIcon, Music, RotateCw, Trash2} from 'lucide-react';
import {ensureAuth} from '../firebase';

async function verifyFile(blob,checksum) {
  if (!checksum) return false;
  const digest = await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
  const actual = Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  if (actual !== checksum.toLowerCase()) throw Error('Nội dung không khớp với Drive. Hãy làm mới và kiểm tra lại tệp.');
  return true;
}

export default function Materials({account,onUse,embedded=false,compact=false}) {
  const [open,show]=useState(embedded), [files,setFiles]=useState([]);
  const [busy,setBusy]=useState(false), [message,status]=useState('');
  const [pendingUpload,setPendingUpload]=useState(null), uploadInput=useRef(null);
  const [drag,setDrag]=useState(null), dragSource=useRef(null);
  const suppressFileClick=useRef(false), materialsPanel=useRef(null);
  const [dropTarget,setDropTarget]=useState(null);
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
      throw Object.assign(Error('Gián đoạn kết nối. Hãy bấm Tải lại để kiểm tra.'),{retry:true});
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
  function chooseUpload(selection,target=activeFolder) {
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
    setPendingUpload({file,target});
    status('');
  }
  async function upload(file,target) {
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
    let moved=!target;
    try {
      if(target && result.remoteId) {
        await call({action:'move',remoteId:result.remoteId,folderId:target.id});
        moved=true;
      }
    } catch {
      // The upload already finished. Check its location without creating a duplicate.
    }
    try {
      await list();
    } catch {
      return 'Đã lưu lên Drive. Bấm Tải lại để kiểm tra vị trí tệp.';
    }
    if(!moved) return 'Đã lưu lên Drive nhưng chưa xác nhận được vị trí trong thư mục '+target.name+'. Hãy kiểm tra trong Học liệu.';
    return verified ? 'Đã lưu và đối chiếu nội dung với Drive.' : 'Đã lưu. Drive chưa cung cấp mã đối chiếu.';
  }
  function openFolder(id) {
    setFolder(id);setSearch('');setSelected(new Set());setPreview(null);
  }
  function clearMaterialDrag() {
    dragSource.current=null;
    setDrag(null);
    setDropTarget(null);
  }
  function targetAtPointer(event) {
    const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-material-folder]');
    return target && materialsPanel.current?.contains(target) ? target.dataset.materialFolder : null;
  }
  function moveMaterial(file,targetId) {
    if(busy || (file.appProperties?.materialFolder || '')===targetId) return;
    const targetName=folders.find(item=>item.id===targetId)?.name || 'Học liệu';
    run(async()=>{
      await call({action:'move',remoteId:file.id,folderId:targetId});
      setFiles(previous=>previous.map(item=>item.id===file.id
        ? {...item,appProperties:{...item.appProperties,materialFolder:targetId}}
        : item));
      setSelected(previous=>new Set([...previous].filter(id=>id!==file.id)));
      setPreview(previous=>previous?.id===file.id?null:previous);
      return 'Đã chuyển '+file.name+' vào '+targetName+'.';
    });
  }
  function filePointerHandlers(item) {
    return {
      onPointerDown(event) {
        suppressFileClick.current=false;
        if(busy || event.pointerType!=='mouse' || event.button!==0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        dragSource.current={item,pointerId:event.pointerId,x:event.clientX,y:event.clientY,started:false};
        event.currentTarget.setPointerCapture(event.pointerId);
      },
      onPointerMove(event) {
        const source=dragSource.current;
        if(source?.pointerId!==event.pointerId) return;
        if(!source.started && Math.hypot(event.clientX-source.x,event.clientY-source.y)<6) return;
        source.started=true;
        setDrag({item,x:event.clientX,y:event.clientY});
        setDropTarget(targetAtPointer(event));
      },
      onPointerUp(event) {
        const source=dragSource.current;
        if(source?.pointerId!==event.pointerId) return;
        const started=source.started || Math.hypot(event.clientX-source.x,event.clientY-source.y)>=6;
        const targetId=started ? targetAtPointer(event) : null;
        suppressFileClick.current=started;
        clearMaterialDrag();
        if(targetId!==null) moveMaterial(item,targetId);
      },
      onPointerCancel:clearMaterialDrag,
      onLostPointerCapture:clearMaterialDrag,
      onClick(event) {
        if(event.detail && suppressFileClick.current) event.preventDefault();
        suppressFileClick.current=false;
      },
    };
  }
  function folderDropHandlers(target) {
    const targetId=target?.id || '';
    return {
      'data-material-folder':targetId,
      onDragOver(event) {
        if(!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        if(busy) {
          event.dataTransfer.dropEffect='none';
          return;
        }
        event.dataTransfer.dropEffect='copy';
        setDropTarget(targetId);
      },
      onDragLeave(event) {
        if(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
        setDropTarget(current=>current===targetId?null:current);
      },
      onDrop(event) {
        event.preventDefault();
        setDropTarget(null);
        if(!busy) chooseUpload(event.dataTransfer.files,target);
      },
    };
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
  async function download(file,action,withImages){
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
      if(!part.length || offset+part.length>Number(file.size)) throw Error('Tệp đã thay đổi. Hãy bấm Tải lại.');
      parts.push(part); offset+=part.length;
    }
    const blob=new Blob(parts,{type:file.mimeType || 'application/octet-stream'});
    const verified=await verifyFile(blob,file.sha256Checksum);
    if(action==='use') {
      await onUse(new File([blob],file.name,{type:blob.type}), withImages);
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
  return <section ref={materialsPanel} className={compact ? 'teacher-drive-picker' + (open ? ' is-open' : '') : embedded
    ? 'text-sm text-slate-700' : 'teacher-panel p-4 text-sm text-slate-700'}>
    <div className="flex flex-wrap items-center gap-3">
    {embedded ? <h3 className="teacher-outline"><span className="teacher-drive-mark" aria-hidden="true"/> Học liệu Google Drive</h3>
      : <button type="button" className="teacher-outline" aria-expanded={open} disabled={busy}
        onClick={()=>{show(!open);if(!open)run(()=>list())}}><span className="teacher-drive-mark" aria-hidden="true"/>
        {compact ? 'Google Drive' : onUse ? 'Chọn học liệu từ Google Drive' : 'Kho học liệu Google Drive'} <ChevronDown size={14} aria-hidden="true"/></button>}
    {open && <button type="button" disabled={busy} className="teacher-outline disabled:opacity-50" onClick={()=>run(list)}>
      <RotateCw size={16} aria-hidden="true"/> Tải lại
    </button>}
    </div>
    {open && <div className="mt-3 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" className="min-w-40 flex-1 rounded-lg border p-2" aria-label="Tìm học liệu" placeholder="Tìm theo tên" value={search} onChange={e=>{setSearch(e.target.value);setSelected(new Set());}}/>
        <select className="rounded-lg border p-2" aria-label="Sắp xếp" value={order} onChange={e=>setOrder(e.target.value)}>
          <option value="new">Mới nhất</option><option value="name">Tên A–Z</option><option value="size">Lớn nhất</option>
        </select>
        <button type="button" disabled={busy} className="teacher-outline" onClick={trashSelected}><Trash2 size={16} aria-hidden="true"/> Xóa{selected.size ? ' ('+selected.size+')' : ''}</button>
        <button type="button" disabled={busy || !activeFolder} {...(activeFolder ? folderDropHandlers(null) : {})}
          className={'inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 disabled:opacity-50 '+(dropTarget===''?'border-indigo-500 bg-indigo-100 text-indigo-800':'border-slate-200 hover:bg-slate-100')}
          onClick={()=>openFolder('')} title={activeFolder?'Quay về Học liệu hoặc thả tệp để chuyển ra ngoài':undefined}>
          <ArrowLeft size={16} aria-hidden="true"/> Quay lại
        </button>
        <details className="relative">
          <summary className="teacher-button cursor-pointer"><FolderPlus size={16} aria-hidden="true"/> Tạo thư mục</summary>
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
      <div className="teacher-material-drop space-y-2"
        onDragOver={event=>{event.preventDefault();event.dataTransfer.dropEffect=!busy && event.dataTransfer.types.includes('Files')?'copy':'none';}}
        onDrop={event=>{event.preventDefault();if(!busy && event.dataTransfer.types.includes('Files'))chooseUpload(event.dataTransfer.files);}}>
        <CloudUpload className="mx-auto h-11 w-11 text-blue-700" aria-hidden="true"/>
        <p className="font-bold">Kéo thả Word, PDF, ảnh hoặc MP3 từ máy · Tối đa 50 MiB</p>
        <input ref={uploadInput} type="file" hidden accept=".pdf,.docx,.png,.jpg,.jpeg,.mp3"
          onChange={event=>{chooseUpload(event.target.files);event.target.value='';}}/>
        <button type="button" disabled={busy} className="teacher-button"
          onClick={()=>uploadInput.current.click()}>Chọn tệp từ máy</button>
        {pendingUpload && <div className="flex flex-wrap items-center justify-center gap-3">
          <span className="break-all">{pendingUpload.file.name} · Lưu vào {pendingUpload.target?.name || 'Học liệu'}</span>
          <button type="button" disabled={busy} className="rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white disabled:opacity-50"
            onClick={()=>run(async()=>{const result=await upload(pendingUpload.file,pendingUpload.target);setPendingUpload(null);return result;})}>Lưu</button>
          <button type="button" disabled={busy} onClick={()=>setPendingUpload(null)}>Bỏ chọn</button>
        </div>}
      </div>
      {activeFolder && <nav aria-label="Vị trí thư mục" className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" disabled={busy} className="font-semibold text-blue-700" onClick={()=>openFolder('')}>Học liệu</button>
        <strong> / {activeFolder.name}</strong>
      </nav>}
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
      <div className={activeFolder ? 'grid content-start gap-2' : 'teacher-material-items'}>
        {items.map(item=>{
          const isFolder=item.mimeType==='application/vnd.google-apps.folder';
          const type=category(item.name);
          const checked=selected.has(item.id);
          const Icon=isFolder?Folder:type==='Âm thanh'?Music:type==='Ảnh'?ImageIcon:FileText;
          const label=<><Icon aria-hidden="true" className={isFolder?'h-10 w-10 shrink-0 fill-amber-300 text-amber-500':'h-8 w-8 shrink-0 text-blue-600'}/><span className="break-words font-semibold">{item.name}</span></>;
          const openClass='flex min-w-0 flex-1 items-center gap-3 rounded-lg p-2 text-left hover:bg-blue-50';
          const highlighted=isFolder && dropTarget===item.id;
          return <article key={item.id} {...(isFolder ? folderDropHandlers(item) : {})}
            className={'flex min-w-0 flex-wrap items-center gap-2 rounded-xl border px-2 py-1.5 sm:flex-nowrap '+(highlighted?'border-indigo-500 bg-indigo-100 ring-2 ring-indigo-400':checked?'border-indigo-500 bg-indigo-50':'border-blue-100 bg-white')+(drag?.item.id===item.id?' opacity-40':'')}>
            <button type="button" aria-label={'Chọn '+item.name} aria-pressed={checked} disabled={busy}
              className={'flex h-5 w-5 shrink-0 items-center justify-center rounded border '+(checked?'border-indigo-600 bg-indigo-600 text-white':'border-slate-400 bg-white')}
              onClick={()=>toggleSelected(item.id)}>{checked && <Check aria-hidden="true" size={14}/>}</button>
            {isFolder ? <button type="button" disabled={busy} className={openClass} onClick={()=>openFolder(item.id)}>{label}</button> :
              <a className={openClass+' cursor-grab select-none active:cursor-grabbing'} href={'https://drive.google.com/file/d/'+encodeURIComponent(item.id)+'/view'} target="_blank" rel="noopener noreferrer"
                draggable={false} {...filePointerHandlers(item)}
                title="Bấm để mở trên Google Drive hoặc kéo vào thư mục">{label}</a>}
            {!isFolder && <details className="relative px-1 text-xs">
              <summary className="teacher-outline cursor-pointer">Tùy chọn</summary>
              <div className="absolute right-0 top-full z-10 mt-1 flex w-max max-w-[225px] flex-col items-start gap-2 rounded-lg border bg-white p-3 shadow-lg">
                {onUse && (type==='Word' || type==='PDF') && <details>
                  <summary className="cursor-pointer font-semibold text-indigo-700">Chỉnh sửa bài thi</summary>
                  <div className="mt-2 flex flex-col items-start gap-2 pl-3">
                    <button type="button" disabled={busy} onClick={()=>run(()=>download(item,'use',true))}>Đề có hình ảnh</button>
                    <button type="button" disabled={busy} onClick={()=>run(()=>download(item,'use',false))}>Đề không có hình ảnh</button>
                  </div>
                </details>}
                {type==='Âm thanh' && <button type="button" disabled={busy} onClick={()=>run(()=>download(item,'preview'))}>Nghe</button>}
                {type==='Ảnh' && <button type="button" disabled={busy} onClick={()=>run(()=>download(item,'preview'))}>Xem ảnh</button>}
                {onUse && !embedded && type==='Ảnh' && <button type="button" disabled={busy} onClick={()=>run(()=>download(item,'use'))}>Thêm ảnh vào đề</button>}
                <button type="button" disabled={busy} onClick={()=>run(()=>download(item))}>Tải về</button>
              </div>
            </details>}
          </article>;
        })}
      </div>
      {activeFolder && drag && folders.some(item=>item.id!==activeFolder.id) && <div className="flex flex-wrap gap-2 rounded-lg border border-indigo-100 p-2" aria-label="Thư mục đích">
        {folders.filter(item=>item.id!==activeFolder.id).map(item=><button key={item.id} type="button" {...folderDropHandlers(item)} onClick={()=>openFolder(item.id)}
          className={'inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 '+(dropTarget===item.id?'border-indigo-500 bg-indigo-100':'border-slate-200 bg-white')}>
          <Folder aria-hidden="true" size={16} className="text-amber-600"/>{item.name}
        </button>)}
      </div>}
      {drag && <div aria-hidden="true" className="pointer-events-none fixed z-50 flex max-w-56 items-center gap-2 rounded-lg border border-indigo-300 bg-white px-3 py-2 text-indigo-800 opacity-75 shadow-lg"
        style={{left:drag.x+14,top:drag.y+14}}>
        <FileText aria-hidden="true" size={20} className="shrink-0"/><span className="truncate">{drag.item.name}</span>
      </div>}
      <p className="border-t border-slate-200 pt-3 text-sm text-slate-600">Học liệu lưu tệp nguồn riêng của tài khoản để dùng lại khi soạn đề. Giáo viên có thể dùng lại các đề đã xuất bản được chia sẻ trong Kho đề chung.</p>
    </div>}
  </section>;
}
