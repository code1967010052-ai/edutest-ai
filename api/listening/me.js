import {examPassword} from '../_lib/examPassword.js';
import { client, login, logout, verifiedTeacher, setGrant, createStaff } from '../_lib/teacherSession.js';
import { handlerError, requestJson } from '../_lib/drive.js';
export default async function handler(req,res) {
  try {if(req.method!=='POST') return res.status(405).json({error:'POST only'});
    res.setHeader('Cache-Control','no-store');
    const body = requestJson(req);
    if (body.action === 'login') return res.status(200).json(await login(req,res,body));
    if (body.action === 'logout') {
      await logout(req,res);
      return res.status(200).json({ok:true});
    }
    if(body.action==='check-exam')return res.status(200).json(await examPassword(body,await client(req)));
    const user = await verifiedTeacher(req);
    if(body.action==='exam-password')return res.status(200).json(await examPassword(body));
    if (body.action === 'create') return res.status(200).json(await createStaff(user,body));
    if (body.action === 'grant') {
      const delegate = user.uid === 'admin-root' && body.delegate === true;
      await setGrant(user,body.id,body.unlimited,delegate);
    }
    res.status(200).json({uid:user.uid,unlimited:user.unlimited,manager:user.manager});
  } catch(error) {handlerError(res,error);}
}
