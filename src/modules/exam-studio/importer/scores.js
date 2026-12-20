export function cents(value){
  const raw=String(value).trim().replace(',','.');
  if(!/^\d+(?:\.\d{1,2})?$/.test(raw))return null;
  const n=Math.round(Number(raw)*100);
  return Number.isSafeInteger(n)?n:null;
}
export function splitScore(value,count){
  const n=cents(value);
  if(!count||n===null||n<count)throw Error('Cần ít nhất 0,01 điểm cho mỗi thành phần và tổng điểm hợp lệ.');
  return Array.from({length:count},(_,i)=>(Math.floor(n/count)+(i<n%count?1:0))/100);
}
export function allocate(doc,value){
  const units=doc.sections.flatMap(s=>s.tasks.flatMap(t=>t.questions.flatMap(q=>q.isExample?[]:q.pairs||[q])));
  const scores=splitScore(value,units.length);
  let i=0;
  return {...doc,targetScore:cents(value)/100,sections:doc.sections.map(s=>({...s,tasks:s.tasks.map(t=>({...t,
    questions:t.questions.map(q=>q.isExample?{...q,points:0}:q.pairs?{...q,
      points:scores.slice(i,i+q.pairs.length).reduce((a,n)=>a+Math.round(n*100),0)/100,
      pairs:q.pairs.map(p=>({...p,points:scores[i++]}))}:{...q,points:scores[i++]})
  }))}))};
}
