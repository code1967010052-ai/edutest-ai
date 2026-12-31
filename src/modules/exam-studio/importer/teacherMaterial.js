import {canonical} from './choices.js';
import {generate,isBuilder,letters,WORD} from './builder.js';
import {connect} from './matching.js';
import {numbered} from './studioModel.js';

const heading=/^\s*(?:[#*=–—-]+\s*)?(answer\s*keys?|answers|key|audio\s*scripts?|tape\s*scripts?|listening\s*scripts?|transcripts?|ma trận đáp án|đáp án(?:\s+tham khảo)?|lời giải(?:\s+chi tiết)?|giải thích|explanations?|solutions?|hướng dẫn chấm)(?:\s*(?:&|and|và|\/)\s*(?:audio\s*scripts?|answer\s*keys?|hướng dẫn chấm|lời giải|thang điểm|biểu điểm))?(?=\s*[:：–—-]|\s*$|\s+\d+[.)]|\t)\s*[:：–—-]?\s*(.*)$/i;
export function splitMaterial(text){
  const lines=String(text||'').replace(/\r/g,'').split('\n');
  const index=lines.findIndex(x=>heading.test(x));
  return index<0?{body:text,teacher:''}:{body:lines.slice(0,index).join('\n'),teacher:lines.slice(index).join('\n')};
}
const clean=x=>String(x??'').normalize('NFC').trim().toLowerCase().replace(/\s+/g,' ');
const roman=['','i','ii','iii','iv','v','vi','vii','viii','ix','x','xi','xii','xiii','xiv','xv'];
const num=x=>String(roman.indexOf(clean(x))>0?roman.indexOf(clean(x)):clean(x));
const taskRef=x=>num(String(x).match(/^(?:task|exercise|bài|question)\s*(\d+|[ivx]+|[a-z])\b/i)?.[1]||x);
const typeOf=h=>/script/i.test(h)?'audioScript':/lời giải|chấm|solution/i.test(h)?'workedSolution':/giải thích|explanation/i.test(h)?'explanation':'answer';

export function readMaterial(raw){
  const rows=[];
  let mode='answer',base=mode,section='',task='',last,columns,tableFields,suggestions=false;
  function push(ref,text,kind=mode){
    last={section,task,ref:String(ref),text:text.trim(),kind};
    rows.push(last);
  }
  for(let line of raw.split(/\r?\n/)){
    line=line.trim().replace(/\u00a0/g,' ');
    if(!line)continue;
    const h=line.match(heading);
    if(h){
      suggestions=false;mode=typeOf(h[1]);
      if(!h[2]&&!columns){
        if(!task||mode!=='audioScript')base=mode;
        tableFields=null;
      }
      last=null;line=h[2];
      if(!line)continue;
    }
    const sec=line.match(/^(?:section|part|phần)\s+([^\s.:–-]+)/i)||line.match(/^(listening|reading(?: and writing)?|writing|speaking|nghe|đọc hiểu)\s*[:.]?$/i);
    if(sec){section=num(sec[1]);task='';last=null;columns=null;continue;}
    const group=line.match(/^(?:task|exercise|bài)\s*([ivx]+|\d+|[a-z])\b\s*[.):–-]?\s*(.*)$/i)||
      line.match(/^(?:question|câu)\s+(\d+)\s*[:.]\s*(?=\(?\d+[.)-])(.+)$/i)||
      line.match(/^([ivx]+|\d+)[.)]$/i)||line.match(/^([ivx]+)[.)]\s*(.+)$/i);
    if(group){
      suggestions=false;task=num(group[1]);last=null;columns=null;mode=base;
      line=group[2]||'';
      if(!/^(?:\(?\d+|key\s*:|audio script)/i.test(line))continue;
      const inline=line.match(heading);
      if(inline){mode=typeOf(inline[1]);line=inline[2];if(!line)continue;}
    }
    if(suggestions&&last){last.text+='\n'+line;continue;}
    if(/^suggested questions|^pupil[’']?s answer/i.test(line)){suggestions=true;mode='explanation';last=null;}
    const cells=line.split(/\s*(?:\t+|\|)\s*/).filter(Boolean);
    if(cells.length>1){
      if(/^(câu|questions?|no\.?)$/i.test(cells[0])&&/^(đáp án|answers?)$/i.test(cells[1])){
        tableFields=cells.slice(2).map(typeOf);continue;
      }
      if(/^(câu|questions?|no\.?)$/i.test(cells[0]))cells.shift();
      if(cells.every(x=>/^\d+$/.test(x))){columns=cells;continue;}
      if(columns){
        if(/^(answers?|đáp án|key)$/i.test(cells[0]))cells.shift();
        if(cells.length===columns.length){columns.forEach((n,i)=>push(n,cells[i]));columns=null;continue;}
      }
      if(/^\d+$/.test(cells[0])&&cells.length<=4){
        push(cells[0],cells[1]);
        if(cells[2])push(cells[0],cells[2],tableFields?.[0]==='workedSolution'||cells[3]?'workedSolution':'explanation');
        if(cells[3])push(cells[0],cells[3],'explanation');
        continue;
      }
    }
    if(mode==='answer'&&/^(?:\d+\s+[A-F]\s*)+$/i.test(line)){
      for(const [,ref,text] of line.matchAll(/(\d+)\s+([A-F])/ig))push(ref,text);
      continue;
    }
    if(mode==='answer'&&/^\d+[.):-]\s*[A-F](?:\s*[,;]\s*\d+[.):-]\s*[A-F])+$/i.test(line)){
      for(const [,ref,text] of line.matchAll(/(\d+)[.):-]\s*([A-F])/ig))push(ref,text);
      continue;
    }
    const id=line.match(/^\[([^\]]+)\]\s*[:.-]?\s*(.+)$/);
    if(id){push(id[1],id[2]);continue;}
    const matches=[...line.matchAll(/(?:^|[;,]\s*|\s+)(?:(?:câu|question)\s*)?(?:\((\d{1,3})\)|(\d{1,3})\s*[.):-](?!\d))\s*/gi)];
    if(matches.length&&matches[0].index===0){
      if(mode!=='answer')matches.splice(1);
      matches.forEach((m,i)=>{
        const part=line.slice(m.index+m[0].length,matches[i+1]?.index).trim();
        const ref=m[1]||m[2];
        const [answer,...supplement]=part.split(/\s+(giải thích|lời giải|explanation|solution)\s*:\s*/i);
        push(ref,answer.replace(/[;,]\s*$/,''));
        for(let i=0;i<supplement.length;i+=2)push(ref,supplement[i+1],typeOf(supplement[i]));
      });
    }else if(last&&last.kind===mode&&mode!=='answer')last.text+='\n'+line;
    else push('',line);
  }
  return rows.filter(r=>r.text);
}

