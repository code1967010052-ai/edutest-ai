import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {examPassword} from '../api/_lib/examPassword.js';
import {assignmentFor,settings,summary,prepareAttempt,eligible} from '../src/modules/exam-studio/publishing.js';

const questions=Array.from({length:6},(_,i)=>({id:String(i),type:'mcq',groupId:i<4?'a':'b',options:['A','B','C'],multiple:true,answer:'0,2',optionImages:['a','b','c']}));
const exam={id:'demo',questions,workspaceId:'ws',title:'Test',subject:'Anh',grade:'Lớp 2',duration:30};
const students=['a','b','c'].map(id=>({id,workspaceId:'ws',classId:id}));
const classes=students.map(s=>({id:s.id,name:s.id}));

test('multiple classes, individual students and independent release flags',()=>{
  for(const audience of ['class','students','everyone']){
    for(const score of [true,false])for(const review of [true,false]){
      const a=assignmentFor({...exam,settings:{...settings(exam),audience,classes:['a','c'],students:['a','c'],score,review}},classes,students);
      assert.deepEqual(students.map(s=>eligible(a,s)),[true,audience==='everyone',true]);
      assert(!eligible(a,{...students[0],banned:true}));
      assert.equal(a.showScoreMode==='after_submit',score);
      assert.equal(a.showAnswerMode==='after_submit',review);
      assert.equal(a.maxAttempts,1);
    }
  }
  assert.throws(()=>assignmentFor({...exam,settings:{...settings(exam),audience:'students'}},classes,students));
});

test('stable independent permutations keep answer images, groups and audio limits',()=>{
  const a={shuffleQuestions:true,shuffleOptions:true,plays:2};
  const shuffled=prepareAttempt(questions,a,321);
  assert.deepEqual(shuffled,prepareAttempt(questions,a,321));
  assert.notDeepEqual(shuffled.map(q=>q.id),questions.map(q=>q.id));
  assert.deepEqual(shuffled.map(q=>q.groupId),questions.map(q=>q.groupId));
  for(const q of shuffled){
    assert.deepEqual(q.options.map(x=>x.toLowerCase()),q.optionImages);
    assert.deepEqual(q.answer.split(',').map(i=>q.options[i]).sort(),['A','C']);
  }
  const shared=questions.map(q=>({...q,studioAudio:[{scope:'Task',id:q.id,url:'x.mp3'}]}));
  const result=prepareAttempt(shared,a,321);
  assert.deepEqual(result.map(q=>q.id),shared.map(q=>q.id));
  assert.equal(result[0].studioAudio[0].countKey,result[1].studioAudio[0].countKey);
  assert.equal(summary({questions:result}).files,1);
  assert.equal(result[0].studioAudio[0].maxPlays,2);
});

test('password checked server-side, bound to exam, with no plaintext in reference',async t=>{
  const old=process.env.GOOGLE_CLIENT_SECRET;
  t.after(()=>{if(old===undefined)delete process.env.GOOGLE_CLIENT_SECRET;else process.env.GOOGLE_CLIENT_SECRET=old});
  process.env.GOOGLE_CLIENT_SECRET=randomBytes(32).toString('hex');
  const data={examId:'demo',password:'example test password'};
  const client={browser:'browser',db:{doc:x=>x,runTransaction:fn=>fn({get:async()=>({data:()=>null}),set(){}})}};
  const ref=await examPassword(data);
  assert(!JSON.stringify(ref).includes(data.password));
  assert((await examPassword({...data,...ref},client)).ok);
  await assert.rejects(examPassword({...data,...ref,password:'wrong'},client));
  await assert.rejects(examPassword({...data,...ref,examId:'other'},client));
});
