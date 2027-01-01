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
export function scoringPairs(question) {
  return question.type === 'matching' && Array.isArray(question.pairs) ? question.pairs.filter(pair=>!pair.isExample) : null;
}

export function allocate(doc,value){
  const questions = doc.sections.flatMap(section => section.tasks.flatMap(task => task.questions));
  const count = questions.reduce((sum, question) => {
    if (question.isExample) return sum;
    return sum + (scoringPairs(question)?.length ?? 1);
  }, 0);
  const scores = splitScore(value, count);
  let index = 0;
  function assign(question) {
    if (question.isExample) return { ...question, points: 0 };
    const pairs = scoringPairs(question);
    if (!pairs) return { ...question, points: scores[index++] };
    const scoredPairs = question.pairs.map(pair => pair.isExample ? pair : { ...pair, points: scores[index++] });
    const points = scoredPairs.reduce((sum, pair) => sum + (pair.isExample?0:Math.round(pair.points * 100)), 0) / 100;
    return { ...question, points, pairs: scoredPairs };
  }
  return {
    ...doc,
    targetScore: cents(value) / 100,
    sections: doc.sections.map(section => ({
      ...section,
      tasks: section.tasks.map(task => ({ ...task, questions: task.questions.map(assign) })),
    })),
  };
}

export function trueFalsePoints(q,hits){
  const count=q.statements?.length||0;
  const ratio=q.tfProgressive&&count===4?[0,.1,.25,.5,1][hits]:count?hits/count:0;
  return Math.round(Number(q.points)*ratio*100)/100;
}

export function scoreGroups(doc,mode){
  const groups=new Map();
  doc.sections.forEach((s,i)=>s.tasks.forEach((t,j)=>{
    const declared=s.declaredPoints??(s.tasks.every(x=>x.declaredPoints!=null)?s.tasks.reduce((n,x)=>n+Number(x.declaredPoints),0):null);
    for(const q of t.questions){
      if(q.isExample)continue;
      const type=['writing_paragraph','speaking','essay'].includes(q.type)?'Tự luận':
        ['true_false','listen_tick_cross'].includes(q.type)?'Đúng / Sai':
        q.type==='short_answer'?'Trả lời ngắn':'Trắc nghiệm và dạng khác';
      const task=mode==='original'&&t.declaredPoints!=null;
      const key=mode==='equal'?'Tất cả':mode==='type'?type:mode==='category'?(type==='Tự luận'?type:'Trắc nghiệm'):task?i+'-'+j:String(i);
      if(!groups.has(key))groups.set(key,{key,label:mode==='category'||mode==='type'||mode==='equal'?key:
        (s.title||'Phần '+(i+1))+(task?' · '+(t.title||'Bài '+(j+1)):''),original:task?t.declaredPoints:declared,units:[],sum:0,locked:0});
      const g=groups.get(key);
      for(const unit of scoringPairs(q)??[q]){
        const amount=cents(unit.points)??0;
        g.sum+=amount;
        if(q.scoreLocked)g.locked+=amount;
        else g.units.push(unit);
      }
    }
  }));
  return [...groups.values()];
}

export function distributeGroups(doc,groups,values,target,progressive){
  const weights=new Map();
  let total=0;
  for(const g of groups){
    const amount=cents(values[g.key]);
    if(amount===null)throw Error('Nhập điểm hợp lệ cho '+g.label);
    total+=amount;
    const available=amount-g.locked;
    if(!g.units.length&&available!==0||available<g.units.length)throw Error('Kiểm tra điểm đã khóa và số điểm còn lại ở '+g.label);
    if(g.units.length){
      const scores=splitScore(available/100,g.units.length);
      g.units.forEach((u,i)=>weights.set(u,scores[i]));
    }
  }
  if(!total||total!==cents(target))throw Error('Tổng phân bổ '+total/100+' điểm. Cần khớp tổng mong muốn.');
  function apply(q){
    if(q.isExample)return {...q,points:0};
    if(q.scoreLocked)return q;
    if(scoringPairs(q)){
      const pairs=q.pairs.map(p=>({...p,points:p.isExample?0:weights.get(p)}));
      return {...q,pairs,points:pairs.reduce((n,p)=>n+cents(p.points),0)/100};
    }
    return {...q,points:weights.get(q),...(q.type==='true_false'&&q.statements?.filter(s=>!s.isExample).length===4&&progressive!=='keep'?{tfProgressive:progressive==='yes'}:{})};
  }
  return {...doc,targetScore:total/100,sections:doc.sections.map(s=>({...s,tasks:s.tasks.map(t=>({...t,questions:t.questions.map(apply)}))}))};
}
