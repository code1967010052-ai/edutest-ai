import {problem,seal,unseal} from './drive.js';
const root='artifacts/edutest-ai-ca2d3/public/data/';
const grants='edutest_exam_shares';
const valid=id=>typeof id==='string'&&/^[\w-]{1,128}$/.test(id);
const denied=()=>problem(403,'Quyền sử dụng không còn hiệu lực hoặc không thuộc tài khoản này.');
const available=e=>e&&!e.loanId&&(!e.status||e.status==='published');
const active=g=>g?.kind==='use'&&!g.revokedAt&&g.expires>Date.now();

export function examContent(e){
  const {title,questions,subject='Tiếng Anh',grade='',duration=45,totalScore=10,description=''}=e;
  return {title,questions,subject,grade,duration,totalScore,description,...(e.studioV2?{studioV2:e.studioV2}:{})};
}
export async function checkLoan({db},assignment){
  if(!valid(assignment))throw denied();
  const a=(await db.doc(root+'assignments/'+assignment).get()).data();
  if(!valid(a?.loanId))throw denied();
  const g=(await db.doc(grants+'/'+a.loanId).get()).data();
  if(!active(g)||g.to!==a.teacherId||a.examId!==assignment)throw denied();
  return {ok:true};
}

export async function examShares({db,uid},body){
  const {action,id,kind,recipient,examId,expires}=body;
  const table=db.collection(grants);
  if(action==='share-list'){
    const lists=await Promise.all(['from','to'].map(field=>table.where(field,'==',uid).get()));
    return {rows:lists.flatMap(list=>list.docs.map(d=>({...d.data(),id:d.id}))).sort((a,b)=>b.created-a.created)};
  }
  const now=Date.now();
  const stamp=new Date(now).toISOString();
  const read=async(tx,path)=>(await tx.get(db.doc(root+path))).data();
  const person=async(tx,key)=>{
    if(key==='admin-root')return 'Quản trị viên hệ thống';
    const t=await read(tx,'teachers/'+key);
    if(!t||t.banned||t.disabled||t.archived||t.active===false)throw denied();
    return (t.fullName||t.username)+' (@'+t.username+')';
  };
  return db.runTransaction(async tx=>{
    if(action==='share-send'){
      if(!valid(examId)||!valid(recipient)||recipient===uid||!['use','copy'].includes(kind))throw denied();
      if(kind==='use'&&(!Number.isSafeInteger(expires)||expires<=now||expires>8640000000000000))
        throw problem(400,'Chọn thời hạn trong tương lai.');
      const e=await read(tx,'exams/'+examId);
      if(!available(e)||e.ownerId!==uid)throw denied();
      const fromName=await person(tx,uid),toName=await person(tx,recipient);
      const ref=table.doc();
      const row={kind,from:uid,to:recipient,fromName,toName,examId,title:e.title,created:now};
      if(kind==='copy'){
        const copy=db.collection(root+'exams').doc();
        tx.create(copy,{...examContent(e),title:e.title+' (Bản sao)',ownerId:recipient,ownerName:toName,
          workspaceId:'',folderId:'default_general',status:'draft',isShared:false,createdAt:stamp,updatedAt:stamp});
        row.copyId=copy.id;
      }else row.expires=expires;
      tx.create(ref,row);
      return {...row,id:ref.id};
    }
    if(!valid(id))throw denied();
    const ref=table.doc(id);
    const g=(await tx.get(ref)).data();
    if(action==='share-extend'&&g?.from===uid&&active(g)){
      if(!Number.isSafeInteger(expires)||expires<=g.expires||expires>8640000000000000)
        throw problem(400,'Thời hạn mới phải muộn hơn thời hạn hiện tại.');
      tx.update(ref,{expires});
      return {expires};
    }
    if(action==='share-revoke'&&g?.from===uid&&g.kind==='use'&&!g.revokedAt){
      tx.update(ref,{revokedAt:now});
      return {ok:true};
    }
    if(action!=='share-publish'||!active(g)||g.to!==uid)throw denied();
    const e=await read(tx,'exams/'+g.examId);
    if(!available(e)||e.ownerId!==g.from)throw denied();
    const a=body.assignment;
    if(!valid(a?.workspaceId)||a.examId!==g.examId||body.version!==(e.updatedAt||''))
      throw problem(409,'Đề đã thay đổi. Vui lòng mở lại.');
    const w=await read(tx,'workspaces/'+a.workspaceId);
    if(!w||w.archived)throw denied();
    if(w.createdBy!==uid&&!(uid==='admin-root'&&!w.createdBy)){
      const profile=await read(tx,'teachers/'+uid);
      if(!profile?.workspaceIds?.includes(a.workspaceId)&&profile?.workspaceId!==a.workspaceId)throw denied();
    }
    const name=await person(tx,uid);
    const snapshot=db.collection(root+'exams').doc();
    tx.create(snapshot,{...examContent(e),status:'published',workspaceId:a.workspaceId,loanId:id,isShared:false,createdAt:stamp});
    const assignment={...a,v3:true,examId:snapshot.id,shareCode:snapshot.id,loanId:id,teacherId:uid,
      createdAt:stamp,createdBy:name,totalScore:e.totalScore??10,questionCount:e.questions.length};
    if(a.passwordRef){
      const proof=unseal(a.passwordRef);
      if(proof.kind!=='exam'||proof.examId!==g.examId)throw denied();
      assignment.passwordRef=seal({...proof,examId:snapshot.id});
    }
    tx.create(db.doc(root+'assignments/'+snapshot.id),assignment);
    return {id:snapshot.id};
  });
}
