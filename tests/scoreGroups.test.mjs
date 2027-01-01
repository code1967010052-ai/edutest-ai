import test from 'node:test';
import assert from 'node:assert/strict';
import {scoreGroups,distributeGroups,trueFalsePoints} from '../src/modules/exam-studio/importer/scores.js';
test('section totals, restore source, progressive score',()=>{
 const doc={sections:[12,4,6].map((n,i)=>({declaredPoints:[3,2,2][i],tasks:[{questions:Array.from({length:n},()=>({points:.25,type:['single_choice','true_false','short_answer'][i],statements:Array.from({length:4},(_,id)=>({id}))}))}]}))};
 const next=distributeGroups(doc,scoreGroups(doc,'section'),[3,4,3],10,'yes');
 assert.deepEqual(next.sections.map(s=>s.tasks[0].questions[0].points),[.25,1,.5]);
 assert.deepEqual([0,1,2,3,4].map(n=>trueFalsePoints(next.sections[1].tasks[0].questions[0],n)),[0,.1,.25,.5,1]);
 const groups=scoreGroups(next,'original');
 assert.deepEqual(groups.map(g=>g.original),[3,2,2]);
 assert.throws(()=>distributeGroups(next,groups,[3,2,2],10,'keep'));
});
test('locked items and examples are excluded, remainder preserved',()=>{
 const doc={sections:[{tasks:[{questions:[{points:2,scoreLocked:true},{points:1,isExample:true},{points:1},{points:1},{points:1},{points:1,type:'writing_paragraph'}]}]}]};
 const next=distributeGroups(doc,scoreGroups(doc,'type'),{'Trắc nghiệm và dạng khác':7,'Tự luận':3},10,'keep');
 assert.deepEqual(next.sections[0].tasks[0].questions.map(q=>q.points),[2,0,1.67,1.67,1.66,3]);
});
