import React,{useState} from 'react';
import {MaterialFields} from './MaterialPanel.jsx';
import {ScoreInput} from './Scores.jsx';
import {connect,newPair,projectMatch,solution} from './matching.js';
import {updateNode} from './studioModel.js';
import {AudioPanel} from './StudioAudio.jsx';
import {OrderTools} from './OrderTools.jsx';
import {MatchingBoard} from './MatchingBoard.jsx';

function editGroup(doc,qid,update){
  const q=doc?.sections.flatMap(s=>s.tasks.flatMap(t=>t.questions)).find(q=>q.id===qid);
  return q?.pairs?updateNode(doc,qid,update(q)):doc;
}

export function editSide(doc,qid,id,patch,asset){
  if(!doc)return doc;
  const q=doc.sections.flatMap(s=>s.tasks.flatMap(t=>t.questions)).find(q=>q.id===qid);
  if(!q?.pairs||!q.pairs.some(p=>p.left.id===id||p.right.id===id))return doc;
  let links=q.links;
  const pairs=q.pairs.map(p=>{
    const side=p.left.id===id?'left':p.right.id===id?'right':null;
    if(!side)return p;
    const next={...p,[side]:{...p[side],...patch}};
    if(!p.source&&!links[p.left.id]&&!Object.values(links).includes(p.right.id)&&
      [next.left,next.right].every(x=>x.mediaId||x.text?.trim()))links=connect(links,p.left.id,p.right.id);
    return next;
  });
  return {...updateNode(doc,qid,{pairs,links}),mediaMap:asset?{...doc.mediaMap,[patch.mediaId]:asset}:doc.mediaMap};
}

export function MatchingEditor({q,media,change,patch,crop,remove,upload,onBusy}){
  const [trial,setTrial]=useState({});
  const mode=q.matchMode||'mixed';
  const projected=projectMatch(q,media);
  function attach(id,file){
    if(!/^image\/(png|jpeg|webp)$/i.test(file?.type))return window.alert('Hãy chọn ảnh PNG, JPEG hoặc WebP.');
    const reader=new FileReader(),mediaId=crypto.randomUUID();
    reader.onload=()=>change(doc=>editSide(doc,q.id,id,{mediaId},{id:mediaId,name:file.name,source:'upload',dataUrl:reader.result}));
    reader.onerror=()=>window.alert('Không đọc được ảnh.');
    reader.readAsDataURL(file);
  }
  function side(x,label,withImage=true,withText=true){
    const update=data=>change(doc=>editSide(doc,q.id,x.id,data));
    return <div tabIndex={0} onPaste={e=>{
      const file=e.clipboardData.files[0];
      if(file){e.preventDefault();attach(x.id,file);}
    }}>
      {withImage&&<>
        {media[x.mediaId]&&<img src={media[x.mediaId].dataUrl} alt={label}/>}
        <label>{x.mediaId?'Thay ảnh':'Tải ảnh'}<input hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{attach(x.id,e.target.files[0]);e.target.value='';}}/></label>
        {crop&&<button type="button" onClick={()=>crop(x.id)}>Cắt PDF</button>}
        <select aria-label={'Kho ảnh '+label} value={x.mediaId||''} onChange={e=>update({mediaId:e.target.value})}>
          <option value="">Không ảnh</option>
          {Object.keys(media).map((id,i)=><option key={id} value={id}>Ảnh {i+1} · {media[id].name}</option>)}
        </select>
      </>}
      {(withText||x.text)&&<textarea aria-label={label} placeholder={label} value={x.text||''} onChange={e=>update({text:e.target.value})}/>}
    </div>;
  }

  return <div className="match-author text-sm">
    <input className="w-full" aria-label="Hướng dẫn nối" value={q.prompt} onChange={e=>patch({prompt:e.target.value})}/>
    <select aria-label="Bố cục nối" value={mode} onChange={e=>patch({matchMode:e.target.value})}>
      <option value="mixed">Hai vế · Hình, chữ, số hoặc nghe</option>
      <option value="caption">Hình → chữ bên dưới</option>
      <option value="images">Hình → hình</option>
      <option value="text">Chữ → chữ</option>
      <option value="number">Số → hình</option>
    </select>

    {['shuffleLeft','shuffleRight'].map((k,i)=><label key={k}><input type="checkbox" checked={!!q[k]} onChange={e=>patch({[k]:e.target.checked})}/> Xáo {i?'phải':'trái'} </label>)}
    <p>Dán ảnh vào từng vế. Cặp mới tự ghép theo hàng. Với đề nhập, hãy chọn đáp án ở từng hàng.</p>
    {q.pairs.map((p,i)=><section className="border-t py-2" key={p.id} data-part={p.id}>
      <OrderTools kind="pairs" parent={q.id} items={q.pairs} index={i} change={change}>Cặp {i+1}</OrderTools>
      <MaterialFields node={p} patch={data=>patch({pairs:q.pairs.map(x=>x===p?{...x,...data}:x)})}/>
      {p.pairAudio&&<AudioPanel node={p.pairAudio} scope={'Cặp '+(i+1)} upload={upload} onBusy={onBusy}
        patch={data=>change(doc=>editGroup(doc,q.id,current=>({
          pairs:current.pairs.map(y=>y.id!==p.id?y:{...y,pairAudio:{...y.pairAudio,...data}})
        })))}/>}
      <div className={mode==='caption'?'match-edit grid-cols-1':'match-edit'} style={mode==='caption'?{gridTemplateColumns:'1fr'}:{}}>
        {side(p.left,'Vế trái '+(i+1),!['text','number'].includes(mode)||!!p.left.mediaId,!['images','caption'].includes(mode))}
        {side(p.right,'Vế phải '+(i+1),!['caption','text'].includes(mode)||!!p.right.mediaId,!['images','number'].includes(mode))}
      </div>
      <label>Đáp án <select data-field="link" value={q.links[p.left.id]||''} onChange={e=>patch({links:connect(q.links,p.left.id,e.target.value)})}>
        <option value="">Chưa ghép</option>
        {q.pairs.map((r,j)=><option key={r.id} value={r.right.id}>Phải {j+1} · {r.right.text||'Hình'}</option>)}
      </select></label>
      <label> Điểm <ScoreInput field="pairPoints" label={'Điểm cặp '+(i+1)} value={p.points} onChange={points=>patch({pairs:q.pairs.map(x=>x===p?{...x,points}:x)})}/></label>
      {q.pairs.length>1&&<button type="button" onClick={()=>patch({pairs:q.pairs.filter(x=>x!==p),links:Object.fromEntries(Object.entries(q.links).filter(([l,r])=>l!==p.left.id&&r!==p.right.id))})}>Xóa cặp nối</button>}
    </section>)}
    <button type="button" onClick={()=>patch({pairs:[...q.pairs,newPair()]})}>+ Thêm cặp nối</button>
    <button type="button" onClick={remove}>Xóa nhóm nối</button>
    <details key={q.pairs.length}><summary>Thử ghép · {q.pairs.length} cặp</summary>
      <MatchingBoard key={JSON.stringify([q.pairs.map(p=>p.id),q.shuffleLeft,q.shuffleRight])} matching={projected.matching} feedback={solution(projected)} value={Object.fromEntries(Object.entries(trial).filter(([l,r])=>q.pairs.some(p=>p.left.id===l)&&q.pairs.some(p=>p.right.id===r)))} onChange={setTrial}/>
    </details>
  </div>;
}
