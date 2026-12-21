import {randomBytes,scrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {seal,unseal,problem} from './drive.js';
const derive=promisify(scrypt);

export async function examPassword({examId,password,ref},client){
  if(typeof password!=='string'||!password||password.length>256||!/^[-\w]{1,128}$/.test(examId))
    throw problem(400,'Kiểm tra mật khẩu đề thi.');
  if(!client){
    const salt=randomBytes(16).toString('hex');
    const hash=await derive(password,salt,32);
    return {ref:seal({kind:'exam',examId,salt,hash:hash.toString('hex')})};
  }
  const data=unseal(ref);
  if(data.kind!=='exam'||data.examId!==examId)throw problem(403,'Mật khẩu không thuộc đề này.');
  const counter=client.db.doc('edutest_exam_checks/'+client.browser);
  await client.db.runTransaction(async tx=>{
    const prior=(await tx.get(counter)).data();
    const now=Date.now();
    const recent=prior&&now-prior.at<60000;
    if(recent&&prior.count>=10)throw problem(429,'Vui lòng thử lại sau một phút.');
    tx.set(counter,recent?{at:prior.at,count:prior.count+1}:{at:now,count:1});
  });
  if(!timingSafeEqual(await derive(password,data.salt,32),Buffer.from(data.hash,'hex')))
    throw problem(403,'Mật khẩu bài thi không đúng.');
  return {ok:true};
}
