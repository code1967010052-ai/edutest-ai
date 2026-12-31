import {analyzeExtractedDocument} from './documentAnalyzer.js';
import {mergeMaterial,splitMaterial} from './teacherMaterial.js';
import {expandReadingBlanks} from './reading.js';

const header=/^([IVX]+|\d+)\.\s+(?=Listen and|Read and|Write suitable|Fill in|Look and|Speaking|Let.s talk)/i;
const sourceLine=l=>l.text||l.plainText||'';
export function hasTasks(text){
  return text.split(/\r?\n/).some(line=>header.test(line.trim())||/^(?:task|exercise|bài)\s*[\divx]/i.test(line.trim()));
}

// Retain V2 line positions, page references and image IDs. Only normalize task markers.
export function importStudio(raw,defaultPoints=.25){
  const sourceText=raw.lines.map(sourceLine).join('\n');
  const {teacher,body}=splitMaterial(sourceText);
  let remaining=body.replace(/\r/g,'').length;
  const rows=[];
  for(const line of raw.lines){
    const text=sourceLine(line).replace(/\r/g,'');
    if(teacher&&remaining<=0)break;
    if(teacher&&remaining<text.length){
      const prefix=text.slice(0,remaining);
      rows.push({...line,text:prefix,plainText:prefix});
      break;
    }
    rows.push(line);remaining-=text.length+1;
  }
  const blocks=new Map();
  let block;
  const lines=[];
  for(const l of rows){
    const text=sourceLine(l).trim();
    if(raw.sourceType==='docx'&&(/^(?:…+\/\s*\d+\s*){2,}/.test(text)||/^Listen and.*\t.*Read and/i.test(text)))continue;
    if(/^(?:section|part|phần)\s+(?:\d+|[ivx]+|[a-z])(?:\s*[.:–-].*)?$/i.test(text)){
      lines.push({...l,studioSection:true});block=null;continue;
    }
    const h=text.match(header);
    if(h){
      block=[];blocks.set('Task '+h[1],block);
      const label='Task '+text;
      lines.push({...l,text:label,plainText:label});
    }else{
      block?.push(l);
      const numbered=text.replace(/^(\d+)\t/,'$1. ');
      lines.push(numbered!==text?{...l,text:numbered,plainText:numbered}:l);
    }
  }
  const doc=analyzeExtractedDocument({...raw,lines},{defaultPoints});
  if(doc.sections.length===1&&blocks.size&&doc.sections[0].title==='LISTENING'&&
    doc.sections[0].tasks.some(t=>/^read|^write/i.test(t.instruction))&&!rows.some(l=>/^listening$/i.test(sourceLine(l)))){
    doc.sections[0].title='Đề thi';doc.sections[0].skill='general';
  }
  for(const section of doc.sections)for(const task of section.tasks){
    const body=blocks.get(task.title);
    if(body&&teacher&&raw.sourceType==='docx')adaptRows(task,body,defaultPoints);
    for(const q of task.questions){
      q.sourceRef=q.questionRef;
      q.options=q.options?.map(o=>({...o,sourceLabel:o.label}))||[];
      const hint=task.instruction+' '+q.prompt;
      if(/choose (?:two|all|multiple)|select all|chọn (?:nhiều|hai|tất cả)/i.test(hint)&&q.options?.length>1)q.multiple=true;
      if(q.type==='needs_review'||q.type==='unscramble_letters'){
        let type;
        if(/(?:reorder|rearrange|arrange|unscramble|order|put).*?\bwords?\b|\bmake\s+(?:a\s+)?sentences?\b|sắp xếp (?:các )?từ/i.test(task.instruction))type='sentence_builder';
        else if(/[_＿]{2,}/u.test(q.prompt)&&
          (/fill in|điền/i.test(task.instruction)||(q.type==='needs_review'&&!q.options.length)))type='fill_in_blanks';
        else if(/short answers?|trả lời ngắn/i.test(task.instruction))type='short_answer';
        if(type)Object.assign(q,{type,needsReview:false,reviewReason:''});
      }
      if(['sentence_builder','unscramble_letters'].includes(q.type)){
        q.prompt=q.prompt.replace(/\n\s*_{4,}\s*$/,'');
      }
    }
  }
  for (const section of doc.sections)
    section.tasks=section.tasks.map(task=>expandReadingBlanks(task,defaultPoints));
  return mergeMaterial({...doc,sourceText,teacherOriginal:teacher},teacher);
}

