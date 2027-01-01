import {splitScore} from './scores.js';

const sectionPattern=/^phần\s+(III|II|I)\s*[.:\-–]\s*(.+)/iu;
const questionPattern=/^câu\s+(\d{1,2})\s*[.:\-–](?!\d)/iu;
const endPattern=/^(?:[-–—\s]*hết[-–—.\s]*$|hướng dẫn giải|lời giải chi tiết|đáp án)/iu;
const formats={
  I:{type:'single_choice',hint:/nhiều phương án|nhiều lựa chọn/iu},
  II:{type:'true_false',hint:/đúng\s*[/–-]?\s*sai/iu},
  III:{type:'short_answer',hint:/trả lời ngắn/iu},
};
const text=line=>line.plainText||line.text||'';

// Use the text layer for navigation markers only. Keep formulas, figures and
// alternative choices in the rendered PDF, where their positions are known.
export function planMathPdf(lines,fileName){
  if(!/toán|math/iu.test(fileName)&&!lines.slice(0,30).some(l=>/\bmôn\s*:\s*toán/iu.test(text(l))))return null;
  const sections=[];
  const questions=[];
  let part,stop=lines.length;
  for(const [i,line] of lines.entries()){
    const value=text(line).trim();
    if(questions.length&&endPattern.test(value)){stop=i;break;}
    const heading=value.match(sectionPattern);
    if(heading&&formats[heading[1].toUpperCase()].hint.test(heading[2])){
      if(questions.length)questions.at(-1).end=i;
      const key=heading[1].toUpperCase();
      if(sections.some(s=>s.key===key))return null;
      const expected=heading[2].match(/từ câu\s+1\s+đến câu\s+(\d+)/iu)?.[1];
      part={key,title:'Phần '+key,instruction:heading[2],expected:Number(expected)||0,questions:[]};
      sections.push(part);
    }
    const match=part&&value.match(questionPattern);
    if(!match)continue;
    const ref=Number(match[1]);
    if(ref!==part.questions.length+1)return null;
    if(questions.length&&!questions.at(-1).end)questions.at(-1).end=i;
    const question={ref,part:part.key,start:i,ranges:[]};
    part.questions.push(question);
    questions.push(question);
  }
  if(sections.map(s=>s.key).join(',')!=='I,II,III'||sections.some(s=>!s.questions.length||
    (s.expected&&s.questions.length!==s.expected)))return null;
  questions.at(-1).end=stop;
  const {keys,scores}=readKeys(lines.slice(stop));
  const solutions=solutionBlocks(lines.slice(stop));
  const left=Math.max(0,Math.min(...questions.map(q=>lines[q.start].bbox.x))-.008);
  for(const q of questions){
    const rows=lines.slice(q.start,q.end);
    const pages=groupPages(rows);
    for(const [page,group] of pages){
      const first=group[0],last=group.at(-1),next=lines[q.end];
      const top=Math.max(0,first.bbox.y-(page===rows[0].pageNumber ? .003 : 0));
      const bottom=next?.pageNumber===page ? next.bbox.y-.003 : Math.min(.95,last.bbox.y+last.bbox.h+.008);
      if(bottom<=top)return null;
      q.ranges.push({pageNumber:page,bbox:{x:left,y:top,w:.96-left,h:bottom-top}});
    }
    q.solutionRanges=[];
    const block=solutions.get(q.part+':'+q.ref);
    if(block)for(const [pageNumber,group] of groupPages(block.rows)){
      const top=Math.max(0,group[0].bbox.y-.005);
      const bottom=block.next?.pageNumber===pageNumber?block.next.bbox.y-.003:
        Math.min(1,group.at(-1).bbox.y+group.at(-1).bbox.h+.012);
      if(bottom>top)q.solutionRanges.push({pageNumber,bbox:{x:left,y:top,w:.96-left,h:bottom-top}});
    }
    q.answer=keys.get(q.part+':'+q.ref)||'';
  }
  return sections.map(section=>({...section,declaredPoints:scores.get(section.key)}));
}

function groupPages(rows){
  const pages=new Map();
  for(const row of rows){
    if(!pages.has(row.pageNumber))pages.set(row.pageNumber,[]);
    pages.get(row.pageNumber).push(row);
  }
  return pages;
}

// Solution pages repeat question numbers in each part. Skip the repeated stem.
function solutionBlocks(lines){
  const blocks=new Map();
  let part,id,start;
  for(let i=0;i<=lines.length;i++){
    const value=i<lines.length?text(lines[i]).trim():'';
    const heading=value.match(sectionPattern), question=value.match(questionPattern);
    if(heading||question||i===lines.length||/^[-–—\s]*hết[-–—.\s]*$/iu.test(value)){
      if(id&&start!=null)blocks.set(id,blocks.has(id)?null:{rows:lines.slice(start,i),next:lines[i]});
      if(heading)part=heading[1].toUpperCase();
      id=question&&part?part+':'+Number(question[1]):null;
      start=null;
    }else if(id&&start==null&&/^(?:phương pháp|cách giải|lời giải|hướng dẫn giải)\s*[:.]?(?:\s|$)/iu.test(value)){
      start=i;
    }
  }
  return blocks;
}

