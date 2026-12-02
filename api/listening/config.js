import { must, handlerError } from '../_lib/drive.js';
export default function handler(req,res) {
  try { if(req.method!=='GET') return res.status(405).json({error:'GET only'});
    res.setHeader('Cache-Control','no-store');
    res.status(200).json({clientId:must('GOOGLE_CLIENT_ID')});
  } catch(error) {handlerError(res,error);}
}
