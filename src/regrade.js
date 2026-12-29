import {canonical,indices} from './modules/exam-studio/importer/choices.js';

function content(question) {
  const {answer,acceptedAnswers,correctionText,statements,matchKey,...body}=question;
  return {...body,statements:statements?.map(({answer,...item})=>item),
    matchKey:matchKey?.map(({rightId,...item})=>item)};
}

function stable(value) {
  return JSON.stringify(value,(_,item)=>item && typeof item==='object' && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]])) : item);
}

export function changes(before,after) {
  if(stable(before.map(content))!==stable(after.map(content)))return null;
  return after.flatMap((q,i)=>stable(q)===stable(before[i])?[]:[i+1]);
}

export function refreshKeys(prepared,original) {
  const byId=new Map(original.map(q=>[q.id,q]));
  return prepared.map(q=>{
    const fresh=byId.get(q.id);
    if(!fresh || fresh.type!==q.type)return q;
    const answer=q.optionOrder && q.type==='mcq'
      ? canonical(indices(fresh.answer).map(index=>q.optionOrder.indexOf(index))) : fresh.answer;
    return {...q,answer,acceptedAnswers:fresh.acceptedAnswers,statements:fresh.statements,matchKey:fresh.matchKey,correctionText:fresh.correctionText};
  });
}

const round=value=>Number(value.toFixed(2));

export function gradeUpdate(questions,submission,evaluate,revision){
  const paper=submission.source==='paper';
  const auto=paper?questions.filter(q=>!q.isExample&&['mcq','true_false'].includes(q.type)):questions;
  const result=evaluate(auto,submission.answers||{});
  const update={autoScore:result.autoScore,correctCount:result.correctCount,wrongCount:result.wrongCount,
    answerRevision:revision,finalScore:submission.status==='pending_grading'||(result.hasEssay&&submission.finalScore==null)
      ? null:round(result.autoScore+Number(submission.essayScore||0))};
  if(paper){
    const scores={...submission.paperQuestionScores};
    for(const detail of result.details){
      scores[detail.questionId]={earned:detail.earned,max:detail.maxPoints,correct:detail.isCorrect};
    }
    update.paperQuestionScores=scores;
    update.correctCount=Object.values(scores).filter(score=>score.correct).length;
    update.wrongCount=Object.keys(scores).length-update.correctCount;
  }
  return update;
}
