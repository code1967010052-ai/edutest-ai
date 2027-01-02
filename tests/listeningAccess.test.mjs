import {test, mock} from 'node:test';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const pass = 'test-password';
const passwordHash = createHash('sha256').update(pass).digest('hex');
const base = 'artifacts/edutest-ai-ca2d3/public/data/';
const teacher = base + 'teachers/t1';
const records = new Map([
  [teacher,{username:'teacher',passwordHash,staffRole:'admin',unlimited:true}],
  [base+'system_config/admin_credentials',{username:'root',passwordHash}],
  [base+'students/s1',{username:'student',passwordHash}],
]);
const db={
  doc(path) {
    return {
      get:async()=>({exists:records.has(path),data:()=>records.get(path),createTime:{toMillis:()=>1234}}),
      update:async data=>records.set(path,{...records.get(path),...data}),set:async data=>records.set(path,data),delete:async()=>records.delete(path),
    };
  },
  collection(path){
    return {
      doc:()=>({id:'newTeacher',...db.doc(path+'/newTeacher')}),
      select:()=>({get:async()=>({docs:[]})}),
      where:()=>({get:async()=>({docs:[...records].filter(([k])=>k.startsWith(path+'/')).map(([k,v])=>({id:k.split('/').pop(),data:()=>v}))}),limit:()=>({get:async()=>({empty:true})})}),
    };
  },
  runTransaction:async run=>run({update:(ref,data)=>ref.update(data),delete:ref=>ref.delete(),get:ref=>ref.get(),set:(ref,data)=>ref.set(data),create:(ref,data)=>ref.set(data)}),
};
process.env.GOOGLE_CLIENT_SECRET='fixture-only';
mock.module('../api/_lib/firebaseTeacher.js',{exports:{firebaseServices:()=>({
  db,auth:{verifyIdToken:async token=>({uid:token[0],firebase:{sign_in_provider:'anonymous'}})},
})}});
const {login, logout, verifiedTeacher, setGrant, staffAudioLimits, createStaff, examUsage, setExamLimit}=await import('../api/_lib/teacherSession.js');
const request=(id,uid)=>({headers:{authorization:'Bearer '+uid.repeat(120),'x-edutest-account':id}});
const response={setHeader(key,value){this[key]=value;}};
async function enter(id,name,uid) {
  const req=request(id,uid);
  const account=await login(req,response,{id,username:name,password:pass,role:'admin',unlimited:true});
  const cookie=response['Set-Cookie'];
  assert.match(cookie,/HttpOnly; Secure; SameSite=Strict/);
  req.headers.cookie=cookie.split(';')[0];
  return {req,account};
}

test('anonymous Firebase identity alone, student and wrong password cannot upload',async()=>{
  const req=request('t1','a');
  await assert.rejects(verifiedTeacher(req),{status:401});
  await assert.rejects(enter('s1','student','s'),{status:401});
  await assert.rejects(login(req,response,{id:'t1',username:'teacher',password:passwordHash}),{status:401});
});

test('server grants, account binding, expiry, disable, password change and logout',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const {req,account}=await enter('t1','teacher','b');
  assert.equal(account.unlimited,false);
  const user=await verifiedTeacher(req);
  assert.equal(user.center,true);
  assert.equal(user.manager,false);
  await assert.rejects(setGrant(user,'t1',true),{status:403});
  const root=await enter('admin-root','root','r');
  const admin=await verifiedTeacher(root.req);
  const create={username:'new',password:pass,staffRole:'teacher',workspaceIds:[],fullName:'New',dob:'',unlimited:true};
  await assert.rejects(createStaff(user,create),{status:403});
  const {id}=await createStaff(admin,create);
  const created=await enter(id,'new','n');
  assert.equal((await verifiedTeacher(created.req)).unlimited,true);
  assert.equal(created.account.manager,false);
  await setGrant(admin,'t1',true);
  await assert.rejects(staffAudioLimits(user,['t1']),{status:403});
  assert.equal((await staffAudioLimits(admin,['t1'])).limits.t1,true);
  assert.equal((await verifiedTeacher(req)).unlimited,true);
  await setGrant(admin,'t1',false);
  assert.equal((await staffAudioLimits(admin,['t1'])).limits.t1,false);
  assert.equal((await verifiedTeacher(req)).unlimited,false);
  for(const change of [{'x-edutest-account':'s1'},{authorization:'Bearer '+'s'.repeat(120)},{cookie:req.headers.cookie+'tampered'}]){
    await assert.rejects(verifiedTeacher({headers:{...req.headers,...change}}),{status:401});
  }
  const original=records.get(teacher);
  records.set(teacher,{...original,disabled:true});
  await assert.rejects(verifiedTeacher(req),{status:403});
  records.set(teacher,{...original,passwordHash:'a'.repeat(64)});
  await assert.rejects(verifiedTeacher(req),{status:401});
  records.set(teacher,original);
  await logout(req,response);
  await assert.rejects(verifiedTeacher(req),{status:401});
  t.mock.timers.tick(12*3600000);
  await assert.rejects(verifiedTeacher(root.req),{status:401});
});


