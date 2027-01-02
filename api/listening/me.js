import {manageStaff} from '../_lib/staffRoles.js';
import {examShares,checkLoan} from '../_lib/examShares.js';
import {manageRoster,visitRoster} from '../_lib/classRoster.js';
import {examPassword} from '../_lib/examPassword.js';
import { client, login, logout, verifiedTeacher, setGrant, staffAudioLimits, createStaff, setExamLimit, examUsage } from '../_lib/teacherSession.js';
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
    if(['roster-list','roster-verify','roster-start'].includes(body.action))
      return res.status(200).json(await visitRoster(await client(req),body));
    if(body.action==='loan-check')return res.status(200).json(await checkLoan(await client(req),body.assignment));
    const personnel=['staff-directory','staff-role','staff-delete','staff-reset'].includes(body.action);
    const user = await verifiedTeacher(req,personnel||body.action==='create');
    if(personnel)return res.status(200).json(await manageStaff(user,body));
    if(typeof body.action==='string'&&body.action.startsWith('share-'))return res.status(200).json(await examShares(user,body));
    if(['roster-cards','roster-prepare','roster-status'].includes(body.action))
      return res.status(200).json(await manageRoster(user,body));
    if(body.action==='exam-password')return res.status(200).json(await examPassword(body));
    if(body.action==='exam-limit')return res.status(200).json(await setExamLimit(user,body.id,body.limit));
    if(body.action==='exam-import'||body.action==='exam-usage')return res.status(200).json(await examUsage(user,body.action==='exam-import'));
    if (body.action === 'create') return res.status(200).json(await createStaff(user,body));
    if(body.action==='staff-audio')return res.status(200).json(await staffAudioLimits(user,body.ids));
    if (body.action === 'grant') {
      await setGrant(user,body.id,body.unlimited);
    }
    res.status(200).json({uid:user.uid,unlimited:user.unlimited,manager:user.manager});
  } catch(error) {handlerError(res,error);}
}
