import crypto from 'node:crypto';
export default function handler(req,res){
  if(req.method!=='GET') return res.status(405).end('GET only');
  const nonce=crypto.randomBytes(16).toString('base64');
  res.setHeader('Content-Type','text/html; charset=utf-8');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'`);
  res.status(200).end(`<!doctype html><html lang="vi"><meta charset="utf-8"><title>EduTest AI – Thiết lập Drive một lần</title><style>body{font:16px system-ui;max-width:700px;margin:30px auto;padding:20px;line-height:1.6}input{padding:12px;width:100%;box-sizing:border-box}button{padding:12px;margin:8px 8px 8px 0;cursor:pointer}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f2f4f7;padding:14px}</style><h1>Thiết lập Drive dành cho chủ EduTest AI</h1><p>Trang này chỉ dùng khi kết nối Google Drive ban đầu; giáo viên không truy cập trang này và không cần mã quản trị để tải MP3.</p><label>Mã thiết lập riêng của chủ hệ thống (LISTENING_ADMIN_KEY)<input id="key" type="password" autocomplete="off" placeholder="Nhập mã quản trị chỉ lần thiết lập"/></label><p><button id="connect">1. Kết nối Drive</button><button id="folder">2. Tạo thư mục ứng dụng</button></p><pre id="result">Chưa thực hiện.</pre><p>Sau khi kết nối, sao chép GOOGLE_REFRESH_TOKEN vào Vercel (đúng môi trường Preview hoặc Production) rồi triển khai lại. Sau khi tạo thư mục ứng dụng, đưa ID thư mục vào GOOGLE_DRIVE_FOLDER_ID.</p><script nonce="${nonce}">
async function send(endpoint){const key=document.getElementById('key').value.trim();if(!key){alert('Chưa nhập mã thiết lập của chủ hệ thống.');return;}const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json','x-edutest-admin-key':key},body:'{}'});const j=await r.json();if(!r.ok)throw new Error(j.error||'HTTP '+r.status);return j;}
document.getElementById('connect').onclick=async()=>{try{const r=await send('/api/google/start');document.getElementById('result').textContent='Đang mở Google để chủ Drive cấp quyền...';location.assign(r.url);}catch(e){document.getElementById('result').textContent=e.message;}};
document.getElementById('folder').onclick=async()=>{try{const r=await send('/api/google/folder');document.getElementById('result').textContent='Tên: '+r.name+'\\nGOOGLE_DRIVE_FOLDER_ID: '+r.id+'\\n'+r.url;}catch(e){document.getElementById('result').textContent=e.message;}};
</script></html>`);
}