function putAnswer(q,p,text,replace){
  const value=clean(text);
  if(p){
    const target=q.pairs.filter(x=>[clean(x.right.id),clean(x.right.text),clean(x.sourceLabel),String(x.sourceIndex)].includes(value));
    if(target.length!==1)return false;
    const right=target[0].right.id;
    if(Object.entries(q.links).some(([l,r])=>l!==p.left.id&&r===right))return false;
    if(!replace&&q.links[p.left.id])return null;
    q.links=connect(q.links,p.left.id,right);
    return true;
  }
  if(q.needsReview)return false;
  if(!replace&&String(q.answer??'').trim())return null;
  let answer=text;
  if(['single_choice','image_choice'].includes(q.type)){
    if(q.multiple){
      const labels=value.split(/[,;\s&]+/).filter(Boolean);
      const choices=labels.map(x=>q.options.findIndex(o=>clean(o.sourceLabel||o.label)===x&&(o.text||o.mediaId)));
      if(!labels.length||choices.includes(-1)||new Set(choices).size!==choices.length)return false;
      q.answer=canonical(choices);q.answerStatus='matched';return true;
    }
    const hits=q.options.flatMap((opt,i)=>[clean(opt.sourceLabel||opt.label||String.fromCharCode(65+i)),clean(opt.text)].includes(value.replace(/^([a-z])\.$/,'$1'))?[i]:[]);
    if(hits.length!==1||!(q.options[hits[0]].text||q.options[hits[0]].mediaId))return false;
    answer=String(hits[0]);
  }else if(q.type==='true_false'){
    const tf=v=>/^(t|true|đ|đúng|✓|✔)$/i.test(v)?'T':/^(f|false|s|sai|x|✗|✘|×)$/i.test(v)?'F':'';
    if(q.statements?.length){
      const values=value.split(/[,;/\s]+/).map(tf);
      if(values.length!==q.statements.length||values.includes(''))return false;
      q.statements=q.statements.map((s,i)=>({...s,answer:!replace&&s.answer?s.answer:values[i]}));
      return true;
    }
    answer=tf(value);if(!answer)return false;
  }else if(isBuilder(q)){
    const b=q.builder;
    const normalized=s=>clean(s).replace(/\s/g,'');
    if(b.parts.length){
      const expected=q.type===WORD?letters(normalized(text)):clean(text).split(' ');
      const actual=b.parts.flatMap(x=>q.type===WORD?[clean(x.text)]:clean(x.text).split(' '));
      if(JSON.stringify(actual.sort())!==JSON.stringify(expected.sort()))return false;
    }
    if(!b.parts.length)q.builder=generate(q.type,text);
    else if(q.type!==WORD){
      const remaining=[...b.parts],parts=[];
      let rest=value;
      while(rest){
        const hit=remaining.findIndex(t=>rest===clean(t.text)||rest.startsWith(clean(t.text)+' '));
        if(hit<0)return false;
        const [t]=remaining.splice(hit,1);parts.push(t);rest=rest.slice(clean(t.text).length).trim();
      }
      q.builder={...b,parts};
    }
  }else if(q.type==='needs_review'||/^pupil[’']?s answer/i.test(value)||(/_{3,}\s*\?/.test(q.prompt)&&/^[tf]$/i.test(value)))return false;
  else if(q.type==='error_correction'){
    const split=text.split(/\s*(?:→|->|=>)\s*/);
    if(split.length!==2)return false;
    [answer,q.correctionText]=split;
  }else if(/\d\s*\/\s*\d/.test(text)&&/years? old/i.test(text))answer=text.replace(/\s*\/\s*/,'|');
  else if(['short_answer','fill_in_blanks','word_bank','look_and_write'].includes(q.type))
    answer=text.replace(/(?<=\p{L})\s+\/\s+(?=\p{L})/gu,'|');
  q.answer=answer;q.answerStatus='matched';return true;
}

export function mergeMaterial(source,raw,replace=false){
  if(!replace&&source.materialProcessed)return source;
  const doc=numbered(source),units=[],tasks=[],warnings=[];
  for(const [si,s] of doc.sections.entries())for(const [ti,t] of s.tasks.entries()){
    t.origin??={section:num(s.title.match(/^(?:section|part|phần)\s*([\w]+)/i)?.[1]||si+1),title:clean(s.title),task:taskRef(t.title)||String(ti+1)};
    tasks.push(t);
    let n=0;
    for(const q of t.questions){
      if(q.isExample)continue;
      if(q.pairs){
        q.pairs=q.pairs.map((p,i)=>({...p,sourceIndex:p.sourceIndex??i+1,
          sourceLabel:p.sourceLabel||p.source?.pair?.rightLabel||p.source?.pair?.rightOptions?.[i]?.label||String.fromCharCode(65+i)}));

      }
      for(const p of q.pairs||[null]){
        n++;
        const owner=p||q;
        owner.origin??={...t.origin,ref:String(owner.sourceRef||n)};
        units.push({q,p,t,owner,origin:owner.origin});
      }
    }
  }
  const inScope=(o,r)=>(!r.section||r.section===o.section||o.title===r.section||o.title.endsWith(' '+r.section))&&(!r.task||o.task===r.task);
  const pending=new Map();
  for(const r of readMaterial(raw)){
    const scope=tasks.filter(t=>inScope(t.origin,r));
    const candidates=units.filter(u=>inScope(u.origin,r)&&(u.origin.ref===r.ref||u.owner.id===r.ref||
      (r.ref&&clean(u.q.prompt)===clean(r.ref))));
    const issue={...r,taskId:scope.length===1?scope[0].id:null};
    if(!r.ref&&scope.length===1&&r.kind!=='answer'){
      const t=scope[0];
      if(replace||!t[r.kind]){t[r.kind]=r.text;t.autoFields={...t.autoFields,[r.kind]:r.text};}
      continue;
    }
    if(candidates.length!==1){warnings.push({...issue,targets:candidates.map(u=>({id:u.q.id,part:u.p?.id})),reason:candidates.length?'Trùng số câu':'Không xác định được vị trí'});continue;}
    const u=candidates[0],k=u.owner.id+'|'+r.kind;
    if(pending.has(k)){warnings.push({...issue,id:u.q.id,part:u.p?.id,reason:'Có nhiều giá trị'});pending.set(k,null);}
    else pending.set(k,{...u,r});
  }
  // Allow a complete, conflict-free permutation on explicit re-import.
  const byGroup=new Map();
  for(const entry of pending.values()){
    if(!entry?.p||entry.r.kind!=='answer')continue;
    const list=byGroup.get(entry.q)||[];
    list.push(entry);byGroup.set(entry.q,list);
  }
  for(const [q,list] of byGroup){
    const targets=list.map(e=>q.pairs.find(x=>[clean(x.right.id),clean(x.right.text),clean(x.sourceLabel),String(x.sourceIndex)].includes(clean(e.r.text)))?.right.id);
    if(replace&&list.length===q.pairs.length&&targets.every(Boolean)&&new Set(targets).size===list.length)q.links={};
    list.forEach((e,i)=>{if(targets[i]&&targets.indexOf(targets[i])!==targets.lastIndexOf(targets[i]))e.conflict=true;});
  }
  for(const entry of pending.values()){
    if(!entry)continue;
    const {q,p,owner,r}=entry;
    if(r.kind!=='answer'){
      if(!replace&&owner[r.kind])continue;
      owner[r.kind]=r.text;
    }else{
      const result=!entry.conflict&&putAnswer(q,p,r.text,replace);
      if(result===null)continue;
      if(!result){warnings.push({...r,id:q.id,part:p?.id,reason:'Không khớp dạng câu hoặc lựa chọn'});continue;}
    }
    owner.autoFields={...owner.autoFields,[r.kind]:r.kind==='answer'?(p?q.links[p.left.id]:q.statements?.length?q.statements.map(s=>s.answer).join(''):q.answer):r.text};
  }
  return {...doc,teacherRaw:raw,materialProcessed:true,materialWarnings:warnings};
}
