import './examExplorer.css';
import React,{useState,useEffect} from 'react';
import {Folder,MoreVertical,ChevronRight,Star} from 'lucide-react';
import {doc,updateDoc,writeBatch} from 'firebase/firestore';
import {defaultFolder as root,draftCopy} from '../modules/exam-studio/examFolders';

export function useExamExplorer({folders,exams,user,workspace,current,go,inspect,create,db,F,E,enabled}){
  const [tile,setTile]=useState(false);
  const [menu,show]=useState(null),[clip,copy]=useState(null),[edit,rename]=useState(null);
  const [fold,toggle]=useState({}),[busy,lock]=useState(false);
  useEffect(()=>{show(null);rename(null);copy(null)},[user?.id,workspace,enabled]);
  useEffect(()=>{
    if(!menu)return;
    function dismiss(e){if(e.key==='Escape'||e.type==='pointerdown'&&!e.target.closest('.exam-menu'))show(null)}
    document.addEventListener('pointerdown',dismiss);
    document.addEventListener('keydown',dismiss);
    return ()=>{document.removeEventListener('pointerdown',dismiss);document.removeEventListener('keydown',dismiss)}
  },[menu]);
  const map=new Map(folders.map(f=>[f.id,f]));
  function path(id){
    const seen=new Set();
    while(map.has(id)&&!seen.has(id)){seen.add(id);id=map.get(id).parentId}
    return [...seen].reverse().map(k=>map.get(k));
  }
  const label=id=>path(id).map(f=>f.name).join(' / ')||'Đề cá nhân';
  const children=id=>folders.filter(f=>(map.has(f.parentId)?f.parentId:root)===id)
    .sort((a,b)=>Number(!!b.favorite)-Number(!!a.favorite));
  const key=t=>t.kind+t.id;
  const item=(kind,data)=>({kind,id:data.id,data});
  const folder=f=>item('folder',f),exam=e=>item('exam',e);
  const isFolder=t=>t.kind==='folder';
  const owned=t=>t?.data.ownerId===user?.id&&!!user?.id;
  const name=t=>isFolder(t)?t.data.name:t.data.title;
  const ref=t=>doc(isFolder(t)?F():E(),t.id);
  const open=t=>isFolder(t)?go(t.id):inspect(t.id);
  const staged=clip&&(clip.kind==='folder'?folder(map.get(clip.id)||{}):exam(exams.find(e=>e.id===clip.id)||{}));
  async function run(fn){
    if(busy)return;
    show(null);lock(true);
    try{await fn()}catch(e){window.alert('Không thực hiện được. '+e.message)}finally{lock(false)}
  }
  function transfer(t,dest,duplicate=false){
    if(!owned(t)||dest!==root&&!owned(folder(map.get(dest)||{})))throw Error('Chỉ dùng thư mục và đề của bạn.');
    if(isFolder(t)&&path(dest).some(f=>f.id===t.id))throw Error('Không thể đặt thư mục vào chính nó hoặc thư mục con.');
    if(!duplicate)return updateDoc(ref(t),isFolder(t)?{parentId:dest}:{folderId:dest});
    const batch=writeBatch(db);
    let n=0;
    function add(node,parent){
      if(++n>450)throw Error('Hãy sao chép từng nhóm nhỏ hơn.');
      if(!isFolder(node)){batch.set(doc(E()),draftCopy(node.data,user,workspace,parent));return}
      const next=doc(F());
      batch.set(next,{name:name(node)+(node===t?' (Bản sao)':''),parentId:parent,ownerId:user.id,workspaceId:workspace,createdAt:new Date().toISOString(),color:node.data.color||''});
      for(const child of children(node.id))if(owned(folder(child)))add(folder(child),next.id);
      for(const e of exams)if(e.folderId===node.id&&owned(exam(e)))add(exam(e),next.id);
    }
    add(t,dest);
    return batch.commit();
  }
  function paste(dest){
    if(!owned(staged))return;
    run(async()=>{await transfer(staged,dest,clip.duplicate);if(!clip.duplicate)copy(null);go(dest)})
  }
  function remove(t){
    if(!window.confirm(isFolder(t)?'Xóa thư mục này? Đề và thư mục con sẽ chuyển lên một cấp.':'Xóa vĩnh viễn đề “'+name(t)+'”? Có thể ảnh hưởng bài đã giao.'))return;
    const batch=writeBatch(db);
    if(isFolder(t)){
      const parent=map.has(t.data.parentId)?t.data.parentId:root;
      for(const f of children(t.id))if(owned(folder(f)))batch.update(ref(folder(f)),{parentId:parent});
      for(const e of exams)if(e.folderId===t.id&&owned(exam(e)))batch.update(ref(exam(e)),{folderId:parent});
    }
    batch.delete(ref(t));
    return batch.commit().then(()=>{if(isFolder(t)&&current===t.id)go(map.has(t.data.parentId)?t.data.parentId:root)})
  }
  function action(t,a){
    show(null);
    if(!owned(t))return;
    if(a==='rename')rename(key(t));
    if(a==='cut'||a==='copy')copy({kind:t.kind,id:t.id,duplicate:a==='copy'});
    if(a==='delete')run(()=>remove(t));
  }
  function popup(e,t){
    e.preventDefault();e.stopPropagation();
    setTile(!!e.currentTarget.closest?.('[data-tile]'));
    const r=e.currentTarget.getBoundingClientRect();
    show({t,x:Math.max(6,Math.min(e.clientX||r.left,window.innerWidth-268)),y:Math.max(6,Math.min(e.clientY||r.bottom,window.innerHeight-488))})
  }
  function events(t){
    if(!owned(t)||!enabled||busy||edit===key(t))return {};
    return {tabIndex:0,draggable:true,onContextMenu:e=>popup(e,t),
      onDragStart:e=>e.dataTransfer.setData('application/x-edutest',key(t)),
      onKeyDown:e=>{
        if(e.target!==e.currentTarget)return;
        const a=e.ctrlKey||e.metaKey?({c:'copy',x:'cut',v:'paste'})[e.key.toLowerCase()]:({F2:'rename',Delete:'delete'})[e.key];
        if(a){setTile(!!e.currentTarget.closest?.("[data-tile]"));e.preventDefault();e.stopPropagation();a==='paste'?paste(isFolder(t)?t.id:current):action(t,a)}
      }}
  }
  function drop(dest){return {onDragOver:e=>{if(e.dataTransfer.types.includes('application/x-edutest'))e.preventDefault()},onDrop:e=>{
    const k=e.dataTransfer.getData('application/x-edutest');
    const t=folders.map(folder).concat(exams.map(exam)).find(t=>key(t)===k);
    if(t){e.preventDefault();run(()=>transfer(t,dest))}
  }}}
  function title(t){
    if(edit!==key(t))return <span className="truncate">{t.data.favorite?'★ ':''}{name(t)}</span>;
    return <input autoFocus aria-label="Tên mới" className="w-full min-w-0 border rounded p-1 text-slate-900 bg-white" defaultValue={name(t)}
      onFocus={e=>e.target.select()} onClick={e=>e.stopPropagation()} onBlur={()=>rename(null)}
      onKeyDown={e=>{
        e.stopPropagation();
        if(e.key==='Escape')rename(null);
        if(e.key==='Enter'){
          e.preventDefault();const v=e.target.value.trim();
          if(v&&owned(t))run(async()=>{await updateDoc(ref(t),isFolder(t)?{name:v}:{title:v});rename(null)})
        }
      }}/>;
  }
  function more(t){return owned(t)&&enabled&&<button type="button" aria-label={'Tùy chọn '+name(t)} className="p-2 rounded-lg hover:bg-blue-100 text-blue-600" onClick={e=>popup(e,t)}><MoreVertical size={18}/></button>}
  function tree(id=root,depth=0){
    return children(id).map(f=>{
      const t=folder(f),hidden=fold[f.id]&&!path(current).some(p=>p.id===f.id&&current!==f.id);
      return <React.Fragment key={f.id}>
        <div {...events(t)} {...drop(f.id)} style={{paddingLeft:Math.min(depth*14,70)}} className={'flex items-center gap-1 rounded-xl py-1 text-sm font-semibold hover:bg-blue-50 '+(current===f.id?'bg-blue-100 text-blue-800':'')}>
          {children(f.id).length>0&&<button aria-label="Mở hoặc thu gọn" aria-expanded={!hidden} onClick={()=>toggle({...fold,[f.id]:!hidden})}><ChevronRight size={16} className={hidden?'':'rotate-90'}/></button>}
          {edit===key(t)&&!tile?title(t):<button {...events(t)} className="flex flex-1 min-w-0 items-center gap-2 py-2 text-left" onClick={()=>go(f.id)}><Folder className="shrink-0" color={f.color||'#da8900'} size={18}/><span className="truncate">{f.favorite?'★ ':''}{name(t)}</span></button>}
          <small>{exams.filter(e=>e.folderId===f.id).length}</small>{more(t)}
        </div>
        {!hidden&&tree(f.id,depth+1)}
      </React.Fragment>
    })
  }
  function context(){
    if(!menu||!enabled)return null;
    const {t,x,y}=menu;
    const dest=isFolder(t)?t.id:current;
    const options=[{id:root},...folders.filter(f=>owned(folder(f))&&(!isFolder(t)||!path(f.id).includes(t.data)))];
    return <div className="exam-menu fixed z-[200] bg-white rounded-xl shadow-2xl border p-2 text-sm text-slate-900 overflow-auto" style={{left:x,top:y,width:'min(260px,95vw)',maxHeight:'min(480px,95dvh)'}}>
      <button onClick={()=>{show(null);open(t)}}>Mở</button>
      {isFolder(t)&&<button onClick={()=>{show(null);create(t.id)}}>Tạo thư mục con</button>}
      <button onClick={()=>action(t,'rename')}>Đổi tên <kbd>F2</kbd></button>
      {isFolder(t)&&<div className="flex gap-2 items-center px-2 py-1">Màu {['#da8900','#0754ef','#059669','#9333ea','#e11d48'].map(c=><button key={c} aria-label={'Màu '+c} style={{background:c}} className="rounded-full w-6 h-6" onClick={()=>run(()=>updateDoc(ref(t),{color:c}))}/>)}</div>}
      <button onClick={()=>run(()=>updateDoc(ref(t),{favorite:!t.data.favorite}))}>{t.data.favorite?'Bỏ yêu thích':'Thêm vào yêu thích'}<Star size={16}/></button>
      <button onClick={()=>action(t,'cut')}>Cắt <kbd>Ctrl X</kbd></button>
      <button onClick={()=>action(t,'copy')}>Sao chép <kbd>Ctrl C</kbd></button>
      <button disabled={!owned(staged)} onClick={()=>paste(dest)}>Dán <kbd>Ctrl V</kbd></button>
      <details><summary className="cursor-pointer p-2">Di chuyển đến…</summary>
        {options.map(f=><button key={f.id} onClick={()=>run(()=>transfer(t,f.id))}>{label(f.id)}</button>)}
      </details>
      <button className="text-red-600" onClick={()=>action(t,'delete')}>Xóa <kbd>Delete</kbd></button>
    </div>
  }
  const subfolders=enabled?children(current):[];
  return {tree,context,label,drop,exam,events,title,more,
    tiles:subfolders.length>0&&<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {subfolders.map(f=>{
        const t=folder(f);
        return <div data-tile="" key={f.id} {...events(t)} {...drop(f.id)} className="flex items-center rounded-xl border border-blue-100 hover:bg-blue-50 p-2 gap-2 min-w-0">
          {edit===key(t)&&tile?title(t):<button {...events(t)} className="flex items-center gap-2 flex-1 min-w-0 p-2 font-semibold" onClick={()=>go(f.id)}>
            <Folder size={28} className="shrink-0" color={f.color||'#da8900'} fill={f.color||'#ffc83d'}/>
            <span className="truncate">{f.favorite?'★ ':''}{f.name}</span>
          </button>}{more(t)}
        </div>
      })}
    </div>,
    bar:<div className="flex flex-wrap items-center gap-2 text-blue-700 font-semibold text-sm">
      <button {...drop(root)} onClick={()=>go(root)}>Đề cá nhân</button>
      {path(current).map(f=><button key={f.id} {...drop(f.id)} onClick={()=>go(f.id)}>› {f.name}</button>)}
      {owned(staged)&&<button disabled={busy} className="rounded-lg bg-blue-50 px-3 py-2" onClick={()=>paste(current)}>Dán vào đây · {name(staged)}</button>}
    </div>};
}
