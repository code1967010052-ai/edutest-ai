import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

function issue(status,message){const e=new Error(message);e.status=status;return e;}
function firebaseServices(){
  if(!getApps().length){
    const raw=process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if(!raw)throw issue(503,'Chủ hệ thống chưa cấu hình FIREBASE_SERVICE_ACCOUNT_JSON trên Vercel.');
    let cfg;
    try{cfg=JSON.parse(raw);}catch{throw issue(503,'Biến FIREBASE_SERVICE_ACCOUNT_JSON không phải JSON hợp lệ.');}
    if(cfg.project_id!=='edutest-ai-ca2d3'||!cfg.client_email||!cfg.private_key)throw issue(503,'Firebase Service Account chưa đúng dự án EduTest AI.');
    initializeApp({credential:cert(cfg),projectId:cfg.project_id});
  }
  return {auth:getAuth(),db:getFirestore()};
}
export async function verifiedTeacher(req){
  const bearer=/^Bearer ([A-Za-z0-9._-]{100,6000})$/.exec(String(req.headers.authorization||''));
  if(!bearer)throw issue(401,'Phiên tải MP3 chưa được xác thực. Giáo viên cần kích hoạt email một lần.');
  const {auth,db}=firebaseServices();
  let decoded;
  try{decoded=await auth.verifyIdToken(bearer[1],true);}
  catch{throw issue(401,'Phiên Firebase hết hạn hoặc không hợp lệ. Đăng nhập lại EduTest AI.');}
  if(!decoded.email_verified||!decoded.email||decoded.firebase?.sign_in_provider==='anonymous')throw issue(403,'Chưa xác minh email giáo viên. Mở email xác minh rồi thử lại.');
  const record=await auth.getUser(decoded.uid);
  if(record.disabled)throw issue(403,'Tài khoản Firebase đã bị khóa.');
  // Pilot safeguard. This is only as strong as Firestore rules controlling teachers.
  const teachers=await db.collection('artifacts/edutest-ai-ca2d3/public/data/teachers')
    .where('listeningUid','==',decoded.uid).limit(3).get();
  const linked=teachers.docs.some(doc=>String(doc.data().listeningEmail||'').toLowerCase()===decoded.email.toLowerCase());
  const adminDoc=await db.doc('artifacts/edutest-ai-ca2d3/public/data/system_config/admin_credentials').get().catch(()=>null);
  const adminLinked=Boolean(adminDoc?.exists && adminDoc.data()?.listeningUid===decoded.uid && String(adminDoc.data()?.listeningEmail||'').toLowerCase()===decoded.email.toLowerCase());
  if(!linked&&!adminLinked)throw issue(403,'Email đã xác minh nhưng chưa được liên kết với tài khoản giáo viên EduTest AI. Hãy kích hoạt từ tài khoản giáo viên đang đăng nhập.');
  return {uid:decoded.uid,email:decoded.email.toLowerCase(),db};
}
export async function quotaTeacher(user,bytes){
  const {db,uid}=user;
  const day=new Date().toISOString().slice(0,10);
  const dayRef=db.doc(`edutest_listening_quotas/global_${day}`);
  const userRef=db.doc(`edutest_listening_quotas/${day}_${uid}`);
  const maxAccount=Number(process.env.LISTENING_DAILY_FILES_PER_TEACHER||3);
  const maxGlobal=Number(process.env.LISTENING_DAILY_FILES_GLOBAL||30);
  if(!Number.isInteger(maxAccount)||maxAccount<1||maxAccount>100||!Number.isInteger(maxGlobal)||maxGlobal<1||maxGlobal>1000)throw issue(503,'Hạn mức kho âm thanh chưa hợp lệ.');
  await db.runTransaction(async tx=>{
    const [a,b]=await Promise.all([tx.get(dayRef),tx.get(userRef)]);
    const global=a.data()||{},personal=b.data()||{};
    if((global.count||0)>=maxGlobal)throw issue(429,'Kho MP3 đã đạt giới hạn tải trong ngày. Liên hệ chủ EduTest AI.');
    if((personal.count||0)>=maxAccount)throw issue(429,`Mỗi giáo viên chỉ được tải ${maxAccount} file/ngày trong giai đoạn thử nghiệm.`);
    tx.set(dayRef,{count:(global.count||0)+1,bytes:(global.bytes||0)+bytes,day},{merge:true});
    tx.set(userRef,{count:(personal.count||0)+1,bytes:(personal.bytes||0)+bytes,day,uid,email:user.email},{merge:true});
  });
}
