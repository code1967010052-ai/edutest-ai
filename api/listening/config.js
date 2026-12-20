export default function handler(req,res) {
  if(req.method!=='GET')return res.status(405).json({error:'GET only'});
  res.setHeader('Cache-Control','no-store');
  return res.status(200).json({mode:'edutest-session',uploadMaxMb:50,teacherLogin:'edutest',selfRegisteredDailyLimit:15});
}
