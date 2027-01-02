import {test} from 'node:test';
import assert from 'node:assert/strict';
import {examShares,checkLoan} from '../api/_lib/examShares.js';

const base='artifacts/edutest-ai-ca2d3/public/data/';
function fixture(){
  const data=new Map([
    [base+'teachers/t1',{fullName:'One',username:'one'}],
    [base+'teachers/t2',{fullName:'Two',username:'two',workspaceIds:['w']}],
    [base+'workspaces/w',{createdBy:'t2'}],
    [base+'exams/e',{ownerId:'t1',title:'Test',questions:[{answer:'A'}],status:'published',updatedAt:'v1',
      studioV2:{text:'data'},settings:{students:['s1']},hasWorkingCopy:true,isShared:true}]
  ]);
  let seq=0;
  const doc=path=>({path,id:path.split('/').pop(),get:async()=>({data:()=>data.get(path)})});
  const db={doc,collection:path=>({doc:(id='id'+ ++seq)=>doc(path+'/'+id),
    where:(key,op,v)=>({get:async()=>({docs:Array.from(data).filter(([p,d])=>p.startsWith(path+'/')&&d[key]===v)
      .map(([p,d])=>({id:doc(p).id,data:()=>d}))})})}),
    runTransaction:fn=>fn({get:r=>r.get(),create:(r,d)=>data.set(r.path,structuredClone(d)),
      update:(r,d)=>data.set(r.path,{...data.get(r.path),...d})})};
  const send=(uid,body)=>examShares({db,uid},body);
  const share={action:'share-send',examId:'e',recipient:'t2',kind:'use',expires:Date.now()+10000};
  return {data,db,send,share};
}

test('permanent teacher copy has independent content and no access settings or student records',async()=>{
  const {data,send,share}=fixture();
  const g=await send('t1',{...share,kind:'copy'});
  const copy=data.get(base+'exams/'+g.copyId);
  assert.equal(copy.ownerId,'t2');
  assert.equal(copy.settings,undefined);
  assert.equal(copy.isShared,false);
  assert.equal(copy.hasWorkingCopy,undefined);
  assert.deepEqual(copy.studioV2,{text:'data'});
  copy.questions[0].answer='B';
  assert.equal(data.get(base+'exams/e').questions[0].answer,'A');
  await assert.rejects(send('t1',{action:'share-revoke',id:g.id}),{status:403});
  assert.equal((await send('t2',{action:'share-list'})).rows.length,1);
  assert.equal((await send('t3',{action:'share-list'})).rows.length,0);
});

test('use grant authorizes only recipient, freezes an assignment, and revokes new starts',async()=>{
  const {db,send,share,data}=fixture();
  await assert.rejects(send('t3',share),{status:403});
  await assert.rejects(send('t1',{...share,expires:1}),{status:400});
  const g=await send('t1',share);
  const publish={action:'share-publish',id:g.id,assignment:{examId:'e',workspaceId:'w'},version:'v1'};
  await assert.rejects(send('t3',publish),{status:403});
  await assert.rejects(send('t2',{...publish,version:'old'}),{status:409});
  const {id}=await send('t2',publish);
  assert.equal((await checkLoan({db},id)).ok,true);
  const exam=data.get(base+'exams/'+id);
  assert.equal(exam.loanId,g.id);
  assert.equal(exam.ownerId,undefined);
  data.get(base+'exams/e').questions[0].answer='B';
  assert.equal(exam.questions[0].answer,'A');
  const extend={action:'share-extend',id:g.id,expires:g.expires+10000};
  await assert.rejects(send('t2',extend),{status:403});
  assert.equal((await send('t1',extend)).expires,extend.expires);
  const revoke={action:'share-revoke',id:g.id};
  await assert.rejects(send('t2',revoke),{status:403});
  await send('t1',revoke);
  await assert.rejects(send('t1',{...extend,expires:g.expires+20000}),{status:403});
  await assert.rejects(checkLoan({db},id),{status:403});
  await assert.rejects(send('t2',publish),{status:403});
  assert.ok(data.has(base+'assignments/'+id));
});

test('server enforces expiry even when an old link is used',async t=>{
  const {db,send,share}=fixture();
  const g=await send('t1',share);
  const publish={action:'share-publish',id:g.id,assignment:{examId:'e',workspaceId:'w'},version:'v1'};
  const {id}=await send('t2',publish);
  t.mock.method(Date,'now',()=>share.expires);
  await assert.rejects(checkLoan({db},id),{status:403});
  await assert.rejects(send('t2',publish),{status:403});
});
