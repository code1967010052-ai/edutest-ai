import test from 'node:test';
import assert from 'node:assert/strict';
import {manageRoster,visitRoster} from '../api/_lib/classRoster.js';
import {examPassword} from '../api/_lib/examPassword.js';
import {assignmentFor,eligible,settings} from '../src/modules/exam-studio/publishing.js';
process.env.GOOGLE_CLIENT_SECRET='local-test-only';
const root='artifacts/edutest-ai-ca2d3/public/data/';
function fixture(){
  const workspaceId='ws',classId='c';
  const c={workspaceId,name:'4A',id:classId};
  const student={workspaceId,classId,fullName:'Nguyễn An',studentCode:'HS1',dob:'private',passwordHash:'private'};
  const students=[{...student,id:'a'},{...student,id:'b',studentCode:'HS2'},
    {...student,id:'blocked',banned:true},{...student,id:'removed',archived:true},
    {...student,id:'other',classId:'elsewhere'}];
  const exam={id:'test',title:'Toán',grade:'4',subject:'Toán',duration:35,questions:[{}],workspaceId};
  exam.settings={...settings(exam),audience:'roster',rosterMode:'pin',classes:[c.id]};
  const a=assignmentFor(exam,[c],students);
  const data=new Map([[root+'classes/c',c],[root+'assignments/test',a],...students.map(s=>[root+'students/'+s.id,s])]);
  const row=path=>({id:path.split('/').at(-1),data:()=>data.get(path)});
  const db={
    doc:path=>({path,get:async()=>row(path),set:async v=>data.set(path,v)}),
    collection:path=>{
      const get=async()=>({docs:[...data.keys()].filter(k=>k.startsWith(path+'/')).map(row)});
      return {get,where:()=>({get})};
    },
    runTransaction:fn=>fn({get:r=>r.get(),getAll:(...refs)=>Promise.all(refs.map(r=>r.get())),set:(r,v)=>data.set(r.path,v)})
  };
  const teacher=(options={})=>manageRoster({db,uid:'admin-root'},{action:'roster-cards',classId,...options});
  const visit=(action,options={},browser='browser')=>visitRoster({db,browser},{assignment:'test',action:'roster-'+action,...options});
  return {a,db,students,visit,teacher,exam,c};
}
test('duplicate names, same PIN on reprint, individual reset, scope and no private fields in list',async()=>{
  const {db,teacher,visit,students}=fixture();
  await assert.rejects(manageRoster({db,uid:'other'},{classId:'c'}));
  const {cards}=await teacher();
  assert.equal(cards.length,2);
  assert.deepEqual(cards,(await teacher()).cards);
  const {rows}=await visit('list');
  assert.equal(rows.length,2);
  assert.deepEqual(Object.keys(rows[0]).sort(),['name','number','token']);
  assert.equal(rows[0].name,rows[1].name);
  const token=rows[0].token;
  const value=cards[0].pin;
  await assert.rejects(visit('verify',{token,value},'different'));
  await assert.rejects(visit('verify',{token,value:'bad'}));
  const user=await visit('verify',{token,value});
  assert.equal(user.id,'a');
  await visit('start',{token:user.start,attempt:1});
  const {activity}=await teacher({action:'roster-status',assignment:'test'});
  assert.equal(activity[0].id,user.id);
  const updated=(await teacher({reset:'a'})).cards;
  assert.equal(updated[1].pin,cards[1].pin);
  assert.notEqual(updated[0].pin,value);
  await assert.rejects(visit('verify',{token,value}));
  students[0].classId='elsewhere';
  await assert.rejects(visit('verify',{token,value:updated[0].pin}));
});
test('class password before listing, eligibility, code, name confirmation and closed assignments',async()=>{
  const {visit,a,exam,c,students}=fixture();
  assert.throws(()=>assignmentFor({...exam,settings:{...exam.settings,classes:[]}},[c],students));
  assert.equal(eligible({...a,id:'test'},{guest:true,assignmentId:'test'}),false);
  assert(eligible({...a,id:'test'},{guest:true,assignmentId:'test',id:'a',classId:'c',workspaceId:'ws',roster:'pin'}));
  a.passwordRef=(await examPassword({examId:'test',password:'test-class'})).ref;
  a.rosterMode='code';
  await assert.rejects(visit('list',{password:'bad'}));
  const list=await visit('list',{password:'test-class'});
  const token=list.rows[1].token;
  await assert.rejects(visit('verify',{token,value:'HS1'}));
  assert.equal((await visit('verify',{token,value:'hs2'})).id,'b');
  a.rosterMode='name';
  await assert.rejects(visit('verify',{token}));
  const first=(await visit('list',{password:'test-class'})).rows[0];
  assert.equal((await visit('verify',{token:first.token})).id,'a');
  a.endTime='2000-01-01';
  await assert.rejects(visit('list',{password:'test-class'}));
});
test('rate limit is enforced before PIN comparison',async()=>{
  const {visit,teacher}=fixture();
  await teacher();
  const {token}=(await visit('list')).rows[0];
  for(let i=0;i<6;i++)await assert.rejects(visit('verify',{token,value:'bad'}),{status:403});
  await assert.rejects(visit('verify',{token,value:'bad'}),{status:429});
});

test('lab cards require both credentials, do not list students and respect reset and class password',async()=>{
  const {visit,a,teacher,students,exam,c}=fixture();
  exam.settings={...exam.settings,rosterMode:'card',lab:true};
  Object.assign(a,assignmentFor(exam,[c],students));
  assert.equal(a.lab,true);
  assert.throws(()=>assignmentFor({...exam,settings:{...exam.settings,mode:'practice'}},[c],students));
  assert.throws(()=>assignmentFor(exam,[c],[students[0],students[0]]));
  const {cards}=await teacher();
  const value=cards[0].pin;
  await assert.rejects(visit('list'));
  await assert.rejects(visit('verify',{value}));
  await assert.rejects(visit('verify',{value:'12345',code:'HS1'}));
  await assert.rejects(visit('verify',{value:value==='123456'?'123457':'123456',code:'HS1'}));
  const user=await visit('verify',{code:' hs1 ',value});
  assert.equal(user.id,'a');
  await visit('start',{token:user.start,attempt:1});
  await assert.rejects(visit('start',{token:user.start,attempt:1},'another'));
  a.passwordRef=(await examPassword({examId:'test',password:'test-class'})).ref;
  await assert.rejects(visit('verify',{code:'HS1',value}));
  const input={code:'HS1',value,password:'test-class'};
  assert.equal((await visit('verify',input)).id,'a');
  await teacher({reset:'a'});
  await assert.rejects(visit('verify',input));
});

test('center personnel privilege does not grant access to another teacher classroom',async()=>{
  const {scopeFields}=await import('../api/_lib/staffRoles.js');
  const {db,c}=fixture();
  const uid='manager';
  await db.doc(root+'teachers/'+uid).set({staffRole:'admin',workspaceIds:[],...scopeFields(uid,['ws'])});
  const cards=()=>manageRoster({db,uid},{action:'roster-cards',classId:'c'});
  c.createdBy='other';
  await assert.rejects(cards(),{status:403});
  c.createdBy=uid;
  assert.equal((await cards()).cards.length,2);
});
