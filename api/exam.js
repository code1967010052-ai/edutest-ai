import {readFile} from 'node:fs/promises';
import {firebaseServices} from './_lib/firebaseTeacher.js';

const collection='artifacts/edutest-ai-ca2d3/public/data/assignments';
const escapeHtml=text=>text.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export async function preview(html,code,getDb=()=>firebaseServices().db){
  if(typeof code!=='string'||!/^[-\w]{1,128}$/.test(code))return html;
  const db=getDb();
  const assignments=db.collection(collection);
  const fields=['examTitle','mode'];
  const match=await assignments.where('shareCode','==',code).select(...fields).limit(1).get();
  const row=match.docs[0]||(await db.getAll(assignments.doc(code),{fieldMask:fields}))[0];
  let data=row?.data();
  const inactive=!data;
  if(inactive&&/^[A-Za-z0-9]{20}$/.test(code)){
    const ref=db.collection('artifacts/edutest-ai-ca2d3/public/data/exams').doc(code);
    const [source]=await db.getAll(ref,{fieldMask:['title','status']});
    const exam=source.data();
    if(exam?.status==='published')data={examTitle:exam.title};
  }
  const title=typeof data?.examTitle==='string'&&data.examTitle.replace(/\s+/g,' ').trim();
  if(!title)return html;
  const label=escapeHtml(title)+' | EduTest AI';
  const description=inactive?'Liên kết này không còn đợt giao bài. Hãy liên hệ giáo viên để nhận liên kết mới.':data.mode==='practice'?'Bài luyện tập · Mở liên kết để luyện tập trên EduTest AI.':'Bài kiểm tra · Mở liên kết để làm bài trên EduTest AI.';
  return html.replace(/<title>.*?<\/title>/,()=>'<title>'+label+'</title>')
    .replace(/(<meta (?:property|name)="(og:title|og:url|og:description|description)" content=")[^"]*/g,
      (_,prefix,key)=>prefix+(key==='og:title'?label:key==='og:url'?'https://edutest-ai-one.vercel.app/?exam='+code:description));
}

export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  const code=req.query.exam;
  let html;
  try{html=await readFile('dist/index.html','utf8')}
  catch{
    res.setHeader('Location','/index.html?exam='+encodeURIComponent(code||''));
    return res.status(302).end();
  }
  res.setHeader('Content-Type','text/html; charset=utf-8');
  let timer;
  try{
    html=await Promise.race([preview(html,code),new Promise(resolve=>{timer=setTimeout(()=>resolve(html),3500)})]);
  }catch{ /* Keep the normal application available during metadata outages. */ }
  finally{clearTimeout(timer)}
  res.end(html);
}