function readKeys(lines){
  const keys=new Map(), conflicts=new Set(), scores=new Map();
  let part='';
  for(const line of lines){
    const value=text(line).trim();
    const heading=value.match(sectionPattern);
    if(heading){
      part=heading[1].toUpperCase();
      const score=heading[2].match(/\((\d+(?:[,.]\d+)?)\s*điểm\)/iu)?.[1];
      if(score&&!scores.has(part))scores.set(part,Number(score.replace(',','.')));
      continue;
    }
    if(questionPattern.test(value)){part='';continue;}
    if(!part)continue;
    const entries=[...value.matchAll(/(?:^|\s)(\d{1,2})\s*\)\s*([A-D]|[ĐS]{4}|-?\d+(?:[,.]\d+)?)(?=\s|$)/giu)];
    if(!entries.length||entries.map(m=>m[0]).join('').trim()!==value)continue;
    for(const [,ref,answer] of entries){
      if(part==='I'&&!/^[A-D]$/i.test(answer)||part==='II'&&!/^[ĐS]{4}$/iu.test(answer)||
        part==='III'&&!/^-?\d+(?:[,.]\d+)?$/.test(answer))continue;
      const id=part+':'+Number(ref);
      const key=answer.toUpperCase();
      if(keys.has(id)&&keys.get(id)!==key)conflicts.add(id);
      keys.set(id,key);
    }
  }
  for(const id of conflicts)keys.delete(id);
  return {keys,scores};
}

export async function composeMathPdf(raw,plan,crop,defaultPoints=.25,combine){
  const mediaMap={};
  const sections=[];
  for(const part of plan){
    const format=formats[part.key];
    const sectionId='math-part-'+part.key;
    const questions=[];
    const scores=part.declaredPoints>0?splitScore(part.declaredPoints,part.questions.length):[];
    for(const [questionIndex,item] of part.questions.entries()){
      const id=sectionId+'-q'+item.ref;
      const mediaIds=[];
      for(const [index,range] of item.ranges.entries()){
        const page=raw.pages.find(p=>p.pageNumber===range.pageNumber);
        const dataUrl=await crop(page?.previewUrl,range.bbox,1050,.83,'image/webp');
        if(!dataUrl)return null;
        const mediaId=id+'-page-'+(index+1);
        mediaMap[mediaId]={id:mediaId,name:'Phần '+part.key+' · Câu '+item.ref+' · Trang '+range.pageNumber,
          pageNumber:range.pageNumber,bbox:range.bbox,source:'pdf_question',dataUrl};
        mediaIds.push(mediaId);
      }
      const letters=['A','B','C','D'];
      const tf=format.type==='true_false';
      const answer=format.type==='single_choice' ? String(letters.indexOf(item.answer)) : item.answer;
      const solution=[];
      for(const range of item.solutionRanges){
        const page=raw.pages.find(p=>p.pageNumber===range.pageNumber);
        const image=await crop(page?.previewUrl,range.bbox,820,.78,'image/webp');
        if(!image){solution.length=0;break;}
        solution.push(image);
      }
      const explanationImageUrl=solution.length>1?await combine?.(solution,'image/webp'):solution[0];
      const key=tf||answer==='-1'?'':item.answer.includes(',')?answer+'|'+answer.replace(',','.'):answer;
      questions.push({
        id,sourceRef:String(item.ref),questionRef:String(item.ref),type:format.type,points:scores[questionIndex]??defaultPoints,
        prompt:'',mediaIds,pageNumber:item.ranges[0].pageNumber,pdfQuestion:true,fixedOrder:true,
        answer:key,
        ...(item.answer?{autoFields:{answer:tf?item.answer.replaceAll('Đ','T').replaceAll('S','F'):key}}:{}),
        ...(explanationImageUrl?{explanationImageUrl}:{}),
        answerStatus:item.answer?'matched':'missing',
        options:format.type==='single_choice'?letters.map(label=>({id:id+'-'+label,label,text:'Phương án '+label})):[],
        ...(tf?{statements:letters.map((label,i)=>({id:id+'-'+label,text:'Ý '+label.toLowerCase()+')',
          answer:({Đ:'T',S:'F'})[item.answer[i]]||''}))}:{}),
      });
    }
    sections.push({id:sectionId,title:part.title,...(part.declaredPoints!=null?{declaredPoints:part.declaredPoints}:{}),skill:'general',tasks:[{
      id:sectionId+'-task',title:'',instruction:part.instruction,taskType:'general',questions,mediaIds:[],
    }]});
  }
  return {
    schemaVersion:'import_v2',sourceType:'pdf',fileName:raw.fileName,sourceText:'',sections,mediaMap,
    pages:raw.pages.map(page=>({...page,mediaIds:Object.values(mediaMap).filter(a=>a.pageNumber===page.pageNumber).map(a=>a.id)})),
    title:raw.fileName.replace(/\.pdf$/i,''),mathPdf:true,
    targetScore:Number(sections.reduce((n,s)=>n+s.tasks[0].questions.reduce((sum,q)=>sum+q.points,0),0).toFixed(2)),
  };
}
