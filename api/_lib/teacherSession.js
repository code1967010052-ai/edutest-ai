import {saveInitial,scopeFields,validateCenters,allowCreate} from './staffRoles.js';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { firebaseServices } from './firebaseTeacher.js';
import { problem, seal, unseal } from './drive.js';

const root = 'artifacts/edutest-ai-ca2d3/public/data';
const cookie = '__Host-edutest-staff';
const lifetime = 12 * 3600;
const hash = value => createHash('sha256').update(value).digest('hex');
const denied = () => problem(401, 'Phiên giáo viên không hợp lệ. Vui lòng đăng nhập lại EduTest AI.');
const validId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);

function writeCookie(res, value) {
  res.setHeader('Set-Cookie', cookie + '=' + value + '; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=' + (value ? lifetime : 0));
}

export async function client(req) {
  const token = /^Bearer ([\w.-]{100,6000})$/.exec(req.headers.authorization || '');
  if (!token || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) throw denied();
  const {auth,db} = firebaseServices();
  let user;
  try { user = await auth.verifyIdToken(token[1], true); } catch { throw denied(); }
  // Anonymous Firebase auth identifies the browser, never the teacher.
  return { db, browser:hash(user.uid) };
}

async function account(db, id) {
  if (!validId(id)) throw denied();
  const admin = id === 'admin-root';
  const snap = await db.doc(root + (admin ? '/system_config/admin_credentials' : '/teachers/' + id)).get();
  const data = snap.data();
  if (!snap.exists || !data?.username || !/^[a-f0-9]{64}$/.test(data.passwordHash || '')) throw denied();
  if (data.disabled || data.banned || data.archived || data.active === false || data.role === 'student') {
    throw problem(403, 'Tài khoản không có quyền tải bài nghe.');
  }
  const created = snap.createTime.toMillis();
  const version = hash(JSON.stringify([id,created,data.username,data.passwordHash,...(data.authRevision?[data.authRevision]:[])]));
  return {admin, data, created, version};
}

async function permissions(db, id, profile) {
  if (profile.admin) return { manager:true, unlimited:true };
  const grant = (await db.doc('edutest_listening_grants/' + id).get()).data();
  if (!grant?.proof) return { manager:false, unlimited:false };
  let proof;
  try { proof = unseal(grant.proof); } catch { throw problem(403, 'Không xác minh được quyền tải âm thanh.'); }
  if (proof.kind !== 'grant' || proof.id !== id || proof.created !== profile.created) return { manager:false, unlimited:false };
  return { manager:proof.manager === true, unlimited:proof.unlimited === true };
}

export async function staffAudioLimits(user,ids){
  if(user.uid!=='admin-root'||!user.manager||!Array.isArray(ids)||ids.length>10||!ids.every(validId))
    throw problem(403,'Cần quyền quản lý tài khoản.');
  return {limits:Object.fromEntries(await Promise.all(ids.map(async id=>{
    const profile=await user.db.doc(root+'/teachers/'+id).get();
    if(!profile.exists)return [id,null];
    const rights=await permissions(user.db,id,{created:profile.createTime.toMillis()});
    return [id,rights.unlimited];
  })))};
}

export async function setGrant(user, id, unlimited) {
  if (user.uid!=='admin-root' || !user.manager || !validId(id) || id === 'admin-root' || typeof unlimited !== 'boolean') {
    throw problem(403, 'Chỉ quản trị viên được cấp quyền tải.');
  }
  const profile = await account(user.db,id);
  const proof = seal({kind:'grant', id, created:profile.created, unlimited, manager:false});
  await user.db.doc('edutest_listening_grants/' + id).set({proof, by:user.uid, at:Date.now()});
}

export async function login(req, res, {id, username, password}) {
  writeCookie(res,'');
  const {db,browser} = await client(req);
  if (!validId(id) || typeof password !== 'string' || !password || password.length > 1024 || typeof username !== 'string') throw denied();
  const ref = db.doc('edutest_listening_logins/' + id);
  await db.runTransaction(async tx => {
    const record = (await tx.get(ref)).data();
    const now = Date.now();
    const recent = record && now - record.at < 60000;
    if (recent && record.count >= 12) throw problem(429, 'Đăng nhập quá nhanh. Vui lòng thử lại sau một phút.');
    tx.set(ref,{count:recent ? record.count + 1 : 1, at:recent ? record.at : now});
  });
  const profile = await account(db,id);
  if (username.toLowerCase() !== profile.data.username.toLowerCase() ||
      !timingSafeEqual(Buffer.from(hash(password)),Buffer.from(profile.data.passwordHash))) throw denied();
  const rights = await permissions(db,id,profile);
  const sid = randomUUID();
  const exp = Date.now() + lifetime * 1000;
  const value = seal({kind:'staff', id, browser, sid, exp, version:profile.version});
  await db.doc('edutest_listening_sessions/' + browser).set({sid, expiresAt:new Date(exp)});
  writeCookie(res,value);
  return {uid:id,...rights,manager:profile.admin,center:!profile.admin&&profile.data.staffRole==='admin'};
}

export async function logout(req,res) {
  writeCookie(res,'');
  const {db,browser} = await client(req);
  await db.doc('edutest_listening_sessions/' + browser).delete();
}

