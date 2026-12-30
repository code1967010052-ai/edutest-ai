export const isReadingBlank = question =>
  !question.isExample && ['short_answer', 'fill_in_blanks', 'look_and_write'].includes(question.type);

const blankPattern = /\(\s*(\d+)\s*\)\s*(?:[_＿]{2,}|[.·]{3,}|…+)/g;

export function readingParts(passage = '') {
  return passage.split(blankPattern)
    .map((part, index) => index % 2 ? {slot:Number(part)} : {text:part});
}

export function readingMode(task) {
  if (task.readingMode !== undefined) return task.readingMode;
  if (!task.passage?.trim()) return '';
  const reading = task.taskType === 'reading_passage' || /\bread\b|đọc/i.test(task.instruction || '');
  if (!reading || task.isListening) return '';
  return readingParts(task.passage).some(part=>part.slot) && task.questions.some(isReadingBlank)
    ? 'blanks' : 'questions';
}

export function bindReadingSlots(task) {
  if (readingMode(task) !== 'blanks') return task;
  const questions=task.questions.filter(isReadingBlank);
  const slots=[...new Set(readingParts(task.passage).map(part=>part.slot).filter(Boolean))];
  const used=new Set(questions.map(question=>question.readingSlot).filter(Boolean));
  let next=Math.max(0,...slots,...used)+1;
  return {...task,questions:task.questions.map(question=>{
    if (!isReadingBlank(question) || question.readingSlot) return question;
    const slot=slots.find(number=>!used.has(number)) || next++;
    used.add(slot);
    return {...question,readingSlot:slot};
  })};
}

export function expandReadingBlanks(task, defaultPoints = .25) {
  if (readingMode(task) !== 'blanks' || task.questions.some(q=>!q.isExample && !isReadingBlank(q))) return task;
  const bound=bindReadingSlots(task);
  const existing=bound.questions.filter(isReadingBlank);
  const slots=[...new Set(readingParts(task.passage).map(part=>part.slot).filter(Boolean))];
  const missing=slots.filter(slot=>!existing.some(question=>question.readingSlot===slot));
  if (!missing.length) return bound;
  const lone=existing.length===1 && Number(existing[0].points)>0;
  const count=missing.length+1;
  const total=Math.round(Number(existing[0]?.points)*100);
  const share=index=>lone && total>=count ? (Math.floor(total/count)+(index<total%count?1:0))/100 : defaultPoints;
  return {...bound,questions:[
    ...bound.questions.map(question=>lone && question===existing[0] && total>=count ? {...question,points:share(0)} : question),
    ...missing.map((readingSlot,index)=>({
      id:crypto.randomUUID(), type:'fill_in_blanks', readingSlot, prompt:'', points:share(index+1),
      answer:'', options:[], mediaIds:[], pageNumber:task.pageNumber,
    })),
  ]};
}

export function removeReadingBlank(passage, slot) {
  return (passage || '').replace(blankPattern,
    (match, number)=>Number(number)===slot ? '' : match);
}
