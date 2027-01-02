import {createHash,randomUUID} from 'node:crypto';
import {problem,seal,unseal} from './drive.js';

const base='artifacts/edutest-ai-ca2d3/public/data/';
const valid=id=>typeof id==='string'&&/^[\w-]{1,128}$/.test(id);
const deny=()=>problem(403,'Tài khoản hoặc trung tâm nằm ngoài phạm vi được quản lý.');
const idsOf=t=>[...new Set([...(t.workspaceIds||[]),t.workspaceId].filter(Boolean))];
const staff=(db,id)=>db.doc(base+'teachers/'+id);
const backup=(db,id)=>db.doc('edutest_initial_credentials/'+id);
const isTeacher=t=>t&&(!t.staffRole||t.staffRole==='teacher')&&!t.disabled&&!t.archived&&!t.banned;
export function saveInitial(tx,db,id,passwordHash){
  tx.set(backup(db,id),{proof:seal({kind:'initial',id,passwordHash})});
}
export function scopeFields(id,ids){
  return {managedCenters:ids,centerProof:seal({kind:'centers',id,ids})};
}
export async function validateCenters(tx,db,ids){
  if(!Array.isArray(ids)||!ids.length||!ids.every(valid)||ids.length>100)
    throw problem(400,'Chọn ít nhất một đơn vị đang hoạt động.');
  return Promise.all(ids.map(async id=>{
    const w=(await tx.get(db.doc(base+'workspaces/'+id))).data();
    if(!w||w.archived)throw deny();
    return {id,name:w.name,type:w.type||''};
  }));
}
export function teachesAt(profile,uid,workspaceId){
  if(profile?.workspaceIds?.includes(workspaceId)||profile?.workspaceId===workspaceId)return true;
  if(profile?.staffRole!=='admin'||!profile.centerProof)return false;
  const grant=unseal(profile.centerProof);
  return grant.kind==='centers'&&grant.id===uid&&grant.ids.includes(workspaceId);
}
async function centers(user,tx){
  const t=(await tx.get(staff(user.db,user.uid))).data();
  if(t?.authRevision!==user.revision||t?.staffRole!=='admin'||!t.centerProof||t.disabled||t.banned||t.archived||t.active===false)
    throw problem(403,'Cần quản trị gốc phân công trung tâm trước khi quản lý.');
  const grant=unseal(t.centerProof);
  if(grant.kind!=='centers'||grant.id!==user.uid)throw deny();
  return validateCenters(tx,user.db,grant.ids);
}
export async function allowCreate(user,tx,ids){
  const allowed=await centers(user,tx);
  if(!Array.isArray(ids)||!ids.length||!ids.every(id=>allowed.some(w=>w.id===id)))throw deny();
}
export async function manageStaff(user,body){
  const {db,uid}=user;
  const root=uid==='admin-root';
  const {action,id,role,ids}=body;
  if(!root&&!user.center)throw deny();
  const result=await db.runTransaction(async tx=>{
    const units=root?[]:await centers(user,tx);
    const inScope=t=>isTeacher(t)&&idsOf(t).length>0&&idsOf(t).every(x=>units.some(w=>w.id===x));
    if(action==='staff-directory'&&!root){
      const list=new Map();
      for(const unit of units){
        const rows=await tx.get(db.collection(base+'teachers').where('workspaceIds','array-contains',unit.id));
        for(const doc of rows.docs){
          const t=doc.data();
          if(doc.id!=='admin-root'&&inScope(t))list.set(doc.id,{id:doc.id,fullName:t.fullName,username:t.username,workspaceIds:idsOf(t)});
        }
      }
      return {units,teachers:[...list.values()]};
    }
    if(!valid(id)||id===uid||id==='admin-root')throw deny();
    const ref=staff(db,id);
    const t=(await tx.get(ref)).data();
    if(!t||(!root&&!inScope(t)))throw deny();
    if(action==='staff-role-read'&&root){
      return {id,staffRole:t.staffRole==='admin'?'admin':'teacher',
        managedCenters:t.managedCenters??null,authRevision:t.authRevision||''};
    }
    const authRevision=randomUUID();
    if(action==='staff-role'&&root){
      if(!['admin','teacher'].includes(role))throw deny();
      if(body.previousRevision!==undefined&&body.previousRevision!==(t.authRevision||''))
        throw problem(409,'Quyền đã thay đổi ở cửa sổ khác. Hãy đóng và mở lại Phân quyền.');
      if(role==='admin')await validateCenters(tx,db,ids);
      tx.update(ref,{staffRole:role,authRevision,...scopeFields(id,role==='admin'?ids:[])});
      return {authRevision};
    }else if(action==='staff-delete'){
      tx.delete(ref);
      tx.delete(backup(db,id));
      tx.delete(db.doc('edutest_listening_grants/'+id));
    }else if(action==='staff-reset'){
      const proof=(await tx.get(backup(db,id))).data()?.proof;
      let passwordHash;
      if(proof){
        const saved=unseal(proof);
        if(saved.kind!=='initial'||saved.id!==id)throw deny();
        passwordHash=saved.passwordHash;
      }else{
        if(!root||!body.password)throw problem(409,'Tài khoản cũ chưa lưu mật khẩu ban đầu. Nhờ quản trị gốc thiết lập lại.');
        if(typeof body.password!=='string'||body.password.trim().length<6||body.password.length>1024)
          throw problem(400,'Mật khẩu cần ít nhất 6 ký tự.');
        passwordHash=createHash('sha256').update(body.password.trim()).digest('hex');
        saveInitial(tx,db,id,passwordHash);
      }
      tx.update(ref,{passwordHash,authRevision});
    }else throw deny();
    return {ok:true};
  });
  if(action!=='staff-role')return result;
  // Confirm the committed revision, including edits made concurrently in another tab.
  const saved=(await staff(db,id).get()).data();
  const expected=role==='admin'?ids:[];
  if(!saved||saved.authRevision!==result.authRevision||saved.staffRole!==role||
    JSON.stringify(saved.managedCenters)!==JSON.stringify(expected))
    throw problem(409,'Không xác nhận được quyền vừa lưu. Hãy tải lại danh sách và kiểm tra.');
  return {ok:true,id,staffRole:saved.staffRole,managedCenters:saved.managedCenters,authRevision:saved.authRevision};
}
