import { verifiedTeacher } from '../_lib/firebaseTeacher.js';
import { handlerError } from '../_lib/drive.js';
export default async function handler(req,res) {
  try {if(req.method!=='POST') return res.status(405).json({error:'POST only'});
    const user=await verifiedTeacher(req); res.setHeader('Cache-Control','no-store');
    res.status(200).json({email:user.email,uid:user.uid});
  } catch(error) {handlerError(res,error);}
}
