import test from 'node:test';
import assert from 'node:assert/strict';
import {changes,gradingChanges,refreshKeys,gradeUpdate} from '../src/regrade.js';

const q={id:'m',type:'mcq',options:['A','B','C'],answer:'0',points:4};
const fixed={...q,answer:'1'};
test('Only answer changes are eligible, including individual statements and pairs',()=>{
  assert.deepEqual(changes([q],[fixed]),[1]);
  assert.equal(changes([q],[{...fixed,points:3}]),null);
  assert.equal(changes([q],[{...q,options:['B','A','C']}]),null);
  assert.deepEqual(changes([{statements:[{id:1,answer:'T'}]}],[{statements:[{id:1,answer:'F'}]}]),[1]);
  assert.deepEqual(changes([{matchKey:[{leftId:'a',rightId:'b'}]}],[{matchKey:[{leftId:'a',rightId:'c'}]}]),[1]);
  assert.equal(refreshKeys([{...q,optionOrder:[1,2,0]}],[fixed])[0].answer,'0');
});
test('Regrading retains essay points, pending grades and manual paper scores',()=>{
  const evaluate=([question],answers)=>{
    const hit=question.answer===answers.m;
    return {autoScore:hit?4:0,correctCount:+hit,wrongCount:+!hit,details:[{questionId:'m',earned:hit?4:0,maxPoints:4,isCorrect:hit}]};
  };
  const sub={answers:{m:'1'},essayScore:3,finalScore:3,status:'graded'};
  const update=gradeUpdate([fixed],sub,evaluate,'new');
  assert.equal(update.finalScore,7);
  assert.equal(gradeUpdate([q],sub,evaluate,'restore').finalScore,3);
  assert.equal(gradeUpdate([fixed],{...sub,status:'pending_grading'},evaluate,'new').finalScore,null);
  const paper=gradeUpdate([fixed],{...sub,source:'paper',paperQuestionScores:{essay:{earned:3,max:3,correct:true}}},evaluate,'new');
  assert.equal(paper.correctCount,2);
  assert.equal(paper.paperQuestionScores.essay.earned,3);
  assert.equal(paper.finalScore,7);
});

test('in-place edits regrade keys and weights but reject incompatible answer positions',()=>{
  assert.deepEqual(gradingChanges([q],[fixed]),[1]);
  assert.deepEqual(gradingChanges([q],[{...q,points:2}]),[1]);
  assert.deepEqual(gradingChanges([q],[{...q,explanation:'new'}]),[]);
  assert.equal(gradingChanges([q],[]),null);
  assert.equal(gradingChanges([q],[{...q,options:['C','A','B']}]),null);
  const tf={id:'a',type:'true_false',statements:[{id:'s',answer:'T'}]};
  assert.deepEqual(gradingChanges([tf],[{...tf,tfProgressive:true}]),[1]);
});
