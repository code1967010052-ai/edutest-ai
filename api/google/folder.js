import { admin, accessToken, googleApi, handlerError } from '../_lib/drive.js';
export default async function handler(req,res) {
  try {
    if (req.method !== 'POST') return res.status(405).json({ error:'POST only' });
    admin(req);
    const token = await accessToken();
    const upstream = await googleApi('https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink',token, {
      method:'POST', headers:{'content-type':'application/json'},
      body:JSON.stringify({name:'EduTest-AI-Listening-App',mimeType:'application/vnd.google-apps.folder',appProperties:{edutest:'listening-v34'}})
    });
    const folder = await upstream.json();
    res.status(200).json({ id: folder.id, name: folder.name, url: `https://drive.google.com/drive/folders/${folder.id}` });
  } catch(e) { handlerError(res,e); }
}
