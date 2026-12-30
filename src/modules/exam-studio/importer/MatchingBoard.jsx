import React,{useState} from 'react';
import {connect} from './matching.js';
import './matching.css';

function order(items,shuffle){
  const ids=items.map(x=>x.id);
  if(shuffle)for(let i=ids.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [ids[i],ids[j]]=[ids[j],ids[i]];
  }
  return ids;
}

export function MatchingBoard({matching:m,value={},onChange,feedback,locked={}}){
  const examples = [...(m.examples || []).filter(sample=>sample.right)];
  if (m.example) examples.unshift({
    left:{id:'__match_example_left',text:m.example.text},
    right:{id:'__match_example_right',imageUrl:m.example.imageUrl},
  });
  const fixed = {...locked,...Object.fromEntries(examples.map(sample=>[sample.left.id,sample.right.id]))};
  const links = {...value,...fixed};
  const [picked,pick]=useState(null);
  const [attempts,count]=useState(0);
  const [ids]=useState(()=>[order(m.left,onChange&&m.shuffleLeft),order(m.right,onChange&&m.shuffleRight)]);
  const [left,right]=[m.left,m.right].map((items,i)=>[...items].sort((a,b)=>ids[i].indexOf(a.id)-ids[i].indexOf(b.id)));
  left.unshift(...examples.map(sample=>sample.left));
  right.unshift(...examples.map(sample=>sample.right));
  const select=(side,id,start=picked)=>{
    if(!start||start.side===side)return pick(start?.id===id?null:{side,id});
    const l=side?start.id:id,r=side?id:start.id;
    if(fixed[l] || Object.values(fixed).includes(r))return;
    if(!left.some(x=>x.id===l)||!right.some(x=>x.id===r))return;
    onChange(connect(value,l,value[l]===r?'':r));
    count(n=>n+1);pick(null);
  };
  const card=(x,side,i)=>{
    const isFixed=side?Object.values(fixed).includes(x.id):Boolean(fixed[x.id]);
    const j=side?left.findIndex(y=>links[y.id]===x.id):i;
    const linked=j>=0&&links[left[j].id];
    const status=linked&&feedback&&!isFixed?(feedback[left[j].id]===linked?'hit':'miss'):'';
    return <button key={x.id} type="button" className={'match-card '+status} data-side={side ? 'right' : 'left'}
      data-linked={Boolean(linked)} disabled={!onChange || isFixed}
      aria-pressed={picked?.id===x.id} draggable={!!onChange && !isFixed} onClick={()=>select(side,x.id)}
      onDragStart={e=>{pick({side,id:x.id});e.dataTransfer.setData('application/x-match',x.id);}}
      onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();select(side,x.id,{side:1-side,id:e.dataTransfer.getData('application/x-match')});}}>
      {isFixed ? <b>Mẫu</b> : linked && <b>#{j+1}</b>}
      {x.imageUrl&&<img src={x.imageUrl} alt={'Hình '+(i+1)} draggable={false}/>}
      {x.text||(!x.imageUrl?'…':'')}
    </button>;
  };
  const numericLeft=left.length>0&&left.every(item=>!item.imageUrl&&/^\d+\.?$/.test(item.text?.trim()));
  return <div className="match-play" data-numeric-left={numericLeft}>
    {onChange&&<p>Chọn hai thẻ hoặc kéo thả để nối. Chọn lại cùng cặp để gỡ.</p>}
    <div className="match-grid" style={{gridTemplateRows:'repeat('+left.length+', minmax(72px, 1fr))'}}>
      {left.map((x,i)=><React.Fragment key={x.id}>{card(x,0,i)}{right[i] && card(right[i],1,i)}</React.Fragment>)}
      <svg aria-hidden="true" viewBox={'0 0 100 '+100*left.length} preserveAspectRatio="none">
        {left.map((x,i)=>{
          const j=right.findIndex(y=>y.id===links[x.id]);
          return j<0?null:<line key={x.id} x1="0" x2="100" y1={100*i+50} y2={100*j+50} stroke="#0284c7" strokeWidth="3" vectorEffect="non-scaling-stroke"/>;
        })}
      </svg>
    </div>
    {onChange&&<div>Đã nối {m.left.filter(item=>!fixed[item.id]&&value[item.id]).length}/{m.left.filter(item=>!fixed[item.id]).length} {feedback&&' · '+attempts+' lượt thử'}
      <button type="button" onClick={()=>{onChange({...locked});pick(null);count(0);}}>Làm lại</button></div>}
  </div>;
}
