import { teacher, handlerError } from '../_lib/drive.js';
export default async function handler(req,res) {
  try {if(req.method!=='POST') return res.status(405).json({error:'POST only'});
    const user=await teacher(req); res.setHeader('Cache-Control','no-store');
    res.status(200).json({email:user.email});
  } catch(error) {handlerError(res,error);}
}