export async function verifiedTeacher(req,allowCenter=false) {
  const value = String(req.headers.cookie || '').split(/;\s*/).find(item => item.startsWith(cookie + '='));
  if (!value) throw denied();
  let session;
  try { session = unseal(value.slice(cookie.length+1)); } catch { throw denied(); }
  const {db,browser} = await client(req);
  const {id,sid,exp,version} = session;
  if (session.kind !== 'staff' || session.browser !== browser || !(exp > Date.now()) ||
      req.headers['x-edutest-account'] !== id) throw denied();
  const [profile, current] = await Promise.all([account(db,id), db.doc('edutest_listening_sessions/' + browser).get()]);
  if (profile.version !== version || current.data()?.sid !== sid) throw denied();
  const center=!profile.admin&&profile.data.staffRole==='admin';
  if(center&&!allowCenter)throw problem(403,'Tài khoản chỉ quản lý nhân sự trung tâm.');
  return {db,uid:id,sid,...await permissions(db,id,profile),center,revision:profile.data.authRevision,manager:profile.admin};
}

function examPolicy(id,limit){
  if(!Number.isSafeInteger(limit)||limit<0||limit>9999)throw problem(400,'Hạn mức phải từ 1 đến 9999 đề hoặc chọn không giới hạn.');
  return {examDailyLimit:limit,examLimitProof:seal({kind:'exam-limit',id,limit})};
}

export async function setExamLimit(user,id,limit){
  if(user.uid!=='admin-root'||!user.manager||!validId(id)||id==='admin-root')throw problem(403,'Chỉ quản trị viên được chỉnh hạn mức giáo viên.');
  const profile=await account(user.db,id);
  if(profile.data.staffRole==='admin')throw problem(400,'Quản trị viên không bị giới hạn tải đề.');
  await user.db.doc(root+'/teachers/'+id).update(examPolicy(id,limit));
  return {limit};
}

export async function examUsage({db,uid,manager},consume=false){
  const day=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
  const free={day,limit:0,remaining:null};
  if(manager||uid==='admin-root')return free;
  const teacher=db.doc(root+'/teachers/'+uid);
  const counter=db.doc('edutest_exam_imports/'+uid+'_'+day);
  return db.runTransaction(async tx=>{
    const data=(await tx.get(teacher)).data();
    if(!data)throw denied();
    // Older staff accounts carry a role, while self-registration has no staffRole.
    let limit=data.staffRole==='teacher'||data.staffRole==='admin'?0:15;
    if(data.examLimitProof){
      const policy=unseal(data.examLimitProof);
      if(policy.kind!=='exam-limit'||policy.id!==uid)throw problem(403,'Hạn mức tải đề không hợp lệ.');
      limit=policy.limit;
    }
    if(!limit)return free;
    const used=(await tx.get(counter)).data()?.used||0;
    if(consume&&used>=limit)throw problem(429,'Đã hết '+limit+' lượt tải đề hôm nay. Lượt mới được cấp lúc 0 giờ Việt Nam. Hãy liên hệ quản trị viên nếu cần thêm.');
    if(consume)tx.set(counter,{used:used+1});
    return {day,limit,remaining:Math.max(0,limit-used-Number(consume))};
  });
}

// Only a verified manager can create accounts carrying a management grant.
export async function createStaff(user, input) {
  const center=user.uid!=='admin-root';
  if(center&&(!user.center||input.staffRole!=='teacher'))throw problem(403,'Chỉ quản trị gốc được phân quyền.');
  if(center)input={...input,examDailyLimit:0,unlimited:true};
  const {username,fullName,dob,workspaceIds,staffRole,password,unlimited} = input;
  if (typeof username !== 'string' || !username.trim() || username.length > 128 || /\s/.test(username) ||
      typeof fullName!=='string'||!fullName.trim()||fullName.length>256||
      typeof password !== 'string' || password.trim().length < 6 || password.length > 1024 ||
      !['teacher','admin'].includes(staffRole) || !Array.isArray(workspaceIds) ||
      typeof unlimited !== 'boolean') throw problem(400,'Thông tin tài khoản không hợp lệ.');
  const teachers = user.db.collection(root+'/teachers');
  const ref = teachers.doc();
  const policy=examPolicy(ref.id,staffRole==='admin'?0:input.examDailyLimit??0);
  await user.db.runTransaction(async tx => {
    if(center){
      await allowCreate(user,tx,workspaceIds);
      const admin=(await tx.get(user.db.doc(root+'/system_config/admin_credentials'))).data();
      const profiles=await tx.get(teachers.select('username'));
      if([admin,...profiles.docs.map(d=>d.data())].some(p=>p?.username?.toLowerCase()===username.toLowerCase()))
        throw problem(409,'Tên đăng nhập đã tồn tại.');
    }
    if(staffRole==='admin')await validateCenters(tx,user.db,workspaceIds);
    const existing = await tx.get(teachers.where('username','==',username).limit(1));
    if (!existing.empty) throw problem(409,'Tên đăng nhập đã tồn tại.');
    const passwordHash=hash(password.trim());
    saveInitial(tx,user.db,ref.id,passwordHash);
    tx.create(ref,{...policy,...(staffRole==='admin'?scopeFields(ref.id,workspaceIds):{}),username,fullName,dob:dob||'',workspaceIds,staffRole,passwordHash,createdAt:new Date().toISOString()});
  });
  try {
    const profile=await account(user.db,ref.id);
    const proof=seal({kind:'grant',id:ref.id,created:profile.created,unlimited:unlimited||staffRole==='admin',manager:false});
    await user.db.doc('edutest_listening_grants/'+ref.id).set({proof,by:user.uid,at:Date.now()});
  }
  catch { throw problem(503,'Đã tạo tài khoản nhưng chưa ghi được quyền âm thanh. Kiểm tra lại trong danh sách giáo viên.'); }
  return {id:ref.id};
}
