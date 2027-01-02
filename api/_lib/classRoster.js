import {teachesAt} from './staffRoles.js';
import {checkLoan} from './examShares.js';
import {randomInt,createHash} from 'node:crypto';
import {problem,seal,unseal} from './drive.js';
import {examPassword} from './examPassword.js';

const root='artifacts/edutest-ai-ca2d3/public/data/';
const valid=id=>typeof id==='string'&&/^[\w-]{1,128}$/.test(id);
const deny=()=>problem(403,'Không thể truy cập lớp này. Hãy kiểm tra lại đường link.');
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const pinDoc=(db,id)=>db.doc('edutest_student_pins/'+id);
const available=(s,c)=>s&&s.classId===c.id&&s.workspaceId===c.workspaceId&&!s.archived&&!s.banned;
async function classInfo(db,id){
  if(!valid(id))throw deny();
  const c=(await db.doc(root+'classes/'+id).get()).data();
  if(!c||c.archived||!valid(c.workspaceId))throw deny();
  return {...c,id};
}
async function members(db,c){
  const rows=await db.collection(root+'students').where('classId','==',c.id).get();
  return rows.docs.map(d=>({...d.data(),id:d.id})).filter(s=>available(s,c)&&valid(s.id))
    .sort((a,b)=>a.fullName.split(' ').at(-1).localeCompare(b.fullName.split(' ').at(-1),'vi')||
      a.fullName.localeCompare(b.fullName,'vi')||a.id.localeCompare(b.id));
}

export async function manageRoster({db,uid},body){
  const c=await classInfo(db,body.classId);
  if(uid!=='admin-root'){
    const profile=(await db.doc(root+'teachers/'+uid).get()).data();
    if(!teachesAt(profile,uid,c.workspaceId)||(profile.staffRole==='admin'&&c.createdBy!==uid))throw deny();
  }
  const students=await members(db,c);
  if(!students.length)throw problem(400,'Lớp chưa có học sinh đang hoạt động.');
  if(body.action==='roster-status'){
    if(!valid(body.assignment))throw deny();
    const a=(await db.doc(root+'assignments/'+body.assignment).get()).data();
    if(a?.classId!==c.id||a.workspaceId!==c.workspaceId)throw deny();
    const rows=await db.collection('edutest_roster_activity/'+body.assignment+'/students').get();
    return {activity:rows.docs.map(d=>({id:d.id,...d.data()})).filter(d=>d.until>Date.now()&&students.some(s=>s.id===d.id))};
  }
  const reset=body.reset;
  if(reset&&!students.some(s=>s.id===reset))throw deny();
  const cards=await db.runTransaction(async tx=>{
    const rows=await tx.getAll(...students.map(s=>pinDoc(db,s.id)));
    return students.map((s,i)=>{
      const ref=pinDoc(db,s.id);
      const prior=rows[i].data();
      let pin;
      if(prior&&prior.classId===c.id&&prior.workspaceId===c.workspaceId&&s.id!==reset){
        const data=unseal(prior.key);
        if(data.kind!=='student-pin'||data.id!==s.id)throw deny();
        pin=data.pin;
      }else{
        const oldPin=prior&&s.id===reset?unseal(prior.key).pin:null;
        do{pin=String(randomInt(100000,1000000))}while(pin===oldPin);
        tx.set(ref,{classId:c.id,workspaceId:c.workspaceId,key:seal({kind:'student-pin',id:s.id,pin})});
      }
      return {id:s.id,name:s.fullName,number:i+1,pin,code:s.studentCode||''};
    });
  });
  return body.action==='roster-prepare'?{count:cards.length}:{cards};
}

