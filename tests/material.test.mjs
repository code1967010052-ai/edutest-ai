import test from 'node:test';
import assert from 'node:assert/strict';
import {importStudio} from '../src/modules/exam-studio/importer/studioImport.js';
import {mergeMaterial,readMaterial,splitMaterial} from '../src/modules/exam-studio/importer/teacherMaterial.js';
import {allocate,cents,splitScore} from '../src/modules/exam-studio/importer/scores.js';
import {projectStudio,packStudio,unpackStudio,validateStudio} from '../src/modules/exam-studio/importer/studioModel.js';
import {relocate} from '../src/modules/exam-studio/importer/structure.js';

function parse(text){
  const lines=text.split('\n').map((text,i)=>({text,plainText:text,columns:[],pageNumber:1,x:.05,y:i*.01,bbox:{x:.05,y:i*.01,w:.9,h:.01},mediaIds:[]}));
  return {...importStudio({sourceType:'txt',lines,pages:[],mediaList:[],mediaMap:{}}),grade:'2',subject:'English',title:'Test',duration:20};
}
test('all supported headings, vertical and horizontal tables',()=>{
  for(const h of ['ANSWER KEY','ANSWERS','KEY','AUDIO SCRIPT','TAPESCRIPT','LISTENING SCRIPT','TRANSCRIPT','ĐÁP ÁN','LỜI GIẢI','HƯỚNG DẪN CHẤM','MA TRẬN ĐÁP ÁN']){
    assert.equal(splitMaterial('Prompt\n'+h+'\n1. A').body,'Prompt');
  }
  assert.deepEqual(readMaterial('ANSWER KEY\n1\t2\t3\nA\tB\tC').map(r=>r.text),['A','B','C']);
  assert.deepEqual(readMaterial('KEY\n1\tA\tBecause').map(r=>r.kind),['answer','explanation']);
});
test('repeated numbers use section and task, preserve script scope, solution, manual edits and choice identities',async()=>{
  const d=parse('Section 1\nTask 1. Choose all answers\n1. Question?\nA. X\nB. Y\nC. Z\nSection 2\nTask 1. Fill in blanks\n1. My ____\nANSWER KEY\nSection 1\nTask 1\nAudio script:\n1. First line\nSecond line\nKey: 1. A,C\nSection 2\nTask 1\nAudio Script:\nShared text\nKey: 1. book\nLỜI GIẢI\n1. Because');
  const [t,u]=d.sections.map(s=>s.tasks[0]);
  const [q]=t.questions;
  assert.equal(q.answer,'0,2');
  assert.equal(q.audioScript,'First line\nSecond line');
  assert.equal(u.audioScript,'Shared text');
  assert(!u.questions[0].audioScript);
  assert.equal(u.questions[0].answer,'book');
  assert.equal(u.questions[0].workedSolution,'Because');
  const pos=i=>({kind:'options',parent:q.id,id:q.options[i].id});
  const moved=relocate(d,pos(2),pos(0),false,()=>true);
  assert.equal(moved.sections[0].tasks[0].questions[0].answer,'0,1');
  const exam=await projectStudio(moved);
  validateStudio(exam);
  const restored=unpackStudio(packStudio(moved,exam));
  restored.sections[1].tasks[0].questions[0].answer='manual';
  assert.equal(mergeMaterial(restored,d.teacherRaw).sections[1].tasks[0].questions[0].answer,'manual');
  assert.equal(mergeMaterial(restored,d.teacherRaw,true).sections[1].tasks[0].questions[0].answer,'book');
});
test('compact bilingual keys keep alternatives, short answers and explanations apart',async()=>{
  const d=parse('Task 1. Fill in blanks\n1. My ____\n2. An ____\nTask 2. Fill in blanks\n1. A ____\nĐÁP ÁN VÀ BIỂU ĐIỂM\nTask 1: 1. English book;2. orange\nQuestion 2: 1. notebook / a notebook\nLỜI GIẢI\nTask 2: 1. Find the noun in the passage.\nGIẢI THÍCH\nTask 2: 1. Both forms are accepted.');
  const e=await projectStudio(d);
  assert.deepEqual(e.questions.map(q=>q.answer),['English book','orange','notebook|a notebook']);
  assert.equal(e.questions[2].workedSolution,'Find the noun in the passage.');
  assert.equal(e.questions[2].explanation,'Both forms are accepted.');
  assert.equal(d.materialWarnings.length,0);
});
test('an ungrouped text document uses the same import path and fills both kinds of answers',async()=>{
  const d=parse('Question 1. What colour is it?\nA. Blue\nB. Red\nQuestion 2. I have ____ books.\nANSWER KEY\n1. A;2. two');
  const e=await projectStudio(d);
  assert.deepEqual(e.questions.map(q=>[q.type,q.answer]),[['mcq','0'],['short','two']]);
  assert.equal(d.materialWarnings.length,0);
});
test('ambiguous and contradictory keys never count as successful',()=>{
  const d=parse('Task 1. Fill in blanks\n1. My ____\nTask 2. Fill in blanks\n1. A ____\nKEY\n1. book');
  assert.equal(d.materialWarnings.length,1);
  assert(d.sections[0].tasks.every(t=>!t.questions[0].answer));
  const other=mergeMaterial(d,'KEY\nTask 1\n1. dog\n1. cat',true);
  assert.equal(other.materialWarnings.length,1);
  assert(!other.sections[0].tasks[0].questions[0].answer);
});
test('builders keep the original bank and reject a spelling mismatch',async()=>{
  const d=parse('Task 1. Unscramble letters.\n1. z / u / i / q\nTask 2. Reorder the words.\n1. my / book. / is / This\nKEY\nTask 1\n1. quiz\nTask 2\n1. This is my book.');
  const e=await projectStudio(d);
  validateStudio(e);
  assert.deepEqual(e.questions.map(q=>q.builder.cards.map(t=>t.text).join(' ')),['z u i q','my book. is This']);
  const bad=parse('Task 1. Unscramble letters.\n1. z / u / i / q\nKEY\n1. quit');
  assert.equal(bad.materialWarnings.length,1);
});
test('integer cents, examples, groups, insufficient precision and saved target',async()=>{
  for(const [sum,n] of [[10,25],[10,30],[20,25],[10,3]]){
    const scores=splitScore(sum,n);
    assert.equal(scores.reduce((a,x)=>a+cents(x),0),sum*100);
  }
  assert.deepEqual(splitScore('10,00',3),[3.34,3.33,3.33]);
  assert.equal(cents('-1'),null);
  assert.throws(()=>splitScore(.02,3));
  const d=parse('Task 1. Fill in blanks\n1. My ____\n2. A ____');
  d.sections[0].tasks[0].questions.push({isExample:true,id:'ex',points:0,prompt:'Example'});
  const a=allocate(d,20);
  a.sections[0].tasks[0].questions[0].points=9.8;
  const e=await projectStudio(a);
  assert.equal(e.totalScore,19.8);
  assert.equal(e.targetScore,20);
  const restored=unpackStudio(packStudio(a,e));
  assert.equal(restored.targetScore,20);
  assert.deepEqual(restored.sections[0].tasks[0].questions.map(q=>q.points),[9.8,10,0]);
  assert.equal(d.sections[0].tasks[0].questions[0].points,.25);
});

test('all 20 questions receive points even if old question types left empty pairs arrays', () => {
  const questions = Array.from({ length: 20 }, (_, index) => ({
    id: 'q' + index,
    type: index % 2 === 0 ? 'short_answer' : 'image_choice',
    points: 0,
    ...(index >= 3 ? { pairs: [] } : {}),
  }));
  const doc = { sections: [{ tasks: [{ questions }] }] };
  const scored = allocate(doc, 10);
  assert.deepEqual(scored.sections[0].tasks[0].questions.map(question => question.points), Array(20).fill(0.5));
  assert.equal(questions[0].points, 0);
});

test('distribute by real matching pairs while other questions count once', () => {
  const questions = [
    { type: 'image_choice', pairs: [{ points: 0 }, { points: 0 }] },
    { type: 'matching', pairs: [{id: 'a'}, {id: 'b'}] },
    { type: 'short_answer', isExample: true, points: 1 },
  ];
  const scored = allocate({ sections: [{ tasks: [{ questions }] }] }, '10,00').sections[0].tasks[0].questions;
  assert.deepEqual(scored.map(question => question.points), [3.34, 6.66, 0]);
  assert.deepEqual(scored[1].pairs.map(pair => pair.points), [3.33, 3.33]);
});