test('exam limits are separate from audio and reset at midnight in Vietnam',async t=>{
  const admin={db,manager:true,uid:'admin-root'};
  const user={db,manager:false,uid:'quotaTeacher'};
  const path=base+'teachers/'+user.uid;
  records.set(path,{passwordHash,username:'quota'});
  const clock=t.mock.method(Date,'now',()=>Date.parse('2027-01-01T16:59:59Z'));
  assert.equal((await examUsage(user)).limit,15);
  assert.equal((await examUsage(admin,true)).limit,0);
  await assert.rejects(setExamLimit(user,user.uid,0),{status:403});
  await assert.rejects(setExamLimit(admin,user.uid,-1),{status:400});
  await setExamLimit(admin,user.uid,2);
  assert.equal((await examUsage(user,true)).remaining,1);
  assert.equal((await examUsage(user,true)).remaining,0);
  await assert.rejects(examUsage(user,true),{status:429});
  clock.mock.mockImplementation(()=>Date.parse('2027-01-01T17:00:00Z'));
  assert.equal((await examUsage(user)).remaining,2);
  await setExamLimit(admin,user.uid,0);
  assert.equal((await examUsage(user,true)).remaining,null);
  const {id}=await createStaff(admin,{username:'created',password:pass,staffRole:'teacher',workspaceIds:[],fullName:'A',dob:'',unlimited:false});
  assert.equal((await examUsage({db,uid:id},true)).limit,0);
});

test('center managers can manage only teachers entirely within assigned active centers',async()=>{
  const {manageStaff}=await import('../api/_lib/staffRoles.js');
  const root={uid:'admin-root',db,manager:true};
  const unit=base+'workspaces/one';
  records.set(unit,{name:'One'});
  const manager={id:'t1',action:'staff-role',role:'admin',ids:['one']};
  const savedRole=await manageStaff(root,manager);
  assert.deepEqual(savedRole,{ok:true,id:'t1',staffRole:'admin',managedCenters:['one'],authRevision:records.get(teacher).authRevision});
  const read={action:'staff-role-read',id:'t1'};
  await assert.rejects(manageStaff({db,uid:'other',center:false},read),{status:403});
  for(const name of ['two','three'])records.set(base+'workspaces/'+name,{name});
  const expanded=await manageStaff(root,{...manager,ids:['one','two','three'],previousRevision:savedRole.authRevision});
  assert.deepEqual((await manageStaff(root,read)).managedCenters,['one','two','three']);
  await assert.rejects(manageStaff(root,{...manager,previousRevision:savedRole.authRevision}),{status:409});
  await manageStaff(root,{...manager,previousRevision:expanded.authRevision});
  const staleDb={...db,runTransaction:async run=>run({get:ref=>ref.get(),update:()=>{}})};
  await assert.rejects(manageStaff({...root,db:staleDb},manager),{status:409});
  const {req}=await enter('t1','teacher','m');
  const user=await verifiedTeacher(req);
  const create={staffRole:'teacher',username:'sample',fullName:'Sample',password:pass,workspaceIds:['one']};
  await assert.rejects(createStaff(user,{...create,staffRole:'admin'}),{status:403});
  await assert.rejects(createStaff(user,{...create,workspaceIds:['other']}),{status:403});
  const {id}=await createStaff(user,create);
  const key=base+'teachers/'+id;
  const t=records.get(key);
  const outside=base+'teachers/outside';
  records.set(outside,{...t,workspaceIds:['one','two']});
  const list=await manageStaff(user,{action:'staff-directory'});
  assert.deepEqual(list.teachers.map(t=>t.id),[id]);
  assert.ok(!JSON.stringify(list).includes(passwordHash));
  for(const action of ['staff-reset','staff-delete']){
    for(const target of ['outside','admin-root','t1'])
      await assert.rejects(manageStaff(user,{action,id:target}),{status:403});
  }
  await assert.rejects(manageStaff(user,{...manager,id}),{status:403});
  await assert.rejects(setExamLimit(user,id,1),{status:403});
  const backup='edutest_initial_credentials/'+id;
  assert.ok(!JSON.stringify(records.get(backup)).includes(passwordHash));
  records.set(key,{...t,passwordHash:'a'.repeat(64)});
  await manageStaff(user,{action:'staff-reset',id,password:'ignored'});
  assert.equal(records.get(key).passwordHash,passwordHash);
  records.delete(backup);
  await assert.rejects(manageStaff(user,{action:'staff-reset',id,password:'ignored'}),{status:409});
  await manageStaff(root,{action:'staff-reset',id,password:'replacement'});
  assert.notEqual(records.get(key).passwordHash,passwordHash);
  records.set(unit,{archived:true});
  await assert.rejects(manageStaff(user,{action:'staff-delete',id}),{status:403});
  records.set(unit,{name:'One'});
  await manageStaff(user,{action:'staff-delete',id});
  assert.ok(!records.has(key)&&!records.has(backup)&&records.has(outside));
  await manageStaff(root,{...manager,role:'teacher'});
  await assert.rejects(verifiedTeacher(req),{status:401});
  await assert.rejects(manageStaff(user,{action:'staff-directory'}),{status:403});
});
