import React from 'react';
import {relocate} from './structure.js';

const format='application/x-edutest-block';
export function OrderTools({kind,parent,items,index,change,insert,destinations,children}) {
  const address=i=>({kind,parent,id:items[i]?.id ?? items[i]});
  const action=(from,to,after)=>{
    const accept=from.parent===to.parent || window.confirm(kind==='contentOrder'
      ? 'Đổi chỗ nội dung cùng loại giữa hai Task?'
      : 'Di chuyển sang nhóm khác có thể thay đổi hướng dẫn, đoạn đọc hoặc âm thanh chung. Tiếp tục?');
    if(accept)change(doc=>relocate(doc,from,to,after,()=>true));
  };
  const drop=e=>{
    const raw=e.dataTransfer.getData(format);
    if(!raw)return;
    e.preventDefault();e.stopPropagation();
    let src;
    try{src=JSON.parse(raw);}catch{return;}
    if(src?.kind!==kind)return;
    const rect=e.currentTarget.getBoundingClientRect();
    action(src,address(index),e.clientY>rect.top+rect.height/2);
  };
  const empty=index==null;
  return <div className="studio-order" onDragOver={e=>{if(e.dataTransfer.types.includes(format))e.preventDefault();}} onDrop={drop}>
    {empty ? <span>Thả vào đây</span> : <>
      <button type="button" draggable onDragStart={e=>{e.stopPropagation();e.dataTransfer.setData(format,JSON.stringify(address(index)));}}
        title="Kéo đến nửa trên hoặc dưới thanh đích" className="cursor-grab">⠿ Kéo</button>
      {[-1,1].map(d=><button key={d} type="button" title={d<0?'Lên':'Xuống'} disabled={index+d<0 || index+d>=items.length}
        onClick={()=>action(address(index),address(index+d),d>0)}>{d<0?'↑':'↓'}</button>)}
      {destinations?.some(d=>d.id!==parent) && <select value="" className="max-w-full p-1 rounded" aria-label="Di chuyển sang nhóm khác"
        onChange={e=>{if(e.target.value)action(address(index),{kind,parent:e.target.value},false);}}>
        <option value="">Chuyển đến…</option>
        {destinations.filter(d=>d.id!==parent).map(d=><option key={d.id} value={d.id}>{d.title}</option>)}
      </select>}
      {insert && <><button type="button" onClick={()=>insert(index)}>+ Trước</button>
      <button type="button" onClick={()=>insert(index+1)}>+ Sau</button></>}
    </>}
    {children}
  </div>;
}
