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
