import {indices,canonical} from './choices.js';
import {contentOrder,numbered} from './studioModel.js';

// Build a writable tree without cloning heavy page and media payloads.
function tree(doc) {
  return {...doc,sections:doc.sections.map(s=>({...s,tasks:s.tasks.map(t=>({
    ...t,contentOrder:[...contentOrder(t)],questions:t.questions.map(q=>({
      ...q,...(q.pairs?{pairs:[...q.pairs]}:{}),mediaIds:[...(q.mediaIds||[])],statements:[...(q.statements||[])],options:[...(q.options||[])],
    })),
  }))}))};
}

export function relocate(doc,source,target,after=false,confirm=window.confirm) {
  if (source.kind!==target.kind) return doc;
  const next=tree(doc);
  const tasks=next.sections.flatMap(s=>s.tasks);
  const all=[...next.sections,...tasks,...tasks.flatMap(t=>t.questions)];
  const from=source.parent ? all.find(n=>n.id===source.parent) : next;
  const to=target.parent ? all.find(n=>n.id===target.parent) : next;
  const key=source.kind;
  if(!from || !to || !['sections','tasks','questions','contentOrder','mediaIds','statements','options','pairs'].includes(key)) return doc;
  const src=from[key],dst=to[key];
  if(!Array.isArray(src)||!Array.isArray(dst)) return doc;
  const locate=(arr,id)=>arr.findIndex(x=>(x.id ?? x)===id);
  const i=locate(src,source.id);
  if(i<0 || (src===dst && source.id===target.id))return doc;
  if(src!==dst) {
    if (!['questions','tasks','mediaIds','contentOrder'].includes(key)) return doc;
    if (!confirm('Di chuyển sang nhóm khác có thể thay đổi đoạn đọc, hướng dẫn và âm thanh chung. Tiếp tục?'))return doc;
    if(key==='mediaIds' && dst.includes(source.id))return doc;
    if(key==='contentOrder'){
      const field=source.id;
      if(!['passage','instruction'].includes(field))return doc;
      [from[field],to[field]]=[to[field] || '',from[field] || ''];
      return next;
    }
  }
  const selected=key==='options'?indices(from.answer).map(i=>src[i]?.id):[];
  const [item]=src.splice(i,1);
  const j=target.id==null?dst.length:locate(dst,target.id);
  if(j<0)return doc;
  dst.splice(j+Number(after),0,item);
  if(key==='mediaIds'){
    if(from.pair)from.pair={...from.pair,leftMediaId:src[0] || ''};
    if(to.pair)to.pair={...to.pair,leftMediaId:dst[0] || ''};
  }
  if(key==='options'){
    from.options=dst.map((opt,n)=>({...opt,label:String.fromCharCode(65+n)}));
    from.answer=canonical(selected.map(id=>locate(dst,id)).filter(i=>i>=0));
  }
  return numbered(next);
}

export function insertAt(doc,kind,parent,index,node) {
  const next=tree(doc);
  const container=parent ? [...next.sections,...next.sections.flatMap(s=>s.tasks)].find(n=>n.id===parent) : next;
  container[kind].splice(index,0,node);
  return numbered(next);
}