function adaptRows(t,rows,points){
  const text=rows.map(sourceLine).join('\n'),title=t.instruction;
  const images=rows.flatMap(l=>l.mediaIds||[]);
  const qs=t.questions;
  const labels=[...text.matchAll(/(?:^|\s)([a-z])\.(?=\s|$)/gi)].map(m=>m[1].toUpperCase());
  const listenNumber=/listen and number/i.test(title)&&images.length>1&&images.length===labels.length&&new Set(labels).size===labels.length;
  if(!qs.length&&!listenNumber)return;
  const make=(i,type,prompt)=>({...qs[0],id:t.id+'-item-'+i,type,questionRef:String(i+1),prompt,needsReview:false,
    reviewReason:'',pair:null,options:[],answer:'',points,mediaIds:[]});
  t.isListening=/^listen/i.test(title);
  t.mediaIds=images;
  for(const q of qs)q.mediaIds=(q.mediaIds||[]).filter(id=>images.includes(id));
  if(listenNumber){
    t.questions=images.map((id,i)=>({...make(i,'matching_pair',String(i+1)),mediaIds:[id],
      pair:{leftMediaId:id,leftText:String(i+1),rightLabel:labels[i]}}));
  }else if(/draw lines|and match/i.test(title)&&rows.length===qs.length&&rows.every(l=>l.mediaIds?.length===2)){
    qs.forEach((q,i)=>{
      const [leftMediaId,rightMediaId]=rows[i].mediaIds;
      Object.assign(q,{type:'matching_pair',needsReview:false,mediaIds:[leftMediaId,rightMediaId],pair:{leftMediaId,rightMediaId,leftText:String(i+1)}});
    });
  }else if(/true.*false/i.test(title)){
    t.taskType='true_false';t.passage=rows.slice(0,rows.findIndex(l=>/^\d+\./.test(l.text))).map(sourceLine).join('\n');
    for(const q of qs)Object.assign(q,{type:'true_false',needsReview:false});
  }else if(/and tick/i.test(title)&&rows.filter(l=>l.mediaIds?.length).length===qs.length){
    const illustrated=rows.filter(l=>l.mediaIds?.length);
    qs.forEach((q,i)=>{
      const row=illustrated[i],labels=[...row.text.matchAll(/\b([a-z])\./ig)];
      if(labels.length<2||labels.length>row.mediaIds.length)return;
      q.type='image_choice';q.needsReview=labels.length!==row.mediaIds.length;
      if(q.needsReview)q.reviewReason='Số ảnh không khớp số phương án. Kiểm tra lại thứ tự ảnh.';
      q.mediaIds=[];q.prompt=q.prompt.replace(/a\.❑.*$/i,'').trim()||'Câu '+(i+1);
      q.options=labels.map((m,j)=>({id:q.id+'-'+j,label:m[1].toUpperCase(),text:'',mediaId:row.mediaIds[j]}));
    });
  }else if(/listen and circle/i.test(title)){
    for(const q of qs){
      const m=q.prompt.match(/^a\.\s*(.+)$/i);
      if(m&&q.options.length&&!q.options[0].text){q.options[0].text=m[1];q.prompt='Câu '+q.questionRef;}
    }
  }else if(/fill in|look and write/i.test(title)&&text.includes('(1)')){
    const blanks=[...text.matchAll(/\((\d+)\)\s*_{2,}/g)];
    if(blanks.length>1&&blanks.every((m,i)=>Number(m[1])===i+1)){
      t.passage=text;
      t.questions=blanks.map((m,i)=>({...make(i,'fill_in_blanks','('+m[1]+')'),mediaIds:images[i]?[images[i]]:[]}));
    }
  }else if(/let.s talk|speaking/i.test(title)){
    t.taskType='speaking';
    t.questions=[make(0,'speaking',text)];
  }
  if(/write suitable/i.test(title))t.taskType='look_and_write';
  if(/write suitable answers/i.test(title)&&rows[0]?.text.includes('\t'))t.passage=rows[0].text;
  const score=title.match(/\((\d+(?:[.,]\d+)?)\s*points?\)/i);
  if(score){
    const n=Math.round(Number(score[1].replace(',','.'))*100),items=t.questions.filter(q=>!q.isExample);
    if(n>=items.length)items.forEach((q,i)=>q.points=(Math.floor(n/items.length)+(i<n%items.length?1:0))/100);
  }
}
