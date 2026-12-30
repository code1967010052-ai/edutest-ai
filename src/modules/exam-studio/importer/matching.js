const uid=()=>crypto.randomUUID();
export const newPair=(points=.25)=>({id:uid(),points,left:{id:uid(),text:''},right:{id:uid(),text:''}});
export const newMatch=(points)=>({id:uid(),type:'matching',prompt:'Nối các cặp phù hợp.',pairs:[newPair(points)],links:{},shuffleRight:true,mediaIds:[]});
export const total=pairs=>Number(pairs.reduce((sum,p)=>sum+(p.isExample?0:Number(p.points||0)),0).toFixed(2));

export function groupTask(task){
  const rows=(task.questions||[]).filter(q=>q.type==='matching_pair'&&!q.isExample);
  if(!rows.length)return task;
  const first=rows[0], options=rows.find(q=>q.pair?.rightOptions?.length)?.pair.rightOptions||[];
  const links={};
  const sound=rows.find(q=>q.audioUrl);
  const existing=task.questions.find(q=>q.type==='matching');
  const groupSound=existing||sound;
  const pairs=rows.map((q,i)=>{
    const old=q.pair||{}, option=options[i];
    const image=old.leftMediaId||q.mediaIds?.[0]||'';
    const both=!!(old.rightMediaId||option?.text);
    const text=old.leftText||q.prompt||'';
    return {id:q.id,points:q.points??.25,
      left:{id:'L-'+q.id,text:/^(?:Mục(?: nối)?|Cặp nối) \d+$/i.test(text)?String(i+1):text,mediaId:old.numberedPicture?'':both?image:''},
      right:{id:'R-'+q.id,text:option?.text||'',mediaId:old.rightMediaId||(both?'':image)},
      ...(q.audioUrl&&q.audioUrl!==groupSound?.audioUrl?{pairAudio:{id:q.id,audioUrl:q.audioUrl,audioName:q.audioName,maxPlays:q.maxPlays,allowSeek:q.allowSeek}}:{}),
      ...(q.pair?{source:q}:{})};
  });
  rows.forEach((q,i)=>{
    const key=String(q.answer??'').trim().toUpperCase();
    const j=options.findIndex(o=>key&&String(o.label).toUpperCase()===key);
    if (q.pair?.numberedPicture) {
      if (pairs[j]) links[pairs[j].left.id] = pairs[i].right.id;
    } else if (pairs[j]) links[pairs[i].left.id] = pairs[j].right.id;
  });
  if(existing)return {...task,questions:task.questions.filter(q=>!rows.includes(q)).map(q=>q===existing?
    {...q,pairs:[...q.pairs,...pairs],links:{...q.links,...links}}:q)};
  const group={...first,id:'match-'+first.id,pair:null,answer:'',type:'matching',mediaIds:[],prompt:'Nối các cặp phù hợp.',
    audioUrl:sound?.audioUrl||'',audioName:sound?.audioName||'',maxPlays:sound?.maxPlays,allowSeek:sound?.allowSeek,
    pairs,links,shuffleRight:true,needsReview:false};
  return {...task,questions:task.questions.flatMap(q=>q===first?[group]:rows.includes(q)?[]:[q])};
}

export function connect(links,left,right){
  const next=Object.fromEntries(Object.entries(links).filter(([l,r])=>l!==left&&r!==right));
  if(right)next[left]=right;
  return next;
}
export function projectMatch(q,media){
  const project=item=>({id:item.id,text:item.text||'',imageUrl:media[item.mediaId]?.dataUrl||''});
  const right=q.pairs.map(p=>project(p.right));
  const examples=q.pairs.filter(p=>p.isExample).map(p=>({
    id:p.id,left:project(p.left),right:right.find(item=>item.id===q.links[p.left.id]) || null,
  }));
  const reserved=new Set(examples.map(sample=>sample.right?.id));
  const graded=q.pairs.filter(p=>!p.isExample);
  return {matching:{left:graded.map(p=>project(p.left)),right:right.filter(item=>!reserved.has(item.id)),
    shuffleLeft:!!q.shuffleLeft,shuffleRight:!!q.shuffleRight,...(examples.length?{examples}:{})},
    matchKey:graded.map(p=>({id:p.id,leftId:p.left.id,rightId:q.links[p.left.id]||'',points:p.points===''?NaN:Number(p.points)})),points:total(graded)};
}
export function validMatch({matching:m,matchKey:k}){
  const filled=x=>Boolean(x?.text?.trim()||x?.imageUrl);
  const ids=new Set(m.right.map(x=>x.id));
  return k.length>0&&k.length===m.left.length&&k.length===ids.size&&
    [...m.left,...m.right].every(filled)&&(m.examples||[]).every(sample=>filled(sample.left)&&filled(sample.right))&&
    k.every(p=>ids.delete(p.rightId)&&Number.isFinite(p.points)&&p.points>=0);
}
export const solution=q=>Object.fromEntries(q.matchKey.map(p=>[p.leftId,p.rightId]));
export const complete=(q,value)=>q.matching.left.every(x=>value?.[x.id]);
export function gradeMatch(q,value){
  const hits=q.matchKey.filter(p=>p.rightId&&value?.[p.leftId]===p.rightId);
  return {earned:total(hits),correct:hits.length,isCorrect:hits.length===q.matchKey.length&&hits.length>0};
}
export function matchText(q,value){
  return q.matching.left.map((x,i)=>{
    const j=q.matching.right.findIndex(y=>y.id===value?.[x.id]);
    return (x.text||'Hình '+(i+1))+' → '+(j<0?'—':q.matching.right[j].text||'Hình '+(j+1));
  }).join(' · ');
}