async function limit(db,key,max){
  const ref=db.doc('edutest_roster_limits/'+hash(key));
  await db.runTransaction(async tx=>{
    const now=Date.now(),data=(await tx.get(ref)).data();
    const recent=data&&now-data.at<60000;
    if(recent&&data.count>=max)throw problem(429,'Em hãy đợi một phút rồi thử lại.');
    tx.set(ref,{at:recent?data.at:now,count:recent?data.count+1:1});
  });
}
export async function visitRoster({db,browser},body){
  const id=body.assignment;
  if(!valid(id))throw deny();
  const a=(await db.doc(root+'assignments/'+id).get()).data();
  if(a?.loanId)await checkLoan({db},id);
  if(a?.targetType!=='class'||!['pin','code','name','card'].includes(a.rosterMode))throw deny();
  const c=await classInfo(db,a.classId);
  if(c.workspaceId!==a.workspaceId||a.classIds?.length!==1||a.classIds[0]!==c.id)throw deny();
  const now=Date.now();
  if(Date.parse(a.startTime)>now||Date.parse(a.endTime)<=now)throw problem(403,'Bài chưa mở hoặc đã đóng.');
  const context=hash([browser,id,c.id,c.workspaceId,a.rosterMode,a.passwordRef]);
  const card=a.rosterMode==='card';
  if(card&&(!a.lab||a.mode==='practice'||body.action==='roster-list'))throw deny();
  if(body.action==='roster-list'){
    await limit(db,['list',browser],30);
    if(a.passwordRef)await examPassword({examId:a.examId,ref:a.passwordRef,password:body.password},{db,browser});
    const list=await members(db,c);
    return {rows:list.map((s,i)=>({name:s.fullName,number:i+1,
      token:seal({kind:'class-seat',id:s.id,context,expires:now+15*60000})}))};
  }
  let seat;
  if(card&&body.action==='roster-verify'){
    await limit(db,['browser',browser],12);
    if(a.passwordRef)await examPassword({examId:a.examId,ref:a.passwordRef,password:body.password},{db,browser});
    const code=String(body.code||'').trim().toUpperCase();
    const wrong=()=>problem(403,'Mã học sinh hoặc PIN chưa đúng. Em hãy xem lại thẻ.');
    if(!code||code.length>64||!/^\d{6}$/.test(String(body.value||'')))throw wrong();
    const matches=(await members(db,c)).filter(row=>String(row.studentCode||'').trim().toUpperCase()===code);
    if(matches.length!==1)throw wrong();
    seat={kind:'class-seat',id:matches[0].id,context,expires:now+15*60000};
  }else seat=unseal(body.token);
  if(seat.expires<=now)throw problem(403,'Phiên chọn tên đã hết hạn. Em hãy tải lại trang.');
  if(seat.context!==context||!valid(seat.id))throw deny();
  const s=(await db.doc(root+'students/'+seat.id).get()).data();
  if(!available(s,c))throw deny();
  if(body.action==='roster-start'){
    if(seat.kind!=='class-start'||!Number.isSafeInteger(body.attempt)||body.attempt<1)throw deny();
    await db.doc('edutest_roster_activity/'+id+'/students/'+seat.id).set({
      attempt:body.attempt,until:Math.min(now+a.duration*60000,Date.parse(a.endTime)||Infinity)});
    return {ok:true};
  }
  if(seat.kind!=='class-seat')throw deny();
  if(a.rosterMode!=='name'){
    if(!card)await limit(db,['browser',browser],12);
    await limit(db,['seat',seat.id],6);
    const input=String(body.value||'').trim().toUpperCase();
    let expected=String(s.studentCode||'').trim().toUpperCase();
    if(card||a.rosterMode==='pin'){
      const stored=(await pinDoc(db,seat.id).get()).data();
      if(!stored||stored.classId!==c.id||stored.workspaceId!==c.workspaceId)throw problem(403,'Em hãy nhờ giáo viên cấp mã PIN.');
      const data=unseal(stored.key);
      if(data.kind!=='student-pin'||data.id!==seat.id)throw deny();
      expected=data.pin;
    }
    if(!expected||expected!==input)throw problem(403,card?'Mã học sinh hoặc PIN chưa đúng. Em hãy xem lại thẻ.':'Mã chưa đúng. Em hãy kiểm tra tên và mã của mình.');
  }
  return {id:seat.id,name:s.fullName,start:seal({...seat,kind:'class-start'})};
}
