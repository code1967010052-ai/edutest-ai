import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

function issue(status,message){const e=new Error(message);e.status=status;return e;}
export function firebaseServices(){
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
